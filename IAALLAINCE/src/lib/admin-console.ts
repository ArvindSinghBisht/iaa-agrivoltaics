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
    process.env.CURSOR_APP_ID ||
    process.env.VERCEL ||
    process.env.NODE_ENV === "production"
  );
}

/**
 * Admin API console (/backend) and /api/admin/* are off by default on hosted
 * production. Hosted surfaces never enable them with local password auth —
 * only ENABLE_ADMIN_CONSOLE=true with AUTH_MODE=oidc (or unset → oidc).
 */
export function adminConsoleEnabled() {
  const flag = process.env.ENABLE_ADMIN_CONSOLE;
  if (flagFalse(flag)) return false;

  const hosted = hostedSurface();
  if (!flagTrue(flag)) return !hosted;
  if (!hosted) return true;

  const mode = (process.env.AUTH_MODE || "oidc").trim().toLowerCase();
  return mode === "oidc";
}
