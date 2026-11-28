import { route, options } from "@/http/handler";
import * as controller from "@/controllers/business.controller";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = options;
export const GET = route(
  { access: "authenticated", status: 200 },
  controller.entity("infrastructure", "solar-installations", "listEntity"),
);
export const POST = route(
  { access: "authenticated", status: 201, body: "json" },
  controller.entity("infrastructure", "solar-installations", "createEntity"),
);
