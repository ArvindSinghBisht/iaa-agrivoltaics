import { route, options } from "@/http/handler";
import * as controller from "@/controllers/business.controller";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = options;
export const GET = route(
  { access: "authenticated", status: 200 },
  controller.entity("infrastructure", "solar-installations", "getEntity"),
);
export const PATCH = route(
  { access: "authenticated", status: 200, body: "json" },
  controller.entity("infrastructure", "solar-installations", "updateEntity"),
);
