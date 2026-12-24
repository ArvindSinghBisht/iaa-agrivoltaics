import assert from "node:assert/strict";
import test from "node:test";
import { ApiError } from "../src/lib/http";
import { publicPlanningLimit } from "../src/lib/rate-limit";

test("Planning GET and POST share the public planning rate limit", async () => {
  process.env.PUBLIC_PLANNING_REQUESTS_PER_MINUTE = "3";
  delete process.env.CURSOR_APP_ID;
  delete process.env.VERCEL;
  const headers = {
    "user-agent": "planning-rate-limit-test",
    "accept-language": "en",
  };
  const get = () =>
    publicPlanningLimit(
      new Request("http://localhost/api/v1/wp2/assessments/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", {
        headers,
      }),
    );
  const post = () =>
    publicPlanningLimit(
      new Request(
        "http://localhost/api/v1/wp2/assessments/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee/runs",
        { method: "POST", headers },
      ),
    );

  await get();
  await post();
  await get();
  await assert.rejects(post(), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 429);
    assert.equal(error.code, "RATE_LIMIT");
    return true;
  });
});

test("Planning rate limit ignores OPTIONS and non-assessment paths", async () => {
  process.env.PUBLIC_PLANNING_REQUESTS_PER_MINUTE = "1";
  delete process.env.CURSOR_APP_ID;
  delete process.env.VERCEL;
  await publicPlanningLimit(
    new Request("http://localhost/api/v1/wp2/assessments/x", {
      method: "OPTIONS",
      headers: { "user-agent": "planning-options" },
    }),
  );
  await publicPlanningLimit(
    new Request("http://localhost/api/v1/wp2/engines", {
      headers: { "user-agent": "planning-options" },
    }),
  );
});
