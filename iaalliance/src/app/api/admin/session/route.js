import { adminConfigured, sessionFromRequest } from "../../../../lib/admin-auth.js";
import { adminConsoleEnabled } from "@/lib/admin-console";

export const dynamic = "force-dynamic";

export async function GET(request) {
  if (!adminConsoleEnabled()) {
    return Response.json(
      { ok: false, error: "not_available" },
      { status: 404, headers: { "cache-control": "private, no-store" } },
    );
  }
  if (!adminConfigured()) {
    return Response.json(
      { ok: false, configured: false },
      { status: 200, headers: { "cache-control": "private, no-store" } }
    );
  }
  const session = sessionFromRequest(request);
  if (!session) {
    return Response.json(
      { ok: false, configured: true },
      { status: 200, headers: { "cache-control": "private, no-store" } }
    );
  }
  return Response.json(
    { ok: true, configured: true, user: session.user },
    { status: 200, headers: { "cache-control": "private, no-store" } }
  );
}
