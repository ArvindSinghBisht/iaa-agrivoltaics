import { route, options } from "@/http/handler";
import * as controller from "@/controllers/wp1-dashboard.controller";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = options;
export const GET = route(
  {
    access: "public",
    cacheControl: "private, max-age=20, stale-while-revalidate=40",
  },
  controller.unlocated,
);
