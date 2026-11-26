import {
  adminConfigured,
  verifyCredentials,
  mintSession,
  sessionCookie,
} from "../../../../lib/admin-auth.js";

export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!adminConfigured()) {
    return Response.json(
      { ok: false, error: "not_configured" },
      { status: 503, headers: { "cache-control": "private, no-store" } }
    );
  }
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const username = String(body.username || "");
  const password = String(body.password || "");
  if (!verifyCredentials(username, password)) {
    return Response.json(
      { ok: false, error: "invalid" },
      { status: 401, headers: { "cache-control": "private, no-store" } }
    );
  }
  const user = String(username || "").trim() || "admin";
  const token = mintSession(user);
  if (!token) {
    return Response.json(
      { ok: false, error: "not_configured" },
      { status: 503, headers: { "cache-control": "private, no-store" } }
    );
  }
  return Response.json(
    { ok: true, user },
    {
      status: 200,
      headers: {
        "cache-control": "private, no-store",
        "set-cookie": sessionCookie(token),
      },
    }
  );
}
