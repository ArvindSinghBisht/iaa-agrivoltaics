/**
 * Motion (motion.dev) press/tap + Anime.js timelines for the Field Atlas.
 * Soft-fails if a library is unavailable so the atlas still works.
 */
const reduced =
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

let motionPress = null;
let motionAnimate = null;
let anime = window.anime || null;

async function loadMotion() {
  if (reduced) return;
  try {
    const mod = await import("https://cdn.jsdelivr.net/npm/motion@12.23.12/+esm");
    motionPress = mod.press || mod.default?.press || null;
    motionAnimate = mod.animate || mod.default?.animate || null;
  } catch {
    motionPress = null;
    motionAnimate = null;
  }
}

function fallbackTap(node) {
  node.addEventListener(
    "pointerdown",
    () => {
      node.style.transform = "scale(0.97)";
    },
    { passive: true },
  );
  const reset = () => {
    node.style.transform = "";
  };
  node.addEventListener("pointerup", reset, { passive: true });
  node.addEventListener("pointerleave", reset, { passive: true });
  node.addEventListener("pointercancel", reset, { passive: true });
}

function tapTarget(node) {
  if (!node || reduced) return;
  if (motionPress && motionAnimate) {
    try {
      motionPress(node, (element) => {
        motionAnimate(element, { scale: 0.97 }, { duration: 0.14 });
        return () => motionAnimate(element, { scale: 1 }, { duration: 0.16 });
      });
      return;
    } catch {
      /* fall through */
    }
  }
  fallbackTap(node);
}

export function bindTap(root = document) {
  if (reduced) return;
  const nodes = root.querySelectorAll(
    "button, .inspire-row, .iaa-check, .atlas-pin, .pin-card, #tabs button, .explore-tasks button",
  );
  nodes.forEach((node) => {
    if (node.dataset.tapBound) return;
    node.dataset.tapBound = "1";
    tapTarget(node);
  });
}

export function riseIn(selector, opts = {}) {
  const nodes = [...document.querySelectorAll(selector)];
  if (!nodes.length || reduced || !anime) {
    nodes.forEach((n) => {
      n.style.opacity = "1";
      n.style.transform = "none";
    });
    return;
  }
  nodes.forEach((n) => {
    n.style.opacity = "0";
    n.style.transform = "translateY(12px)";
  });
  anime({
    targets: nodes,
    opacity: [0, 1],
    translateY: [12, 0],
    delay: anime.stagger(opts.stagger ?? 45),
    duration: opts.duration ?? 420,
    easing: "easeOutCubic",
  });
}

export function popDialog(dialog) {
  if (!dialog || reduced || !anime) return;
  /* Animate the dialog itself — transforming .detail-sheet breaks Leaflet maps inside it. */
  anime({
    targets: dialog,
    opacity: [0, 1],
    translateY: [16, 0],
    duration: 320,
    easing: "easeOutCubic",
    complete() {
      dialog.style.removeProperty("opacity");
      dialog.style.removeProperty("transform");
      dialog.dispatchEvent(new CustomEvent("atlas:dialog-settled"));
    },
  });
}

export function pulsePin(node) {
  if (!node || reduced || !anime) return;
  anime({
    targets: node,
    scale: [1, 1.14, 1],
    duration: 420,
    easing: "easeOutElastic(1, .7)",
  });
}

export function swapPanel(selector = "#explore-dynamic, #content, #location-context") {
  const nodes = [...document.querySelectorAll(selector)].filter(
    (node) => node && !node.hidden && node.offsetParent !== null,
  );
  if (!nodes.length || reduced) return;
  if (anime) {
    anime.remove(nodes);
    anime({
      targets: nodes,
      opacity: [0.35, 1],
      translateY: [14, 0],
      duration: 420,
      easing: "easeOutCubic",
    });
    return;
  }
  if (motionAnimate) {
    nodes.forEach((node) => {
      motionAnimate(
        node,
        { opacity: [0.35, 1], y: [14, 0] },
        { duration: 0.4, easing: "easeOut" },
      );
    });
  }
}

export function transitionViewChange() {
  const shell = document.getElementById("panel");
  if (!shell || reduced) return;
  shell.classList.add("atlas-view-swap");
  if (anime) {
    anime.remove(shell);
    anime({
      targets: shell,
      opacity: [0.25, 1],
      translateY: [18, 0],
      duration: 460,
      easing: "easeOutCubic",
      complete: () => shell.classList.remove("atlas-view-swap"),
    });
  } else if (motionAnimate) {
    motionAnimate(
      shell,
      { opacity: [0.25, 1], y: [18, 0] },
      {
        duration: 0.45,
        easing: "easeOut",
        onComplete: () => shell.classList.remove("atlas-view-swap"),
      },
    );
  } else {
    setTimeout(() => shell.classList.remove("atlas-view-swap"), 450);
  }
  riseIn("#tabs button.active, #explore-dynamic .inspire-row, #content > *", {
    stagger: 30,
    duration: 380,
  });
}

export function transitionStateSwitch() {
  if (reduced) {
    document.body.classList.remove("atlas-area-switching");
    return;
  }
  swapPanel("#explore-dynamic, #content, #location-context, #context-label");
  const mapShell = document.getElementById("map-shell");
  if (mapShell && anime) {
    anime.remove(mapShell);
    anime({
      targets: mapShell,
      opacity: [0.82, 1],
      duration: 500,
      easing: "easeOutCubic",
    });
  }
  window.setTimeout(() => {
    document.body.classList.remove("atlas-area-switching");
  }, 700);
}

export async function initMotionKit() {
  anime = window.anime || anime;
  await loadMotion();
  bindTap(document);
  riseIn("#location-context, #map-shell, #panel, #tabs button", {
    stagger: 35,
  });
  const observer = new MutationObserver(() => bindTap(document));
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("atlas:list-updated", () =>
    riseIn(".inspire-row, .iaa-check", { stagger: 40 }),
  );
  document.addEventListener("atlas:dialog-open", (event) =>
    popDialog(event.detail || document.getElementById("record-dialog")),
  );
  document.addEventListener("atlas:pin-hot", (event) =>
    pulsePin(event.detail),
  );
  document.addEventListener("atlas:state-switching", () => transitionStateSwitch());
  document.addEventListener("atlas:area-changed", () =>
    swapPanel("#location-context, #context-label"),
  );
  document.addEventListener("atlas:view-changed", () => transitionViewChange());
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => initMotionKit());
} else {
  initMotionKit();
}
