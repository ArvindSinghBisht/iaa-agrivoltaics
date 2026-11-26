import page from "./public/index.html";

const COOKIE = "iaa_admin_session";
const MAX_AGE_SEC = 60 * 60 * 8;

function b64url(buf) {
  const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : buf;
  let str = "";
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromB64url(s) {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function safeEqualStr(a, b) {
  const aa = new TextEncoder().encode(String(a));
  const bb = new TextEncoder().encode(String(b));
  if (aa.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

async function sha256(text) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

async function signingKey(password) {
  return sha256(`iaa-admin-session:${password}`);
}

async function hmacSign(keyBytes, payload) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
}

function expectedUser(env) {
  return String(env.ADMIN_USERNAME || "admin").trim() || "admin";
}

function adminConfigured(env) {
  return !!(env.ADMIN_PASSWORD && String(env.ADMIN_PASSWORD).length);
}

async function verifyCredentials(env, username, password) {
  if (!adminConfigured(env)) return false;
  return (
    safeEqualStr(String(username || "").trim(), expectedUser(env)) &&
    safeEqualStr(String(password || ""), String(env.ADMIN_PASSWORD))
  );
}

async function mintSession(env, username) {
  const key = await signingKey(String(env.ADMIN_PASSWORD));
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_SEC;
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ u: String(username || expectedUser(env)), exp })));
  const sig = b64url(await hmacSign(key, payload));
  return `${payload}.${sig}`;
}

async function readSessionToken(env, token) {
  if (!adminConfigured(env) || !token || !String(token).includes(".")) return null;
  const [payload, sig] = String(token).split(".", 2);
  const key = await signingKey(String(env.ADMIN_PASSWORD));
  const expected = b64url(await hmacSign(key, payload));
  if (!safeEqualStr(sig, expected)) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    if (!data || typeof data.exp !== "number" || data.exp * 1000 < Date.now()) return null;
    if (!data.u) return null;
    return { user: String(data.u) };
  } catch {
    return null;
  }
}

function parseCookieHeader(header) {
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

function sessionCookie(token) {
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${MAX_AGE_SEC}; HttpOnly; Secure; SameSite=Lax`;
}

function clearSessionCookie() {
  return `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "private, no-store", ...headers },
  });
}

async function handleAdmin(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/api/admin/session" && request.method === "GET") {
    if (!adminConfigured(env)) return json({ ok: false, configured: false });
    const cookies = parseCookieHeader(request.headers.get("cookie"));
    const session = await readSessionToken(env, cookies[COOKIE] || "");
    if (!session) return json({ ok: false, configured: true });
    return json({ ok: true, configured: true, user: session.user });
  }
  if (url.pathname === "/api/admin/logout" && request.method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": clearSessionCookie() });
  }
  if (url.pathname === "/api/admin/login" && request.method === "POST") {
    if (!adminConfigured(env)) return json({ ok: false, error: "not_configured" }, 503);
    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    if (!(await verifyCredentials(env, body.username, body.password))) {
      return json({ ok: false, error: "invalid" }, 401);
    }
    const user = String(body.username || "").trim() || "admin";
    const token = await mintSession(env, user);
    return json({ ok: true, user }, 200, { "set-cookie": sessionCookie(token) });
  }
  return json({ ok: false, error: "not_found" }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/admin/")) return handleAdmin(request, env);
    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(page, {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
