import { test } from "node:test";
import assert from "node:assert/strict";
import { authenticationMode } from "../src/config/authentication";
import {
  adminConsoleEnabled,
  passwordAdminAuthAllowed,
} from "../src/lib/admin-console";
import { passwordAdminAuthAllowed as passwordLoginAllowed } from "../src/lib/admin-auth.js";

const env = process.env as Record<string, string | undefined>;

function setEnv(key: string, value: string | undefined) {
  if (value === undefined) delete env[key];
  else env[key] = value;
}

test("Hosted production refuses AUTH_MODE=local", () => {
  const prev = {
    NODE_ENV: env.NODE_ENV,
    VERCEL: env.VERCEL,
    AUTH_MODE: env.AUTH_MODE,
    OIDC_JWKS_URL: env.OIDC_JWKS_URL,
    OIDC_ISSUER: env.OIDC_ISSUER,
    OIDC_AUDIENCE: env.OIDC_AUDIENCE,
  };
  try {
    setEnv("NODE_ENV", "production");
    setEnv("VERCEL", "1");
    setEnv("AUTH_MODE", "local");
    setEnv("OIDC_JWKS_URL", undefined);
    setEnv("OIDC_ISSUER", undefined);
    setEnv("OIDC_AUDIENCE", undefined);
    assert.equal(authenticationMode(), "oidc");
  } finally {
    for (const [key, value] of Object.entries(prev)) setEnv(key, value);
  }
});

test("Production refuses local password auth unless a private install opts in", () => {
  const prev = {
    NODE_ENV: env.NODE_ENV,
    VERCEL: env.VERCEL,
    CURSOR_APP_ID: env.CURSOR_APP_ID,
    AUTH_MODE: env.AUTH_MODE,
    ALLOW_PRODUCTION_LOCAL_AUTH: env.ALLOW_PRODUCTION_LOCAL_AUTH,
    OIDC_JWKS_URL: env.OIDC_JWKS_URL,
    OIDC_ISSUER: env.OIDC_ISSUER,
    OIDC_AUDIENCE: env.OIDC_AUDIENCE,
  };
  try {
    setEnv("NODE_ENV", "production");
    setEnv("VERCEL", undefined);
    setEnv("CURSOR_APP_ID", undefined);
    setEnv("AUTH_MODE", "local");
    setEnv("ALLOW_PRODUCTION_LOCAL_AUTH", undefined);
    setEnv("OIDC_JWKS_URL", undefined);
    setEnv("OIDC_ISSUER", undefined);
    setEnv("OIDC_AUDIENCE", undefined);
    assert.equal(authenticationMode(), "oidc");
    setEnv("ALLOW_PRODUCTION_LOCAL_AUTH", "true");
    assert.equal(authenticationMode(), "local");
  } finally {
    for (const [key, value] of Object.entries(prev)) setEnv(key, value);
  }
});

test("Published Grok production refuses local password auth and shared admin login", () => {
  const prev = {
    NODE_ENV: env.NODE_ENV,
    VERCEL: env.VERCEL,
    CURSOR_APP_ID: env.CURSOR_APP_ID,
    AUTH_MODE: env.AUTH_MODE,
    ALLOW_PRODUCTION_LOCAL_AUTH: env.ALLOW_PRODUCTION_LOCAL_AUTH,
    OIDC_JWKS_URL: env.OIDC_JWKS_URL,
    OIDC_ISSUER: env.OIDC_ISSUER,
    OIDC_AUDIENCE: env.OIDC_AUDIENCE,
  };
  try {
    setEnv("NODE_ENV", "production");
    setEnv("VERCEL", undefined);
    setEnv("CURSOR_APP_ID", "app_test");
    setEnv("AUTH_MODE", "local");
    setEnv("ALLOW_PRODUCTION_LOCAL_AUTH", "true");
    setEnv("OIDC_JWKS_URL", undefined);
    setEnv("OIDC_ISSUER", undefined);
    setEnv("OIDC_AUDIENCE", undefined);
    assert.equal(authenticationMode(), "oidc");
    assert.equal(passwordAdminAuthAllowed(), false);
    assert.equal(passwordLoginAllowed(), false);
  } finally {
    for (const [key, value] of Object.entries(prev)) setEnv(key, value);
  }
});

test("Hosted admin console stays closed for local auth even with both flags", () => {
  const prev = {
    NODE_ENV: env.NODE_ENV,
    VERCEL: env.VERCEL,
    ENABLE_ADMIN_CONSOLE: env.ENABLE_ADMIN_CONSOLE,
    ALLOW_HOSTED_ADMIN_CONSOLE: env.ALLOW_HOSTED_ADMIN_CONSOLE,
    ALLOW_LOCAL_ADMIN_CONSOLE: env.ALLOW_LOCAL_ADMIN_CONSOLE,
    AUTH_MODE: env.AUTH_MODE,
  };
  try {
    setEnv("NODE_ENV", "production");
    setEnv("VERCEL", "1");
    setEnv("ENABLE_ADMIN_CONSOLE", "true");
    setEnv("ALLOW_HOSTED_ADMIN_CONSOLE", "true");
    setEnv("ALLOW_LOCAL_ADMIN_CONSOLE", "true");
    setEnv("AUTH_MODE", "local");
    assert.equal(adminConsoleEnabled(), false);
    assert.equal(passwordAdminAuthAllowed(), false);
  } finally {
    for (const [key, value] of Object.entries(prev)) setEnv(key, value);
  }
});
