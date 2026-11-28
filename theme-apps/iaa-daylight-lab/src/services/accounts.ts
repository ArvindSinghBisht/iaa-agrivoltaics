import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import * as repository from "@/repositories/accounts.repository";
import {
  hashPassword,
  verifyPassword,
  consumePasswordWork,
} from "@/infrastructure/security/password";
import { unitOfWork } from "@/infrastructure/database/unit-of-work";
import { authenticationMode, sessionHours } from "@/config/authentication";
import { ApiError, uuid } from "@/lib/http";
import { admin, audit } from "@/lib/governance";
import type { Actor } from "@/lib/auth";
export const passwordSchema = z.string().min(12).max(128);
const loginInput = z
  .object({
    email: z
      .email()
      .max(254)
      .transform((s) => s.toLowerCase()),
    password: z.string().min(1).max(128),
  })
  .strict();
const accountInput = z
  .object({
    email: z.email().max(254),
    displayName: z.string().trim().min(1).max(150),
    password: passwordSchema,
    role: z.enum([
      "system_admin",
      "reviewer",
      "data_steward",
      "project_user",
      "management",
    ]),
    organisationId: uuid.optional(),
  })
  .strict();
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
function enabled() {
  if (authenticationMode() !== "local")
    throw new ApiError(
      409,
      "EXTERNAL_IDENTITY",
      "Password accounts are disabled while AUTH_MODE=oidc",
    );
}
export function sessionToken(req: Request) {
  const bearer = req.headers.get("authorization");
  if (bearer?.startsWith("Bearer ")) return bearer.slice(7);
  const cookie = req.headers
    .get("cookie")
    ?.split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith("iaa_session="));
  return cookie?.slice("iaa_session=".length) ?? null;
}
export function sessionCookie(token: string, maxAgeSeconds: number) {
  return `iaa_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
export async function authenticateLocal(req: Request): Promise<Actor> {
  const token = sessionToken(req);
  if (!token || !/^iaa_[A-Za-z0-9_-]{43}$/.test(token))
    throw new ApiError(
      401,
      "UNAUTHENTICATED",
      "Log in or supply a valid Bearer access token",
    );
  if (
    !req.headers.get("authorization") &&
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    !req.headers.get("origin")
  )
    throw new ApiError(
      403,
      "ORIGIN_REQUIRED",
      "Cookie-authenticated changes require an Origin header",
    );
  const row = (await repository.actorBySession(digest(token))).rows[0];
  if (!row)
    throw new ApiError(
      401,
      "INVALID_TOKEN",
      "Session is invalid, expired or signed out",
    );
  return {
    id: row.id,
    organisationId: row.organisation_id,
    roles: (await repository.roles(row.id)).rows,
    sessionId: row.session_id,
  };
}
export async function login(input: unknown) {
  enabled();
  const p = loginInput.parse(input);
  const emailBucket = "login-email:" + digest(p.email);
  if (
    (await repository.throttle("login-global", 60)).rows[0].requests > 300 ||
    (await repository.throttle(emailBucket, 900)).rows[0].requests > 20
  )
    throw new ApiError(
      429,
      "LOGIN_RATE_LIMIT",
      "Too many sign-in attempts. Try again later.",
    );
  return unitOfWork(async (tx) => {
    const row = (await repository.credentialByEmail(p.email, tx)).rows[0];
    if (!row) {
      await consumePasswordWork(p.password);
      throw new ApiError(
        401,
        "INVALID_CREDENTIALS",
        "Email or password is incorrect",
      );
    }
    if (
      !(await verifyPassword(p.password, row.password_hash)) ||
      !row.is_active
    )
      throw new ApiError(
        401,
        "INVALID_CREDENTIALS",
        "Email or password is incorrect",
      );
    const token = "iaa_" + randomBytes(32).toString("base64url");
    const s = (
      await repository.createSession(row.id, digest(token), sessionHours(), tx)
    ).rows[0];
    const actor: Actor = {
      id: row.id,
      organisationId: row.organisation_id,
      roles: (await repository.roles(row.id, tx)).rows,
      sessionId: s.id,
    };
    await audit(tx, actor, "iaa_auth.sessions", s.id, "signed_in");
    return {
      accessToken: token,
      expiresAt: s.expires_at,
      user: {
        id: row.id,
        email: row.email,
        displayName: row.display_name,
        organisationId: row.organisation_id,
        roles: actor.roles,
      },
    };
  });
}
export async function logout(req: Request) {
  enabled();
  const token = sessionToken(req);
  if (token && /^iaa_[A-Za-z0-9_-]{43}$/.test(token))
    await unitOfWork(async (tx) => {
      const row = (await repository.revokeSession(digest(token), tx)).rows[0];
      if (row)
        await audit(
          tx,
          { id: row.user_id, organisationId: null, roles: [] },
          "iaa_auth.sessions",
          row.id,
          "signed_out",
        );
    });
  return { signedOut: true };
}
async function insertAccount(
  input: z.infer<typeof accountInput>,
  tx: import("pg").PoolClient,
) {
  if (input.role !== "system_admin" && !input.organisationId)
    throw new ApiError(
      400,
      "ORGANISATION_REQUIRED",
      "Assign an organisation to this role",
    );
  const row = (
    await repository.createUser(
      input.email,
      input.displayName,
      input.organisationId ?? null,
      tx,
    )
  ).rows[0];
  await repository.createCredential(
    row.id,
    await hashPassword(input.password),
    tx,
  );
  await repository.assignRole(
    row.id,
    input.role,
    input.role === "system_admin" ? null : input.organisationId!,
    tx,
  );
  return row;
}
export async function createAccount(actor: Actor, input: unknown) {
  enabled();
  admin(actor);
  const p = accountInput.parse(input);
  return unitOfWork(async (tx) => {
    const row = await insertAccount(p, tx);
    await audit(tx, actor, "iaa_auth.users", row.id, "account_created", {
      role: p.role,
    });
    return row;
  });
}
/** CLI-only bootstrap. No HTTP route exposes first-admin creation. */
export async function bootstrapAdministrator(input: unknown) {
  enabled();
  const p = z
    .object({
      email: z.email(),
      displayName: z.string().trim().min(1),
      password: passwordSchema,
    })
    .strict()
    .parse(input);
  return unitOfWork(async (tx) => {
    await repository.bootstrapLock(tx);
    if ((await repository.hasLocalAdministrator(tx)).rowCount)
      throw new ApiError(
        409,
        "ADMIN_EXISTS",
        "A local administrator already exists; use authenticated account management",
      );
    const existing = (await repository.bootstrapTarget(p.email, tx)).rows[0];
    let row;
    if (existing) {
      if (!existing.is_active || !existing.is_admin || existing.has_password)
        throw new ApiError(
          409,
          "BOOTSTRAP_ACCOUNT",
          "That email is not an active administrator without a local password. Use another email or the existing sign-in.",
        );
      await repository.createCredential(
        existing.id,
        await hashPassword(p.password),
        tx,
      );
      row = {
        id: existing.id,
        email: existing.email,
        display_name: existing.display_name,
        organisation_id: existing.organisation_id,
        is_active: existing.is_active,
      };
    } else row = await insertAccount({ ...p, role: "system_admin" }, tx);
    await audit(
      tx,
      {
        id: row.id,
        organisationId: null,
        roles: [{ code: "system_admin", organisation_id: null }],
      },
      "iaa_auth.users",
      row.id,
      "administrator_initialized",
    );
    return row;
  });
}
export async function changePassword(actor: Actor, input: unknown) {
  enabled();
  const p = z
    .object({
      currentPassword: z.string().min(1).max(128),
      newPassword: passwordSchema,
    })
    .strict()
    .parse(input);
  return unitOfWork(async (tx) => {
    const credential = (await repository.credentialById(actor.id, tx)).rows[0];
    if (
      !credential ||
      !(await verifyPassword(p.currentPassword, credential.password_hash))
    )
      throw new ApiError(
        401,
        "INVALID_CREDENTIALS",
        "Current password is incorrect",
      );
    if (p.currentPassword === p.newPassword)
      throw new ApiError(400, "UNCHANGED_PASSWORD", "Choose a new password");
    await repository.passwordUpdate(
      actor.id,
      await hashPassword(p.newPassword),
      tx,
    );
    await repository.revokeAll(actor.id, tx);
    await audit(tx, actor, "iaa_auth.users", actor.id, "password_changed");
    return { changed: true, signInAgain: true };
  });
}
export async function listSessions(actor: Actor) {
  enabled();
  return { data: (await repository.sessions(actor.id)).rows };
}
export async function revokeSession(actor: Actor, id: string) {
  enabled();
  uuid.parse(id);
  return unitOfWork(async (tx) => {
    const row = (await repository.revokeOwn(id, actor.id, tx)).rows[0];
    if (!row) throw new ApiError(404, "NOT_FOUND", "Session not found");
    await audit(tx, actor, "iaa_auth.sessions", id, "session_revoked");
    return { id, revoked: true };
  });
}
export async function currentUser(actor: Actor) {
  return {
    data: {
      ...(await repository.profile(actor.id)).rows[0],
      roles: actor.roles,
    },
  };
}
export async function getAccount(actor: Actor, id: string) {
  admin(actor);
  uuid.parse(id);
  const user = (await repository.profile(id)).rows[0];
  if (!user) throw new ApiError(404, "NOT_FOUND", "Account not found");
  return { data: { ...user, roles: (await repository.roles(id)).rows } };
}
export async function updateAccount(actor: Actor, id: string, input: unknown) {
  admin(actor);
  uuid.parse(id);
  const p = z
    .object({
      displayName: z.string().trim().min(1).max(150).optional(),
      isActive: z.boolean().optional(),
    })
    .strict()
    .refine((v) => Object.keys(v).length > 0, "Supply account changes")
    .parse(input);
  if (id === actor.id && p.isActive === false)
    throw new ApiError(409, "SELF_DISABLE", "Cannot disable your own account");
  return unitOfWork(async (tx) => {
    const user = (
      await repository.updateUser(
        id,
        p.displayName ?? null,
        p.isActive ?? null,
        tx,
      )
    ).rows[0];
    if (!user) throw new ApiError(404, "NOT_FOUND", "Account not found");
    if (p.isActive === false) await repository.revokeAll(id, tx);
    await audit(tx, actor, "iaa_auth.users", id, "account_updated", {
      fields: Object.keys(p),
    });
    return user;
  });
}
export async function setRoles(actor: Actor, id: string, input: unknown) {
  admin(actor);
  uuid.parse(id);
  const assignment = z
    .object({
      role: z.enum([
        "system_admin",
        "reviewer",
        "data_steward",
        "project_user",
        "management",
      ]),
      organisationId: uuid.optional(),
    })
    .strict();
  const p = z
    .object({ roles: z.array(assignment).min(1).max(10) })
    .strict()
    .parse(input);
  if (p.roles.some((r) => r.role !== "system_admin" && !r.organisationId))
    throw new ApiError(
      400,
      "ORGANISATION_REQUIRED",
      "Each non-admin role needs an organisation",
    );
  if (id === actor.id && !p.roles.some((r) => r.role === "system_admin"))
    throw new ApiError(
      409,
      "SELF_ROLE_CHANGE",
      "Another administrator must remove your administrator role",
    );
  return unitOfWork(async (tx) => {
    if (!(await repository.profile(id, tx)).rowCount)
      throw new ApiError(404, "NOT_FOUND", "Account not found");
    await repository.clearRoles(id, tx);
    for (const r of p.roles)
      await repository.assignRole(
        id,
        r.role,
        r.role === "system_admin" ? null : r.organisationId!,
        tx,
      );
    await repository.revokeAll(id, tx);
    await audit(tx, actor, "iaa_auth.users", id, "roles_updated");
    return { id, roles: p.roles, signInAgain: true };
  });
}
export async function resetPassword(actor: Actor, id: string, input: unknown) {
  enabled();
  admin(actor);
  uuid.parse(id);
  const p = z.object({ newPassword: passwordSchema }).strict().parse(input);
  return unitOfWork(async (tx) => {
    if (!(await repository.credentialById(id, tx)).rowCount)
      throw new ApiError(404, "NOT_FOUND", "Local password account not found");
    await repository.passwordUpdate(id, await hashPassword(p.newPassword), tx);
    await repository.revokeAll(id, tx);
    await audit(tx, actor, "iaa_auth.users", id, "password_reset");
    return { id, reset: true, signInAgain: true };
  });
}
export async function refresh(actor: Actor, req: Request) {
  enabled();
  const old = sessionToken(req);
  if (!old || !actor.sessionId)
    throw new ApiError(401, "INVALID_TOKEN", "A local session is required");
  return unitOfWork(async (tx) => {
    const token = "iaa_" + randomBytes(32).toString("base64url");
    const row = (
      await repository.rotateSession(
        actor.sessionId!,
        digest(old),
        digest(token),
        sessionHours(),
        tx,
      )
    ).rows[0];
    if (!row)
      throw new ApiError(
        401,
        "INVALID_TOKEN",
        "Session has changed or expired",
      );
    await audit(tx, actor, "iaa_auth.sessions", row.id, "session_rotated");
    return { accessToken: token, expiresAt: row.expires_at };
  });
}
