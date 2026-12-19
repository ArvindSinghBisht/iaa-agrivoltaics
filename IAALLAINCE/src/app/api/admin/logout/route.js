import { clearSessionCookie } from "../../../../lib/admin-auth.js";
import { adminConsoleEnabled } from "@/lib/admin-console";

export const dynamic = "force-dynamic";

function assertSameSiteMutation(request) {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return true;
  if (site) return false;
  const origin = request.headers.get("origin");
  return Boolean(origin && origin !== "null");
}

export async function POST(request) {
  if (!adminConsoleEnabled()) {
    return Response.json(
      { ok: false, error: "not_available" },
      { status: 404, headers: { "cache-control": "private, no-store" } },
    );
  }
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
