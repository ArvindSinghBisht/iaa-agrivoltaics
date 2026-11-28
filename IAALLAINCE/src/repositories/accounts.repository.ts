import type { PoolClient } from "pg";
import { execute } from "@/infrastructure/database/connection";
export const credentialByEmail = (email: string, tx?: PoolClient) =>
  execute(
    `SELECT u.id,u.email,u.display_name,u.organisation_id,u.is_active,c.password_hash FROM iaa_auth.users u JOIN iaa_auth.credentials c ON c.user_id=u.id WHERE lower(u.email)=lower($1) FOR UPDATE OF c,u`,
    [email],
    tx,
  );
export const credentialById = (id: string, tx?: PoolClient) =>
  execute(
    "SELECT password_hash FROM iaa_auth.credentials WHERE user_id=$1 FOR UPDATE",
    [id],
    tx,
  );
export const actorBySession = (hash: string) =>
  execute(
    `SELECT u.id,u.organisation_id,s.id AS session_id FROM iaa_auth.sessions s JOIN iaa_auth.users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.is_active`,
    [hash],
  );
export const roles = (id: string, tx?: PoolClient) =>
  execute(
    `SELECT r.code,ur.organisation_id FROM iaa_auth.user_roles ur JOIN iaa_auth.roles r ON r.id=ur.role_id WHERE ur.user_id=$1 AND (ur.expires_at IS NULL OR ur.expires_at>now())`,
    [id],
    tx,
  );
export const createSession = (
  id: string,
  hash: string,
  hours: number,
  tx?: PoolClient,
) =>
  execute(
    `INSERT INTO iaa_auth.sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+make_interval(hours=>$3::int)) RETURNING id,expires_at`,
    [id, hash, hours],
    tx,
  );
export const revokeSession = (hash: string, tx?: PoolClient) =>
  execute(
    "UPDATE iaa_auth.sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL RETURNING id,user_id",
    [hash],
    tx,
  );
export const revokeAll = (id: string, tx?: PoolClient) =>
  execute(
    "UPDATE iaa_auth.sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",
    [id],
    tx,
  );
export const passwordUpdate = (id: string, hash: string, tx?: PoolClient) =>
  execute(
    "UPDATE iaa_auth.credentials SET password_hash=$2,changed_at=now() WHERE user_id=$1",
    [id, hash],
    tx,
  );
export const sessions = (id: string) =>
  execute(
    "SELECT id,created_at,expires_at,last_used_at FROM iaa_auth.sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now() ORDER BY created_at DESC",
    [id],
  );
export const revokeOwn = (id: string, userId: string, tx?: PoolClient) =>
  execute(
    "UPDATE iaa_auth.sessions SET revoked_at=now() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL RETURNING id",
    [id, userId],
    tx,
  );
export const createUser = (
  email: string,
  name: string,
  org: string | null,
  tx?: PoolClient,
) =>
  execute(
    `INSERT INTO iaa_auth.users(identity_subject,email,display_name,organisation_id) VALUES('local:'||gen_random_uuid()::text,lower($1),$2,$3) RETURNING id,email,display_name,organisation_id,is_active`,
    [email, name, org],
    tx,
  );
export const createCredential = (id: string, hash: string, tx?: PoolClient) =>
  execute(
    "INSERT INTO iaa_auth.credentials(user_id,password_hash) VALUES($1,$2)",
    [id, hash],
    tx,
  );
export const assignRole = (
  id: string,
  role: string,
  org: string | null,
  tx?: PoolClient,
) =>
  execute(
    "INSERT INTO iaa_auth.user_roles(user_id,role_id,organisation_id) SELECT $1,id,$3 FROM iaa_auth.roles WHERE code=$2 RETURNING id",
    [id, role, org],
    tx,
  );
export const bootstrapLock = (tx: PoolClient) =>
  execute(
    "SELECT pg_advisory_xact_lock(hashtext('iaa-local-admin-bootstrap'))",
    [],
    tx,
  );
export const hasLocalAdministrator = (tx?: PoolClient) =>
  execute(
    `SELECT 1 FROM iaa_auth.credentials c JOIN iaa_auth.users u ON u.id=c.user_id JOIN iaa_auth.user_roles ur ON ur.user_id=u.id JOIN iaa_auth.roles r ON r.id=ur.role_id WHERE u.is_active AND r.code='system_admin' AND ur.organisation_id IS NULL AND (ur.expires_at IS NULL OR ur.expires_at>now()) LIMIT 1`,
    [],
    tx,
  );
export const throttle = (bucket: string, windowSeconds: number) =>
  execute(
    `INSERT INTO ops.api_rate_limits(bucket) VALUES($1) ON CONFLICT(bucket) DO UPDATE SET requests=CASE WHEN ops.api_rate_limits.window_start<now()-make_interval(secs=>$2) THEN 1 ELSE ops.api_rate_limits.requests+1 END,window_start=CASE WHEN ops.api_rate_limits.window_start<now()-make_interval(secs=>$2) THEN now() ELSE ops.api_rate_limits.window_start END RETURNING requests`,
    [bucket, windowSeconds],
  );
export const profile = (id: string, tx?: PoolClient) =>
  execute(
    "SELECT id,email,display_name,organisation_id,is_active FROM iaa_auth.users WHERE id=$1",
    [id],
    tx,
  );
export const updateUser = (
  id: string,
  name: string | null,
  active: boolean | null,
  tx?: PoolClient,
) =>
  execute(
    "UPDATE iaa_auth.users SET display_name=COALESCE($2,display_name),is_active=COALESCE($3,is_active) WHERE id=$1 RETURNING id,email,display_name,organisation_id,is_active",
    [id, name, active],
    tx,
  );
export const clearRoles = (id: string, tx?: PoolClient) =>
  execute("DELETE FROM iaa_auth.user_roles WHERE user_id=$1", [id], tx);
export const rotateSession = (
  id: string,
  oldHash: string,
  newHash: string,
  hours: number,
  tx?: PoolClient,
) =>
  execute(
    "UPDATE iaa_auth.sessions SET token_hash=$3,expires_at=now()+make_interval(hours=>$4::int),last_used_at=now() WHERE id=$1 AND token_hash=$2 AND revoked_at IS NULL AND expires_at>now() RETURNING id,expires_at",
    [id, oldHash, newHash, hours],
    tx,
  );
export const bootstrapTarget = (email: string, tx: PoolClient) =>
  execute(
    `SELECT u.id,u.email,u.display_name,u.organisation_id,u.is_active,EXISTS(SELECT 1 FROM iaa_auth.user_roles ur JOIN iaa_auth.roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code='system_admin' AND ur.organisation_id IS NULL AND (ur.expires_at IS NULL OR ur.expires_at>now())) AS is_admin,EXISTS(SELECT 1 FROM iaa_auth.credentials c WHERE c.user_id=u.id) AS has_password FROM iaa_auth.users u WHERE lower(u.email)=lower($1) FOR UPDATE`,
    [email],
    tx,
  );
