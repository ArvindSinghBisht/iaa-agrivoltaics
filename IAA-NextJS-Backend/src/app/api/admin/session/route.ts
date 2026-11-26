import { adminConfigured, sessionFromRequest } from "@/lib/admin-portal-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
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
