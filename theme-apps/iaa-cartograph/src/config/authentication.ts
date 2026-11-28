import { InfrastructureError } from "@/lib/errors";
export function authenticationMode() {
  const external = !!(
    process.env.OIDC_JWKS_URL &&
    process.env.OIDC_ISSUER &&
    process.env.OIDC_AUDIENCE &&
    !process.env.OIDC_JWKS_URL.includes(".example")
  );
  const mode = process.env.AUTH_MODE ?? (external ? "oidc" : "local");
  if (mode !== "local" && mode !== "oidc")
    throw new InfrastructureError(
      "AUTH_CONFIGURATION",
      "AUTH_MODE must be local or oidc",
    );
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
