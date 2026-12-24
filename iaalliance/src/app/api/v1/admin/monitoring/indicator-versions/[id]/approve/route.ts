import { route, options } from "@/http/handler";
import * as controller from "@/controllers/business.controller";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = options;
export const POST = route(
  { access: "authenticated", status: 200, body: "json" },
  controller.definitionTransition("indicators", "approve"),
);
