import { clearSessionCookie } from "../../../../lib/admin-auth.js";

export const dynamic = "force-dynamic";

function assertSameSiteMutation(request) {
  const site = request.headers.get("sec-fetch-site");
  if (!site || site === "same-origin" || site === "none") return true;
  return false;
}

export async function POST(request) {
  if (!assertSameSiteMutation(request)) {
    return Response.json(
      { ok: false, error: "forbidden" },
      { status: 403, headers: { "cache-control": "private, no-store" } }
    );
  }
  return Response.json(
    { ok: true },
    {
      status: 200,
      headers: {
        "cache-control": "private, no-store",
        "set-cookie": clearSessionCookie(),
      },
    }
  );
}
