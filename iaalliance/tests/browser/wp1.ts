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
  await page.locator("#map-mode-sites").click();
  await page.waitForFunction(() =>
    document.getElementById("map-mode-sites")?.getAttribute("aria-pressed") === "true" &&
    /[1-9][\d,]* with coordinates/.test(
      document.getElementById("map-coordinates")?.textContent || "",
    ) &&
    document.querySelectorAll("#map .marker-cluster, #map .leaflet-marker-icon").length > 0,
  );
  assert.match(
    await page.locator("#map-coordinates").innerText(),
    /[1-9][\d,]* with coordinates/,
    "Sites shows mapped records when the crop layer has no coordinates",
  );
  const sitesClip = await page.evaluate(() => {
    const mapEl = document.getElementById("map");
    const rect = mapEl!.getBoundingClientRect();
    let minY = Infinity;
    for (const path of mapEl!.querySelectorAll("path")) {
      if (path.closest(".leaflet-iaaMask-pane")) continue;
      const box = path.getBoundingClientRect();
      if (box.width < 2 && box.height < 2) continue;
      minY = Math.min(minY, box.top);
    }
    return Math.round(rect.top - minY);
  });
  assert.ok(sitesClip <= 0, "Sites keeps the northern outline inside the map");
  await page.waitForFunction(() => {
    const mapEl = document.getElementById("map");
    if (!mapEl) return false;
    const rect = mapEl.getBoundingClientRect();
    let minY = Infinity;
    for (const path of mapEl.querySelectorAll("path")) {
      if (path.closest(".leaflet-iaaMask-pane")) continue;
      const box = path.getBoundingClientRect();
      if (box.width < 2 && box.height < 2) continue;
      minY = Math.min(minY, box.top);
    }
    return rect.top - minY <= 0;
  });
  await page.locator("#map-mode-coverage").click();
  await page.locator("#crop-legend").waitFor();
  await page.waitForFunction(() =>
    document.getElementById("map-mode-coverage")?.getAttribute("aria-pressed") === "true" &&
    document.getElementById("status")?.textContent?.includes("2,892 matching"),
  );
  checks.push("Sites draws mapped pins, and Coverage restores the crop view");
  const placeSearch = page.getByRole("searchbox", { name: "Search source records" });
  await placeSearch.fill("Pune");
  await page.waitForFunction(() =>
    /Results for/.test(document.getElementById("explore-dynamic")?.textContent || "") &&
    /[1-9][\d,]* with coordinates/.test(
      document.getElementById("map-coordinates")?.textContent || "",
    ),
  );
  assert.match(
    await page.locator("#map-coordinates").innerText(),
    /[1-9][\d,]* with coordinates/,
    "Place search counts the matching mapped records",
  );
  await page.waitForFunction(
    () => document.querySelectorAll("#map .leaflet-marker-icon").length > 0,
  );
  await placeSearch.fill("");
  await page.waitForFunction(() =>
    document.getElementById("status")?.textContent?.includes("2,892 matching"),
  );
  await page.waitForFunction(
    () =>
      document.getElementById("map-mode-coverage")?.getAttribute("aria-pressed") ===
      "true",
  );
  checks.push("Place search shows matching records on the map and in the counts");
  await placeSearch.fill("zzzz-no-place");
  await page.waitForFunction(() =>
    /No matching records/.test(document.getElementById("explore-dynamic")?.textContent || ""),
  );
  await page.waitForFunction(
    () => document.querySelectorAll("#map .leaflet-marker-icon, #map .approx-place-pin").length === 0,
  );
  assert.equal(
    await page.locator("#map-mode-coverage").getAttribute("aria-pressed"),
    "true",
  );
  await placeSearch.fill("");
  await page.waitForFunction(() =>
    document.getElementById("status")?.textContent?.includes("2,892 matching"),
  );
  checks.push("A place search with no matches clears map pins and keeps Coverage");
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
      assert.ok(
        layout.panelHeight >= 220,
        `Phone Explore list stays readable at ${width}, got ${layout.panelHeight}`,
      );
    }
  }
  for (const size of [
    { width: 360, height: 640 },
    { width: 390, height: 667 },
    { width: 667, height: 375 },
    { width: 740, height: 360 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    await page.waitForFunction(
      () => (document.getElementById("map")?.getBoundingClientRect().height || 0) > 80,
    );
    const short = await page.evaluate(() => {
      const panel = document.getElementById("panel")!.getBoundingClientRect();
      const tabs = document.getElementById("tabs")!.getBoundingClientRect();
      const map = document.getElementById("map")!.getBoundingClientRect();
      const state = [
        ...document.querySelectorAll("#explore-dynamic button"),
      ].find((button) => /Andhra Pradesh/.test(button.textContent || ""));
      const row = state?.getBoundingClientRect();
      const tabsAreBottom = tabs.top > innerHeight / 2;
      const limit = Math.min(
        panel.bottom,
        innerHeight,
        tabsAreBottom ? tabs.top : innerHeight,
      );
      return {
        mapH: Math.round(map.height),
        overflowX: document.documentElement.scrollWidth - innerWidth,
        stateVisible: !!row && row.top >= panel.top - 1 && row.bottom <= limit + 1,
        panelBottom: Math.round(panel.bottom),
        tabsTop: Math.round(tabs.top),
        sideBySide: map.left >= panel.right - 2,
      };
    });
    assert.equal(short.overflowX, 0, `Short screen overflow at ${size.width}x${size.height}`);
    assert.ok(short.mapH >= 100, `Short screen map at ${size.width}x${size.height}, got ${short.mapH}`);
    assert.equal(
      await page.locator("#layer-control").evaluate((el) => (el as HTMLDetailsElement).open),
      true,
      `Farm map layers start open at ${size.width}x${size.height}`,
    );
    let stateVisible = short.stateVisible;
    if (!stateVisible && size.width <= 700) {
      await page.evaluate(() => {
        const state = [
          ...document.querySelectorAll("#explore-dynamic button"),
        ].find((button) => /Andhra Pradesh/.test(button.textContent || ""));
        state?.scrollIntoView({ block: "nearest" });
        const tabs = document.getElementById("tabs");
        const workspace = document.getElementById("workspace");
        const row = state?.getBoundingClientRect();
        const limit = tabs?.getBoundingClientRect().top ?? innerHeight;
        if (workspace && row && row.bottom > limit)
          workspace.scrollTop += row.bottom - limit + 8;
      });
      stateVisible = await page.evaluate(() => {
        const tabs = document.getElementById("tabs")!.getBoundingClientRect();
        const state = [
          ...document.querySelectorAll("#explore-dynamic button"),
        ].find((button) => /Andhra Pradesh/.test(button.textContent || ""));
        const row = state?.getBoundingClientRect();
        const limit = tabs.top > innerHeight / 2 ? tabs.top : innerHeight;
        return !!row && row.top >= 0 && row.bottom <= limit + 1;
      });
      await page.evaluate(() => {
        document.getElementById("workspace")!.scrollTop = 0;
        document.getElementById("panel")!.scrollTop = 0;
      });
    }
    assert.ok(
      stateVisible,
      `First state stays visible at ${size.width}x${size.height}`,
    );
    if (size.width <= 700) {
      assert.ok(
        (await page.locator("#map").evaluate((el) => el.getBoundingClientRect().bottom)) <=
          short.tabsTop + 1,
        `Short phone map clears the tab bar at ${size.width}x${size.height}`,
      );
    }
    if (size.height <= 520) {
      assert.ok(
        short.sideBySide,
        `Landscape phone keeps the list beside the map at ${size.width}x${size.height}`,
      );
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await filtersOpen();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#filter-drawer").isVisible(), false);
  assert.equal(await page.locator("#change-location:focus").count(), 1);
  await page.setViewportSize({ width: 1440, height: 960 });
  checks.push(
    "Compact header keeps the map, location and navigation accessible",
  );
  const legend = page.locator("#crop-legend");
  const settled = page.locator("#crop-legend:not([aria-busy])");
  const wheat = legend.locator('[data-crop-toggle="Wheat"]');
  await wheat.hover();
  const gesture = () =>
    wheat.locator("svg").evaluate((svg) => getComputedStyle(svg).animationName);
  assert.equal(await gesture(), "atlas-sway");
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await gesture(), "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await wheat.click();
  await settled.waitFor();
  const caption = legend.locator(".crop-caption");
  assert.match(await caption.innerText(), /Wheat output · Lakh Tonnes/);
  assert.match(await caption.innerText(), /Sample data/);
  const ranges = legend.locator('[data-highlight^="bin-"]');
  const counts = (await ranges.locator("b").allInnerTexts()).map(Number);
  assert.ok(counts.length > 0 && counts.length <= 5 && counts.every(Boolean));
  assert.equal(
    counts.reduce((a, b) => a + b, 0),
    Number(await page.locator("#map").getAttribute("data-coverage-states")),
  );
  const band = ranges.first();
  await band.press("Enter");
  assert.equal(await band.getAttribute("aria-pressed"), "true");
  assert.equal(
    await legend.locator("#crop-detail").innerText(),
    await band.getAttribute("title"),
  );
  await band.press("Escape");
  assert.equal(await band.getAttribute("aria-pressed"), "false");
  await legend.locator('[data-crop-toggle="Rice"]').click();
  await settled.waitFor();
  assert.match(await caption.innerText(), /Leading crop/);
  assert.equal(await legend.locator('[data-highlight="Rice"]').count(), 1);
  await legend.locator('[data-crop-toggle="Cotton"]').click();
  await settled.waitFor();
  await legend.locator('[data-metric="Cotton"]').click();
  assert.match(await caption.innerText(), /Cotton output · Lakh Bales/);
  assert.equal(await legend.locator('[data-highlight="Rice"]').count(), 0);
  await legend.locator("[data-crop-clear]").click();
  await settled.waitFor();
  checks.push(
    "Crop icons respect reduced motion; ranges, pinned highlights and units agree with the map",
  );
  await page.setViewportSize({ width: 320, height: 844 });
  await legend.locator("[data-crop-open]").click();
  const search = page.locator("#crop-search");
  await search.fill("missing crop");
  assert.ok(await page.locator("#crop-no-match").isVisible());
  await search.fill("sun");
  assert.equal(await page.locator(".crop-chip:visible").count(), 1);
  await page.locator('[data-explore="crop:Sunflower"]').click();
  await settled.waitFor();
  assert.match(await caption.innerText(), /Sunflower output/);
  assert.ok(
    await legend
      .locator(".crop-scale")
      .evaluate((scale) => scale.scrollWidth <= scale.clientWidth),
    "Every output band should fit without scrolling on a narrow phone",
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  await page.locator("#map-mode-sites").click();
  await legend.waitFor({ state: "hidden" });
  await page.locator("#map-mode-coverage").click();
  await legend.waitFor();
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.waitForFunction(
    () => (document.getElementById("layer-control") as HTMLDetailsElement | null)?.open,
  );
  const egg = page.locator('#map-legend [data-layer="egg-production"]');
  const eggPanel = page.locator('[data-explore="layer:egg-production"]');
  await egg.check();
  await page
    .locator('[data-explore="layer:egg-production"][aria-pressed="true"]')
    .waitFor({ state: "attached" });
  await legend.waitFor({ state: "hidden" });
  await egg.uncheck();
  await legend.waitFor();
  assert.equal(await eggPanel.getAttribute("aria-pressed"), "false");
  await page.locator("#layer-control summary").click();
  await page.waitForFunction(() =>
    document.getElementById("status")?.textContent?.includes("2,892 matching"),
  );
  checks.push(
    "Mobile crop search, Sites and Coverage, and the two layer selectors stay synchronized",
  );
  const results = page.locator("#explore-dynamic");
  await page.locator('[data-explore="task:infra"]').click();
  await results.locator('[data-explore="state:Maharashtra"]').click();
  await results.locator('[data-group="Sector"][aria-pressed="true"]').waitFor();
  const groups = results.locator(".record-groups summary");
  const records = results.locator("[data-record]");
  const find = results.getByRole("searchbox", {
    name: "Filter this collection",
  });
  assert.equal(await groups.count(), 6);
  assert.equal(await groups.locator(".record-symbol svg").count(), 6);
  assert.deepEqual(await groups.locator("b").allTextContents(), [
    "32",
    "32",
    "5",
    "4",
    "2",
    "2",
  ]);
  await results.locator("[data-expand]").click();
  assert.equal(await records.count(), 77);
  assert.equal(
    await records.evaluateAll(
      (buttons) =>
        new Set(buttons.map((button) => button.getAttribute("data-record")))
          .size,
    ),
    77,
  );
  await results.locator('[data-group="Status"]').click();
  assert.deepEqual(await groups.locator("b").allTextContents(), ["57", "20"]);
  await groups.first().press("Space");
  assert.equal(await records.first().isVisible(), false);
  await groups.first().press("Enter");
  await results.locator(".record-rest button").click();
  assert.equal(await results.locator("[data-record]:visible").count(), 57);
  await results.locator('[data-group="District"]').click();
  await find.fill("Elaf");
  assert.equal(await records.count(), 2);
  assert.deepEqual(await groups.locator("strong").allInnerTexts(), [
    "Navi Mumbai",
    "Raigad",
  ]);
  await find.fill("no matching company");
  await results.getByText(/No matches/).waitFor();
  await find.fill("Freshtrop");
  await records.first().press("Enter");
  await results.locator(".inspire-detail [data-open]").click();
  await page.locator("#record-dialog[open]").waitFor();
  assert.match(await page.locator("#record-content").innerText(), /Freshtrop/);
  await page.locator("#close-dialog").click();
  await find.fill("");
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await results.locator('[data-group="Sector"]').click();
    await results.locator(".record-heading").evaluate((heading) => {
      heading.scrollIntoView({ block: "start" });
    });
    assert.ok(await results.evaluate((el) => el.scrollWidth <= el.clientWidth));
    const firstGroup = await results.locator(".record-groups summary").first().boundingBox();
    const nav = await page.locator("#tabs").boundingBox();
    assert.ok(
      firstGroup && nav && firstGroup.y + firstGroup.height <= nav.y,
      `First sector group stays above the phone nav at ${width}`,
    );
    await results.locator('[data-group="District"]').click();
  }
  checks.push(
    "All 77 Maharashtra cold-chain records remain distinct, searchable and accessible by sector, status or district",
  );
  await page.setViewportSize({ width: 1440, height: 960 });
  await results.locator(".inspire-back").click();
  await results.locator('[data-explore="state:Maharashtra"]').click();
  await page.waitForFunction(
    () => document.getElementById("context-label")?.textContent === "Maharashtra",
  );
  const gujarat = page.locator('#map path[data-state="Gujarat"]').first();
  await gujarat.waitFor();
  const scaleWidth = () =>
    page.locator(".leaflet-control-scale-line").evaluate((line) =>
      Math.round(line.getBoundingClientRect().width),
    );
  const scaleBefore = await scaleWidth();
  const hit = await gujarat.evaluate((path) => {
    const mapBox = document.getElementById("map")!.getBoundingClientRect();
    const box = path.getBoundingClientRect();
    for (let y = Math.max(box.top, mapBox.top + 8); y < Math.min(box.bottom, mapBox.bottom - 8); y += 6) {
      for (let x = Math.max(box.left, mapBox.left + 8); x < Math.min(box.right, mapBox.right - 8); x += 6) {
        const top = document.elementFromPoint(x, y);
        if (top === path) return { x, y };
      }
    }
    return null;
  });
  assert.ok(hit, "Gujarat stays visible and clickable while Maharashtra is open");
  await page.mouse.click(hit.x, hit.y);
  await page.waitForFunction(
    () => document.getElementById("context-label")?.textContent === "Gujarat",
  );
  await results.locator("h3", { hasText: "Gujarat" }).waitFor();
  await page.waitForFunction(
    () => !document.querySelector("#map .leaflet-zoom-anim"),
  );
  assert.notEqual(
    await scaleWidth(),
    scaleBefore,
    "The map camera moves to the newly opened state",
  );
  await page.locator("#map-fit").click();
  await page.waitForTimeout(400);
  checks.push(
    "Clicking Gujarat from the Maharashtra map opens Gujarat and moves the camera",
  );
  const coveragePath = page.locator("#map path.leaflet-interactive").first();
  await coveragePath.waitFor();
  const fillMotion = await coveragePath.evaluate(
    (path) => getComputedStyle(path).transitionDuration,
  );
  assert.equal(fillMotion, "0s");
  await page.locator("#map-basemap").click();
  await page.waitForFunction(() =>
    document.getElementById("map")?.classList.contains("satellite"),
  );
  await page.waitForTimeout(80);
  const satelliteOpacity = await page.evaluate(() => {
    const layer = [...document.querySelectorAll("#map .leaflet-tile-pane .leaflet-layer")].at(-1);
    return layer ? Number(getComputedStyle(layer).opacity) : 0;
  });
  assert.ok(
    satelliteOpacity > 0,
    "Satellite imagery is visible as soon as the basemap switches",
  );
  await page.waitForTimeout(360);
  await page.locator(".leaflet-control-zoom-out").click();
  const maskGaps: number[] = [];
  for (let i = 0; i < 10; i++) {
    maskGaps.push(
      await page.evaluate(() => {
        const mapEl = document.getElementById("map")!;
        const mask = mapEl.querySelector(".leaflet-iaaMask-pane svg, .leaflet-iaaMask-pane canvas");
        if (!mask) return 999;
        const mapBox = mapEl.getBoundingClientRect();
        const box = mask.getBoundingClientRect();
        return Math.max(
          box.left - mapBox.left,
          box.top - mapBox.top,
          mapBox.right - box.right,
          mapBox.bottom - box.bottom,
        );
      }),
    );
    await page.waitForTimeout(40);
  }
  assert.ok(
    maskGaps.every((gap) => gap <= 1),
    "The India mask keeps covering the map while the view zooms out",
  );
  await page.locator("#map-streets").click();
  await page.waitForFunction(
    () => !document.getElementById("map")?.classList.contains("satellite"),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reducedFill = await coveragePath.evaluate(
    (path) => getComputedStyle(path).transitionDuration,
  );
  assert.equal(reducedFill, "0s");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  checks.push(
    "Map fills stay still during exploration, and reduced motion keeps those fills still",
  );
  await results.locator(".inspire-back").click();
  await results.locator('[data-explore="state:Maharashtra"]').click();
  await page.waitForFunction(
    () => document.getElementById("context-label")?.textContent === "Maharashtra",
  );
  await page.locator('[data-explore="task:orgs"]').click();
  await results.locator("[data-next]").click();
  await results.locator(".record-page").waitFor({ state: "detached" });
  await results.locator("[data-expand]").click();
  assert.equal(await records.count(), 105);
  await results.locator(".inspire-back").click();
  await results.locator('[data-explore="state:Maharashtra"]').waitFor();
  await page.locator('[data-explore="task:crops"]').click();
  await page.waitForFunction(() =>
    document.getElementById("status")?.textContent?.includes("2,892 matching"),
  );
  checks.push("Loading the next page regroups all 105 farmer organisations");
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
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#map-toggle").click();
  await page.locator("#workspace.floating").waitFor();
  await page.waitForFunction(
    () => (document.getElementById("map")?.getBoundingClientRect().height || 0) > 80,
  );
  const phoneFloat = await page.evaluate(() => {
    const shell = document.getElementById("map-shell")!.getBoundingClientRect();
    const tabs = document.getElementById("tabs")!.getBoundingClientRect();
    const map = document.getElementById("map")!.getBoundingClientRect();
    return {
      shellW: Math.round(shell.width),
      shellH: Math.round(shell.height),
      shellRight: Math.round(shell.right),
      shellBottom: Math.round(shell.bottom),
      tabsTop: Math.round(tabs.top),
      cover: (shell.width * shell.height) / (innerWidth * innerHeight),
      mapH: Math.round(map.height),
      listBeside: Math.round(shell.left),
    };
  });
  assert.ok(
    phoneFloat.shellW <= 200 && phoneFloat.shellH <= 230 && phoneFloat.cover < 0.16,
    `Phone float stays a corner map, got ${phoneFloat.shellW}x${phoneFloat.shellH}`,
  );
  assert.ok(
    phoneFloat.shellRight >= 370 && phoneFloat.shellRight <= 390,
    `Phone float sits on the right, got ${phoneFloat.shellRight}`,
  );
  assert.ok(
    phoneFloat.shellBottom <= phoneFloat.tabsTop + 1,
    "Phone float map clears the tab bar",
  );
  assert.ok(phoneFloat.mapH >= 120, `Phone float map canvas ${phoneFloat.mapH}`);
  assert.ok(
    phoneFloat.listBeside > phoneFloat.shellW,
    "Phone float leaves the list open beside the map",
  );
  const coveredByFloat = await page.evaluate(() => {
    const shell = document.getElementById("map-shell")!.getBoundingClientRect();
    const nodes = [
      ...document.querySelectorAll("#panel button, #panel a, #panel h2, #panel h3"),
    ];
    const hit = nodes.find((el) => {
      const box = el.getBoundingClientRect();
      return (
        box.width > 24 &&
        box.height > 12 &&
        box.bottom > 96 &&
        box.top < innerHeight - 88 &&
        box.right > shell.left + 2 &&
        box.left < shell.right
      );
    });
    return hit ? (hit.textContent || "").trim().replace(/\s+/g, " ").slice(0, 48) : "";
  });
  assert.equal(
    coveredByFloat,
    "",
    `Phone float covers list content: ${coveredByFloat}`,
  );
  await page.locator("#map-toggle").click();
  await page.waitForFunction(
    () => !document.getElementById("workspace")?.classList.contains("floating"),
  );
  await page.setViewportSize({ width: 1440, height: 960 });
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
