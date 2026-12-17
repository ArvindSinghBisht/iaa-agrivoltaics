import { createHmac, timingSafeEqual, createHash } from "node:crypto";

const COOKIE = "iaa_admin_session";
const MAX_AGE_SEC = 60 * 60 * 8;

function requiredPassword() {
  return String(process.env.ADMIN_PASSWORD || "");
}

function expectedUser() {
  /* Require an explicit username — do not default to "admin". */
  return String(process.env.ADMIN_USERNAME || "").trim();
}

function signingKey() {
  const pass = requiredPassword();
  if (!pass) return "";
  return createHash("sha256").update(`iaa-admin-session:${pass}`).digest();
}

function b64url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromB64url(s) {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  return Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

function safeEqualStr(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (aa.length !== bb.length) return false;
  return timingSafeEqual(aa, bb);
}

/** Shared password admin auth is refused on Cursor/Vercel hosts. */
export function passwordAdminAuthAllowed() {
  return !(process.env.CURSOR_APP_ID || process.env.VERCEL);
}

export function adminConfigured() {
  if (!passwordAdminAuthAllowed()) return false;
  return requiredPassword().length > 0 && expectedUser().length > 0;
}

export function verifyCredentials(username, password) {
  if (!adminConfigured()) return false;
  const expected = expectedUser();
  if (!expected) return false;
  const userOk = safeEqualStr(String(username || "").trim(), expected);
  const passOk = safeEqualStr(String(password || ""), requiredPassword());
  return userOk && passOk;
}

export function mintSession(username) {
  const key = signingKey();
  if (!key) return null;
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_SEC;
  const payload = b64url(JSON.stringify({ u: String(username || expectedUser()), exp }));
  const sig = b64url(createHmac("sha256", key).update(payload).digest());
  return `${payload}.${sig}`;
}

export function readSessionToken(token) {
  const key = signingKey();
  if (!key || !token || !String(token).includes(".")) return null;
  const [payload, sig] = String(token).split(".", 2);
  const expected = b64url(createHmac("sha256", key).update(payload).digest());
  if (!safeEqualStr(sig, expected)) return null;
  try {
    const data = JSON.parse(fromB64url(payload).toString("utf8"));
    if (!data || typeof data.exp !== "number" || data.exp * 1000 < Date.now()) return null;
    if (!data.u) return null;
    return { user: String(data.u) };
  } catch {
    return null;
  }
}

export function parseCookieHeader(header) {
  const out = {};
  String(header || "")
    .split(";")
    .forEach((part) => {
      const i = part.indexOf("=");
      if (i < 0) return;
      const k = part.slice(0, i).trim();
      const v = part.slice(i + 1).trim();
      if (k) out[k] = decodeURIComponent(v);
    });
  return out;
}

export function sessionFromRequest(request) {
  const cookies = parseCookieHeader(request.headers.get("cookie"));
  return readSessionToken(cookies[COOKIE] || "");
}

export function sessionCookie(token) {
  const secure = process.env.NODE_ENV === "production" || process.env.VERCEL || process.env.CURSOR_APP_ID;
  const parts = [
    `${COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${MAX_AGE_SEC}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookie() {
  const secure = process.env.NODE_ENV === "production" || process.env.VERCEL || process.env.CURSOR_APP_ID;
  const parts = [`${COOKIE}=`, "Path=/", "Max-Age=0", "HttpOnly", "SameSite=Lax"];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export { COOKIE, MAX_AGE_SEC };
