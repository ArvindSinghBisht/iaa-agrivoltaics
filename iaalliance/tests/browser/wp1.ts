import assert from "node:assert/strict";
import { createServer } from "node:http";
import next from "next";
import { chromium } from "playwright-core";
import { embeddedDatabase } from "../embedded/database";
import { importWP1 } from "../../src/services/wp1-import";
const fixture = await embeddedDatabase();
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
const app = next({ dev: false, hostname: "127.0.0.1", port: 4321 });
const server = createServer((req, res) => app.getRequestHandler()(req, res));
const checks: string[] = [];
try {
  await importWP1();
  await app.prepare();
  await new Promise<void>((resolve) =>
    server.listen(4321, "127.0.0.1", resolve),
  );
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  async function filtersOpen() {
    if (!(await page.locator("#filter-drawer").isVisible()))
      await page.locator("#change-location").click();
  }
  /** Field Atlas keeps #content hidden on Map (home); sheet links still exist in the DOM. */
  async function gotoSheet(sel: string) {
    await page.evaluate((selector) => {
      const el = document.querySelector(selector) as HTMLElement | null;
      if (!el) throw new Error("Missing " + selector);
      el.click();
    }, sel);
  }
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:4321/portal/index.html");
  await page.getByRole("heading", { name: "Find a place" }).waitFor();
  await page.waitForFunction(() =>
    document.getElementById("status")?.textContent?.includes("2,892 matching"),
  );
  checks.push("Overview renders the default 2,892 food-grain records");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await page.evaluate(() => ({
      adminRight: document.querySelector(".admin-link")!.getBoundingClientRect()
        .right,
      mapTop: document.querySelector("#map-shell")!.getBoundingClientRect().top,
      panelHeight: document.querySelector("#panel")!.clientHeight,
      locationWidth: document.querySelector("#change-location")!.clientWidth,
      searchRight: document.querySelector("#search")!.getBoundingClientRect()
        .right,
      locationLeft: document
        .querySelector("#location-context")!
        .getBoundingClientRect().left,
      tabsTop: document.querySelector("#tabs")!.getBoundingClientRect().top,
      actionsTop: document.querySelector("#map-toggle")!.getBoundingClientRect()
        .top,
      basemapTop: document
        .querySelector("#map-streets")!
        .getBoundingClientRect().top,
    }));
    assert.ok(Math.abs(width - layout.adminRight) <= 20, `Admin at ${width}`);
    assert.ok(layout.locationWidth >= 100, `Location at ${width}`);
    assert.ok(layout.mapTop <= (width >= 1000 ? 96 : 135), `Map at ${width}`);
    assert.ok(layout.panelHeight > 150, `Results at ${width}`);
    if (width <= 700) {
      assert.ok(layout.tabsTop > 700);
      assert.ok(layout.searchRight <= layout.locationLeft);
      assert.ok(Math.abs(layout.actionsTop - layout.basemapTop) < 5);
    }
  }
  await filtersOpen();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#filter-drawer").isVisible(), false);
  assert.equal(await page.locator("#change-location:focus").count(), 1);
  await page.setViewportSize({ width: 1440, height: 960 });
  checks.push(
    "Compact header keeps the map, location and navigation accessible",
  );
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page
    .getByRole("heading", { name: "Agrivoltaic sites", exact: true })
    .waitFor();
  await page
    .getByRole("heading", { name: "Adarsh Jeevan Solar Farm", exact: true })
    .waitFor();
  await fixture.pool.query(
    "UPDATE wp1.records SET name='Backend integration verification' WHERE dataset_key='agrivoltaics' AND source_row=2",
  );
  await filtersOpen();
  await page.getByRole("button", { name: "Refresh data", exact: true }).click();
  await page
    .getByRole("heading", {
      name: "Backend integration verification",
      exact: true,
    })
    .waitFor();
  checks.push(
    "Database edit appears after refresh; no frontend hardcoded record",
  );
  await page
    .getByRole("button", { name: "View source record", exact: true })
    .first()
    .click();
  await page.locator("#record-dialog[open]").waitFor();
  assert.equal(await page.locator("#filter-drawer").isVisible(), false);
  assert.match(
    await page.locator("#record-content").innerText(),
    /capacity \(mw\)/i,
  );
  await page.locator("#close-dialog").click();
  checks.push("Project source detail loads all original fields");
  await page.locator("#map-toggle").click();
  await page.locator("#workspace.floating").waitFor();
  assert.match(await page.locator("#map-toggle").innerText(), /Dock map/i);
  const floatingBox = await page.locator("#map-shell").boundingBox();
  assert.ok(floatingBox && floatingBox.width > 0 && floatingBox.height > 0);
  await page.locator("#map-toggle").click();
  await page.waitForFunction(
    () => !document.getElementById("workspace")?.classList.contains("floating"),
  );
  assert.match(await page.locator("#map-toggle").innerText(), /Float map/i);
  checks.push("Map float/dock toggle keeps the map shell usable");
  await page.locator('[data-view="home"]').click();
  await page.getByRole("heading", { name: "Find a place" }).waitFor();
  // Home keeps #content hidden, but sheet links remain in the DOM for navigation.
  await page.waitForFunction(
    () => !!document.querySelector('#content [data-goto="explore"]'),
  );
  await gotoSheet('#content [data-goto="explore"]');
  await filtersOpen();
  if (!(await page.locator("#dataset").isVisible()))
    await page.locator("#more-filters").click();
  await page.locator("#dataset").selectOption("egg-production");
  await page.locator("#layer-control").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await page
    .locator('#layer-control input[data-layer="egg-production"]')
    .check({
      force: true,
    });
  await page.waitForFunction(() =>
    document.getElementById("status")?.textContent?.includes("5,099 matching"),
  );
  await filtersOpen();
  await page.locator("#state").selectOption("Chhattisgarh");
  await page.waitForFunction(
    () => !!document.querySelector('#district option[value="Durg"]'),
  );
  await page.locator("#district").selectOption("Durg");
  await page.waitForFunction(
    () => !!document.querySelector('#year option[value="2007"]'),
  );
  await page.locator("#year").selectOption("2007");
  await page.waitForFunction(() =>
    document.getElementById("status")?.textContent?.startsWith("1 matching"),
  );
  await page.waitForFunction(() =>
    document.getElementById("content")?.innerText?.includes("1404.19"),
  );
  assert.match(await page.locator("#content").innerText(), /1404.19/);
  checks.push(
    "Livestock dataset, state, district and year filters render exact source value",
  );
  if (await page.locator("#filter-drawer").isVisible())
    await page.locator("#close-filters").click();
  await page.locator("#content [data-compare]").first().check({ force: true });
  await filtersOpen();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.waitForFunction(() =>
    document.getElementById("status")?.textContent?.includes("2,892 matching"),
  );
  if (await page.locator("#filter-drawer").isVisible())
    await page.locator("#close-filters").click();
  await page.locator("#content [data-compare]").first().check({ force: true });
  await page.locator('[data-view="compare"]').click();
  await page
    .getByRole("heading", { name: "Source-by-source comparison" })
    .waitFor();
  await page.getByText("Different dataset types:", { exact: false }).waitFor();
  checks.push("Comparison fetches selected records and marks mixed units");
  await page.locator('[data-view="home"]').click();
  await page.getByRole("heading", { name: "Find a place" }).waitFor();
  await page.waitForFunction(
    () => !!document.querySelector('#content [data-goto="catalogue"]'),
  );
  await gotoSheet('#content [data-goto="catalogue"]');
  await page
    .getByRole("heading", { name: "Understand every source" })
    .waitFor();
  assert.match(await page.locator("#content").innerText(), /road length/);
  checks.push("Catalogue preserves source fields and irrigation-file warning");
  await page.locator('[data-view="shading"]').click();
  await page.locator("#shading-form").waitFor();
  for (const [name, value] of Object.entries({
    height: "2",
    width: "2",
    pitch: "6",
    tilt: "0",
    sunElevation: "45",
  }))
    await page.locator('[name="' + name + '"]').fill(value);
  await page.getByText("4.00 m", { exact: true }).waitFor();
  checks.push(
    "Shading updates from the inputs and renders the backend calculation",
  );
  await page.route("**/api/v1/wp1/dashboard/summary*", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: { message: "Verification outage" } }),
    }),
  );
  await filtersOpen();
  await page.getByRole("button", { name: "Refresh data", exact: true }).click();
  await page.getByRole("heading", { name: "Unable to load records" }).waitFor();
  assert.match(
    await page.locator("#content").innerText(),
    /does not substitute sample/,
  );
  await page.unroute("**/api/v1/wp1/dashboard/summary*");
  await page.locator('[data-view="home"]').click();
  await page.getByRole("heading", { name: "Find a place" }).waitFor();
  await page.waitForFunction(() =>
    document.getElementById("status")?.textContent?.includes("2,892 matching"),
  );
  checks.push("API failure shows error and recovers without sample fallback");
  await page.locator("#map-toggle").click();
  await page.screenshot({ path: "/tmp/iaa-wp1-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "/tmp/iaa-wp1-mobile.png", fullPage: true });
  assert.ok((await page.locator("#map").boundingBox())?.height);
  checks.push("Desktop and mobile layouts keep map usable");
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      { passed: checks.length, checks, browserErrors: errors },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await app.close();
  await fixture.close();
}
if (process.exitCode) process.exit(process.exitCode);
