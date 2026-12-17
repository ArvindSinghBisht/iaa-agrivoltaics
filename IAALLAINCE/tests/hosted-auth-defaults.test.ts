import { test } from "node:test";
import assert from "node:assert/strict";
import { authenticationMode } from "../src/config/authentication";
import {
  adminConsoleEnabled,
  passwordAdminAuthAllowed,
} from "../src/lib/admin-console";

test("Hosted production refuses AUTH_MODE=local", () => {
  const prev = {
    NODE_ENV: process.env.NODE_ENV,
    CURSOR_APP_ID: process.env.CURSOR_APP_ID,
    AUTH_MODE: process.env.AUTH_MODE,
    OIDC_JWKS_URL: process.env.OIDC_JWKS_URL,
    OIDC_ISSUER: process.env.OIDC_ISSUER,
    OIDC_AUDIENCE: process.env.OIDC_AUDIENCE,
  };
  try {
    process.env.NODE_ENV = "production";
    process.env.CURSOR_APP_ID = "test-app";
    process.env.AUTH_MODE = "local";
    delete process.env.OIDC_JWKS_URL;
    delete process.env.OIDC_ISSUER;
    delete process.env.OIDC_AUDIENCE;
    assert.equal(authenticationMode(), "oidc");
  } finally {
    for (const [key, value] of Object.entries(prev)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("Hosted admin console stays closed for local auth even with both flags", () => {
  const prev = {
    NODE_ENV: process.env.NODE_ENV,
    CURSOR_APP_ID: process.env.CURSOR_APP_ID,
    ENABLE_ADMIN_CONSOLE: process.env.ENABLE_ADMIN_CONSOLE,
    ALLOW_HOSTED_ADMIN_CONSOLE: process.env.ALLOW_HOSTED_ADMIN_CONSOLE,
    ALLOW_LOCAL_ADMIN_CONSOLE: process.env.ALLOW_LOCAL_ADMIN_CONSOLE,
    AUTH_MODE: process.env.AUTH_MODE,
  };
  try {
    process.env.NODE_ENV = "production";
    process.env.CURSOR_APP_ID = "test-app";
    process.env.ENABLE_ADMIN_CONSOLE = "true";
    process.env.ALLOW_HOSTED_ADMIN_CONSOLE = "true";
    process.env.ALLOW_LOCAL_ADMIN_CONSOLE = "true";
    process.env.AUTH_MODE = "local";
    assert.equal(adminConsoleEnabled(), false);
    assert.equal(passwordAdminAuthAllowed(), false);
  } finally {
    for (const [key, value] of Object.entries(prev)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
