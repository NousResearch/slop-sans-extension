const ICON_FONT = /icon|symbol|awesome|glyph|fontello|codicon|octicon/i;
const styles = new WeakMap();
let active = false;

function rules(icons) {
  return `
*:not(
  ${icons.size ? `:is(${[...icons].join(",")}),` : ""}
  .katex *, .MathJax *, mjx-container *, .monaco-editor *, .ace_editor *, .xterm *,
  [class*="material-icons"], [class*="material-icons"] *,
  [class*="material-symbols"], [class*="material-symbols"] *,
  [class*="google-symbols"], [class*="google-symbols"] *,
  .fa, .fas, .far, .fab, .fal, .fad, .fat, [class^="fa-"], [class*=" fa-"],
  .icon, [class^="icon-"], [class*=" icon-"], .glyphicon, .codicon, .octicon,
  [style*="font" i]:is([style*="icon" i], [style*="symbol" i], [style*="awesome" i], [style*="glyph" i], [style*="fontello" i])
):not(#_):not(#_):not(#_) {
  font-family: "Slop Sans", system-ui, sans-serif !important;
  font-feature-settings: "calt" 1 !important;
  font-variant-ligatures: normal !important;
  letter-spacing: normal !important;
  text-rendering: auto !important;
}`;
}

// ---- on/off ----

// Frames follow the site in the address bar, not their own host.
const site = location.ancestorOrigins?.length
  ? hostOf(location.ancestorOrigins[location.ancestorOrigins.length - 1])
  : location.hostname;

function hostOf(origin) {
  try { return new URL(origin).hostname; } catch { return ""; }
}

async function applySettings() {
  const { enabled = true, pausedSites = [] } = await chrome.storage.local.get(["enabled", "pausedSites"]);
  const next = enabled && !pausedSites.includes(site);
  if (location.hostname === "docs.google.com") {
    document.documentElement?.toggleAttribute("data-slop-off", !next);
  }
  if (active === next) return;
  active = next;
  observer.disconnect();
  seenRoots = new WeakSet();
  visitRoot(document);
}

// Discover shadow roots without changing page nodes. Editors can replace
// any element whose attributes change, including a temporary icon marker.
let seenRoots = new WeakSet();
const options = { childList: true, subtree: true };
const observer = new MutationObserver((records) => {
  const refresh = new Set();
  const added = new Set();
  for (const { target, addedNodes, removedNodes } of records) {
    const root = target.getRootNode();
    if (!root.isConnected || !styles.has(root)) continue;
    if (target instanceof HTMLStyleElement || !root.adoptedStyleSheets.includes(styles.get(root).sheet)) {
      refresh.add(root);
    }
    for (const node of addedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE && node.isConnected) added.add(node);
    }
    for (const node of removedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE && hasStyles(node)) refresh.add(root);
    }
  }
  for (const node of added) {
    if (added.has(node.parentNode)) continue;
    scan(node);
    if (hasStyles(node)) refresh.add(node.getRootNode());
  }
  for (const root of refresh) styleRoot(root);
});

function hasStyles(node) {
  return node.matches("style, link[rel~=stylesheet]") || node.querySelector("style, link[rel~=stylesheet]");
}

function scan(node) {
  if (node instanceof HTMLElement) visit(node);
  for (const el of node.querySelectorAll("*")) {
    if (el instanceof HTMLElement) visit(el);
  }
}

function visit(el) {
  // Firefox has no chrome.dom; it puts the same thing on the element.
  const root = chrome.dom ? chrome.dom.openOrClosedShadowRoot(el) : el.openOrClosedShadowRoot;
  if (root) visitRoot(root);
}

function visitRoot(root) {
  if (seenRoots.has(root)) return;
  if (!active) {
    const style = styles.get(root);
    if (style) style.sheet.disabled = true;
    scan(root);
    return;
  }
  seenRoots.add(root);
  observer.observe(root, options);
  root.addEventListener("load", onLoad, true);
  styleRoot(root);
  scan(root);
}

// Read selectors, never probe elements. Cross-origin sheets may be opaque,
// so the common icon classes above also work without CSSOM access.
function iconSelectors(rules, selectors) {
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule && rule.style.fontFamily && ICON_FONT.test(rule.style.fontFamily.split(",")[0])) {
      selectors.add(rule.selectorText);
    }
    if (rule instanceof CSSGroupingRule) iconSelectors(rule.cssRules, selectors);
  }
}

function styleRoot(root) {
  let style = styles.get(root);
  if (!style) {
    style = { sheet: new CSSStyleSheet(), css: "" };
    styles.set(root, style);
  }
  const { sheet } = style;
  const selectors = new Set();
  for (const source of [...root.styleSheets, ...root.adoptedStyleSheets]) {
    if (source === sheet || source.disabled) continue;
    try {
      iconSelectors(source.cssRules, selectors);
    } catch (err) {
      if (err.name !== "SecurityError") throw err;
    }
  }
  const css = rules(selectors);
  if (style.css !== css) {
    sheet.replaceSync(css);
    style.css = css;
  }
  sheet.disabled = false;
  if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets.push(sheet);
}

function onLoad(event) {
  if (active && event.target instanceof HTMLLinkElement && event.target.sheet) {
    const root = event.target.getRootNode();
    if (root.isConnected && seenRoots.has(root)) styleRoot(root);
  }
}

applySettings();
chrome.storage.onChanged.addListener(applySettings);

// shadow-main.js announces roots attached after their host was already on the page.
document.addEventListener("slop-sans-shadow", (e) => {
  const host = e.composedPath()[0];
  requestAnimationFrame(() => {
    if (active && host instanceof HTMLElement && host.isConnected) visit(host);
  });
}, true);
