import { InfrastructureError } from "@/lib/errors";

function hostedProduction() {
  return (
    process.env.NODE_ENV === "production" &&
    !!(process.env.CURSOR_APP_ID || process.env.VERCEL)
  );
}

function flagTrue(value: string | undefined) {
  const v = value?.trim().toLowerCase();
  return v === "true" || v === "1" || v === "yes";
}

export function authenticationMode() {
  const external = !!(
    process.env.OIDC_JWKS_URL &&
    process.env.OIDC_ISSUER &&
    process.env.OIDC_AUDIENCE &&
    !process.env.OIDC_JWKS_URL.includes(".example")
  );
  const configured = process.env.AUTH_MODE?.trim();
  // Hosted production must not use local password auth, even when AUTH_MODE=local,
  // unless ALLOW_HOSTED_LOCAL_AUTH is explicitly set.
  const hosted = hostedProduction();
  let mode =
    configured ||
    (external ? "oidc" : hosted ? "oidc" : "local");
  if (mode !== "local" && mode !== "oidc")
    throw new InfrastructureError(
      "AUTH_CONFIGURATION",
      "AUTH_MODE must be local or oidc",
    );
  if (hosted && mode === "local" && !flagTrue(process.env.ALLOW_HOSTED_LOCAL_AUTH))
    mode = "oidc";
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
