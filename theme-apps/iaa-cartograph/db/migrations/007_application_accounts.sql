BEGIN;
CREATE TABLE iaa_auth.credentials (
 user_id uuid PRIMARY KEY REFERENCES iaa_auth.users(id),
 password_hash text NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE iaa_auth.sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES iaa_auth.users(id),
 token_hash text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 last_used_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 CHECK(expires_at>created_at)
);
CREATE INDEX ON iaa_auth.sessions(user_id,expires_at) WHERE revoked_at IS NULL;
REVOKE ALL ON iaa_auth.credentials,iaa_auth.sessions FROM PUBLIC;
COMMIT;
