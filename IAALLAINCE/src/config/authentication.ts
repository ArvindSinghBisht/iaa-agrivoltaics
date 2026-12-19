import { InfrastructureError } from "@/lib/errors";

function hostedProduction() {
  return (
    process.env.NODE_ENV === "production" &&
    !!(process.env.CURSOR_APP_ID || process.env.VERCEL)
  );
}

export function authenticationMode() {
  const external = !!(
    process.env.OIDC_JWKS_URL &&
    process.env.OIDC_ISSUER &&
    process.env.OIDC_AUDIENCE &&
    !process.env.OIDC_JWKS_URL.includes(".example")
  );
  const configured = process.env.AUTH_MODE?.trim();
  // Hosted Cursor/Vercel production never uses local password auth.
  // ALLOW_HOSTED_LOCAL_AUTH is ignored so a single env flag cannot reopen it.
  const hosted = hostedProduction();
  const production = process.env.NODE_ENV === "production";
  // Production password login stays off unless a private install opts in.
  // Hosted Cursor/Vercel production ignores that opt-in.
  const localAllowed =
    !production ||
    (!hosted && process.env.ALLOW_PRODUCTION_LOCAL_AUTH === "true");
  let mode =
    configured ||
    (external || production ? "oidc" : "local");
  if (mode !== "local" && mode !== "oidc")
    throw new InfrastructureError(
      "AUTH_CONFIGURATION",
      "AUTH_MODE must be local or oidc",
    );
  if (mode === "local" && !localAllowed) mode = "oidc";
  return mode;
}
export function sessionHours() {
  const n = Number(process.env.SESSION_HOURS ?? 8);
  if (!Number.isInteger(n) || n < 1 || n > 168)
    throw new InfrastructureError(
      "AUTH_CONFIGURATION",
      "SESSION_HOURS must be between 1 and 168",
    );
  return n;
}
