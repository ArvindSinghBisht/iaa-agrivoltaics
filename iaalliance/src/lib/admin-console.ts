function flagTrue(value: string | undefined) {
  const v = value?.trim().toLowerCase();
  return v === "true" || v === "1" || v === "yes";
}

function flagFalse(value: string | undefined) {
  const v = value?.trim().toLowerCase();
  return v === "false" || v === "0" || v === "no";
}

export function hostedSurface() {
  return !!(
    process.env.VERCEL ||
    process.env.NODE_ENV === "production"
  );
}

/** Hosted app platforms — never accept shared ADMIN_USERNAME/PASSWORD login.
 * Vercel sets VERCEL. A published Grok app sets CURSOR_APP_ID and does not set VERCEL. */
export function hostedPlatform() {
  return !!(process.env.VERCEL || process.env.CURSOR_APP_ID);
}

/**
 * Shared-password /backend login is local (or private VPS) only.
 * On hosted platforms it stays closed even when the admin console is enabled.
 */
export function passwordAdminAuthAllowed() {
  return !hostedPlatform();
}

/**
 * Admin API console (/backend) and /api/admin/* are off by default on hosted
 * production. Enabling them on a hosted surface requires all of:
 * ENABLE_ADMIN_CONSOLE=true, ALLOW_HOSTED_ADMIN_CONSOLE=true, and AUTH_MODE=oidc
 * (or unset, which defaults to oidc). Local password mode never unlocks it,
 * and hosted platforms still refuse ADMIN_USERNAME/PASSWORD login.
 */
export function adminConsoleEnabled() {
  const flag = process.env.ENABLE_ADMIN_CONSOLE;
  if (flagFalse(flag)) return false;

  const hosted = hostedSurface();
  if (!flagTrue(flag)) return !hosted;
  if (!hosted) return true;

  if (!flagTrue(process.env.ALLOW_HOSTED_ADMIN_CONSOLE)) return false;
  // Hosted console is OIDC-only. AUTH_MODE=local never unlocks it, even when
  // authenticationMode() would coerce hosted local → oidc elsewhere.
  const mode = (process.env.AUTH_MODE || "oidc").trim().toLowerCase();
  if (mode === "local") return false;
  return mode === "oidc";
}
