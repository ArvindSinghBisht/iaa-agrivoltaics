/**
 * Field Atlas motion stays off the map's critical path.
 * Camera movement is handled by Leaflet; this file only keeps dialog hooks quiet.
 */
const reduced =
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

export function bindTap() {}

export function riseIn(selector) {
  const nodes = [...document.querySelectorAll(selector)];
  nodes.forEach((node) => {
    node.style.opacity = "1";
    node.style.transform = "none";
  });
}

export function popDialog() {}

export function pulsePin() {}

export function swapPanel() {}

export function transitionViewChange() {
  document.getElementById("panel")?.classList.remove("atlas-view-swap");
}

export function transitionStateSwitch() {
  document.body.classList.remove("atlas-area-switching");
}

export async function initMotionKit() {
  if (reduced) document.body.classList.add("atlas-reduced-motion");
  document.addEventListener("atlas:state-switching", () => transitionStateSwitch());
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => initMotionKit());
} else {
  initMotionKit();
}
