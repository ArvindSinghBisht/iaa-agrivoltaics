import { route, options } from "@/http/handler";
import * as controller from "@/controllers/wp1-dashboard.controller";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = options;
export const POST = route(
  { access: "public", body: "json", shadingLimit: true },
  controller.shading,
);
