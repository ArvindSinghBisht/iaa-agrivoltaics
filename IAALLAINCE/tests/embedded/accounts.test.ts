import { test } from "node:test";
import assert from "node:assert/strict";
import { embeddedDatabase } from "./database";
import {
  bootstrapAdministrator,
  createAccount,
  changePassword,
  resetPassword,
  setRoles,
  updateAccount,
} from "../../src/services/accounts";
import { authenticate } from "../../src/lib/auth";
import { POST as loginRoute } from "../../src/app/api/v1/auth/login/route";
import { POST as logoutRoute } from "../../src/app/api/v1/auth/logout/route";
import { POST as refreshRoute } from "../../src/app/api/v1/auth/refresh/route";
import { GET as meRoute } from "../../src/app/api/v1/auth/profile/route";
import { GET as sessionsRoute } from "../../src/app/api/v1/auth/sessions/route";
import {
  GET as projectsRoute,
  POST as createProjectRoute,
} from "../../src/app/api/v1/projects/route";
import * as entities from "../../src/services/entities";
import { createProject } from "../../src/services/project-editor";
import { resourceWrite } from "../../src/services/resources";
const req = (path: string, token?: string, body?: unknown, method?: string) =>
  new Request("http://localhost/api/v1/" + path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...((method ?? (body === undefined ? "GET" : "POST")) === "GET"
        ? {}
        : { "Sec-Fetch-Site": "same-origin" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
test(
  "Application login, sessions, account administration and business APIs work without an external provider",
  { timeout: 120000 },
  async (t) => {
    const fixture = await embeddedDatabase();
    const old = process.env.AUTH_MODE;
    process.env.AUTH_MODE = "local";
    try {
      const existing = (
        await fixture.pool.query(
          "INSERT INTO iaa_auth.users(identity_subject,email,display_name) VALUES('existing-provider-admin','admin@example.invalid','Existing admin') RETURNING id",
        )
      ).rows[0];
      await fixture.pool.query(
        "INSERT INTO iaa_auth.user_roles(user_id,role_id) SELECT $1,id FROM iaa_auth.roles WHERE code='system_admin'",
        [existing.id],
      );
      const root = await bootstrapAdministrator({
        email: "admin@example.invalid",
        displayName: "Admin",
        password: "InitialAdminPassword-1",
      });
      await assert.rejects(
        () =>
          bootstrapAdministrator({
            email: "other@example.invalid",
            displayName: "Other",
            password: "InitialAdminPassword-2",
          }),
        /already exists/,
      );
      const wrong = await loginRoute(
        req("auth/login", undefined, {
          email: "admin@example.invalid",
          password: "incorrect",
        }),
      );
      assert.equal(wrong.status, 401);
      let response = await loginRoute(
        req("auth/login", undefined, {
          email: "ADMIN@example.invalid",
          password: "InitialAdminPassword-1",
        }),
      );
      assert.equal(response.status, 200);
      assert.match(response.headers.get("set-cookie") ?? "", /HttpOnly/);
      let token = (await response.json()).data.accessToken;
      let actor = await authenticate(req("auth/me", token));
      assert.equal(actor.id, root.id);
      await t.test(
        "Browser cookie sessions require a valid origin on writes",
        async () => {
          const cookie = "iaa_session=" + token;
          assert.equal(
            (
              await authenticate(
                new Request("http://localhost/api/v1/auth/me", {
                  headers: { cookie },
                }),
              )
            ).id,
            root.id,
          );
          await assert.rejects(
            () =>
              authenticate(
                new Request("http://localhost/api/v1/projects", {
                  method: "POST",
                  headers: { cookie },
                }),
              ),
            /Origin/,
          );
        },
      );
      const org = await entities.saveEntity(
        actor,
        "reference",
        "organisations",
        {
          code: "APP",
          name: "Application partner",
          organisationType: "research",
        },
      );
      const area = await entities.saveEntity(actor, "reference", "areas", {
        codeSystem: "APP",
        code: "A",
        name: "Application district",
        level: "district",
      });
      const member = await createAccount(actor, {
        email: "contributor@example.invalid",
        displayName: "Contributor",
        password: "ContributorPassword-1",
        role: "project_user",
        organisationId: org.id,
      });
      response = await loginRoute(
        req("auth/login", undefined, {
          email: "contributor@example.invalid",
          password: "ContributorPassword-1",
        }),
      );
      const memberToken = (await response.json()).data.accessToken;
      const memberActor = await authenticate(req("auth/me", memberToken));
      await t.test(
        "Role checks deny ordinary users access to admin data and users",
        async () => {
          await assert.rejects(
            () =>
              createAccount(memberActor, {
                email: "bad@example.invalid",
                displayName: "Bad",
                password: "AnotherPassword-12",
                role: "system_admin",
              }),
            /administrator/,
          );
          await assert.rejects(
            () =>
              entities.listEntity(
                memberActor,
                "reference",
                "organisations",
                {},
              ),
            /administrator/,
          );
        },
      );
      response = await createProjectRoute(
        req("projects", memberToken, {
          code: "APP-P1",
          organisationId: org.id,
          profile: {
            name: "Application project",
            areaId: area.id,
            status: "planned",
            effectiveFrom: "2026-11-01",
          },
        }),
      );
      assert.equal(response.status, 201);
      const project = (await response.json()).data;
      assert.equal(
        (await projectsRoute(req("projects", memberToken))).status,
        200,
      );
      await t.test(
        "Named project section APIs persist typed facts and enforce parent identity",
        async () => {
          const record = await entities.writeSection(
            memberActor,
            "profile",
            project.version.id,
            "designs",
            { arrayCode: "A", moduleCount: 100, clearanceM: 3 },
          );
          const rows = await entities.listSection(
            memberActor,
            "profile",
            project.version.id,
            "designs",
            {},
          );
          assert.equal(rows.data[0].module_count, 100);
          await entities.writeSection(
            memberActor,
            "profile",
            project.version.id,
            "designs",
            { clearanceM: 4 },
            record.id,
          );
          const second = await createProject(memberActor, {
            code: "APP-P2",
            organisationId: org.id,
            profile: {
              name: "Second",
              areaId: area.id,
              status: "planned",
              effectiveFrom: "2026-11-01",
            },
          });
          await assert.rejects(
            () =>
              entities.writeSection(
                memberActor,
                "profile",
                second.version.id,
                "designs",
                {},
                record.id,
                true,
              ),
            /does not belong/,
          );
          await entities.writeSection(
            memberActor,
            "profile",
            project.version.id,
            "designs",
            {},
            record.id,
            true,
          );
          assert.equal(
            (
              await entities.listSection(
                memberActor,
                "profile",
                project.version.id,
                "designs",
                {},
              )
            ).data.length,
            0,
          );
        },
      );
      await t.test(
        "Refresh rotates tokens and logout immediately revokes them",
        async () => {
          const refreshed = await refreshRoute(
            req("auth/refresh", token, undefined, "POST"),
          );
          assert.equal(refreshed.status, 200);
          const next = (await refreshed.json()).data.accessToken;
          await assert.rejects(
            () => authenticate(req("auth/me", token)),
            /invalid|expired/,
          );
          token = next;
          actor = await authenticate(req("auth/me", token));
          const sessions = await sessionsRoute(req("auth/sessions", token));
          assert.ok((await sessions.json()).data.length > 0);
        },
      );
      await t.test(
        "Password changes and administrative resets revoke all old sessions",
        async () => {
          await changePassword(memberActor, {
            currentPassword: "ContributorPassword-1",
            newPassword: "ContributorPassword-2",
          });
          await assert.rejects(
            () => authenticate(req("auth/me", memberToken)),
            /invalid|expired/,
          );
          await resetPassword(actor, member.id, {
            newPassword: "ContributorPassword-3",
          });
          const result = await loginRoute(
            req("auth/login", undefined, {
              email: "contributor@example.invalid",
              password: "ContributorPassword-3",
            }),
          );
          assert.equal(result.status, 200);
        },
      );
      await t.test(
        "Role changes and deactivation take effect immediately",
        async () => {
          await setRoles(actor, member.id, {
            roles: [{ role: "management", organisationId: org.id }],
          });
          const logged = await loginRoute(
            req("auth/login", undefined, {
              email: "contributor@example.invalid",
              password: "ContributorPassword-3",
            }),
          );
          const credential = (await logged.json()).data.accessToken;
          assert.equal(
            (await authenticate(req("auth/me", credential))).roles[0].code,
            "management",
          );
          await updateAccount(actor, member.id, { isActive: false });
          await assert.rejects(
            () => authenticate(req("auth/me", credential)),
            /invalid|expired/,
          );
          await assert.rejects(
            () =>
              setRoles(actor, actor.id, {
                roles: [{ role: "management", organisationId: org.id }],
              }),
            /Another administrator/,
          );
        },
      );
      const profile = await meRoute(req("auth/profile", token));
      assert.equal((await profile.json()).data.email, "admin@example.invalid");
      const signedOut = await logoutRoute(
        req("auth/logout", token, undefined, "POST"),
      );
      assert.equal(signedOut.status, 200);
      assert.match(signedOut.headers.get("set-cookie") ?? "", /Max-Age=0/);
      assert.equal((await meRoute(req("auth/profile", token))).status, 401);
      const hashes = (
        await fixture.pool.query(
          "SELECT password_hash FROM iaa_auth.credentials",
        )
      ).rows;
      assert.ok(
        hashes.every(
          (h) =>
            h.password_hash.startsWith("scrypt-v1$") &&
            !h.password_hash.includes("Password"),
        ),
      );
    } finally {
      if (old) process.env.AUTH_MODE = old;
      else delete process.env.AUTH_MODE;
      await fixture.close();
    }
  },
);
