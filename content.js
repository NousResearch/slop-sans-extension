// Handles what the stylesheet alone can't: on/off, icon fonts, and shadow DOM.
const ICON_FONT = /icon|symbol|awesome|glyph|fontello|codicon|octicon/i;
const PRIVATE_USE = /[\uE000-\uF8FF]/;

const SHEET = new CSSStyleSheet();
SHEET.disabled = true;
SHEET.replaceSync(`
*:not([data-slop-skip], [data-slop-skip] *, .katex *, .MathJax *, mjx-container *, .monaco-editor *, .ace_editor *, .xterm *, [class*="material-icons"], [class*="material-icons"] *, [class*="material-symbols"], [class*="material-symbols"] *, [class*="google-symbols"], [class*="google-symbols"] *, .fa, .fas, .far, .fab):not(#_):not(#_):not(#_) {
  font-family: "Slop Sans", system-ui, sans-serif !important;
  font-feature-settings: "calt" 1 !important;
  font-variant-ligatures: normal !important;
  letter-spacing: normal !important;
  text-rendering: auto !important;
}`);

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
  const off = !enabled || pausedSites.includes(site);
  document.documentElement?.toggleAttribute("data-slop-off", off);
  if (SHEET.disabled === off) return;
  SHEET.disabled = off;
  if (off) {
    observer.disconnect();
    seenRoots = new WeakSet();
  } else {
    observer.observe(document, { childList: true, subtree: true });
    queue(document);
  }
}

// ---- icon fonts ----

// Icons are single words ("home") or empty elements drawn with ::before.
function mayBeIcon(el) {
  if (el.childElementCount || el.hasAttribute("data-slop-skip")) return false;
  // Editor-owned widgets can opt out of editing but still trigger a redraw.
  if (el.isContentEditable || el.closest('[contenteditable]:not([contenteditable="false" i])')) return false;
  const text = el.textContent.trim();
  return text.length <= 40 && !/\s/.test(text);
}

// A page observer can replace each probed node with a fresh one. Stop the
// microtask chain until a timer gets to run, even if node identities change.
const MAX_PROBE_BATCHES = 8;
let probeBatches = 0;

// Our rule hides an element's own font, so lift the rule, look, then put it back.
// All of this happens before the browser paints.
function markIcons(elements) {
  if (probeBatches >= MAX_PROBE_BATCHES) return;
  const candidates = elements.filter(mayBeIcon);
  if (!candidates.length) return;

  if (probeBatches === 0) setTimeout(() => { probeBatches = 0; }, 0);
  probeBatches++;

  for (const el of candidates) el.setAttribute("data-slop-skip", "");
  const isIcon = candidates.map((el) => {
    if (PRIVATE_USE.test(el.textContent)) return true;
    if (ICON_FONT.test(getComputedStyle(el).fontFamily.split(",")[0])) return true;
    return ["::before", "::after"].some((p) => PRIVATE_USE.test(getComputedStyle(el, p).content));
  });
  candidates.forEach((el, i) => { if (!isIcon[i]) el.removeAttribute("data-slop-skip"); });
}

// ---- shadow DOM and page changes ----

let seenRoots = new WeakSet();
const pending = new Set();
let scheduled = false;

const observer = new MutationObserver((records) => {
  for (const { target, addedNodes } of records) {
    if (seenRoots.has(target)) queue(target); // the page may have replaced our stylesheet
    for (const node of addedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) queue(node);
      else if (node.nodeType === Node.TEXT_NODE && node.parentElement) queue(node.parentElement);
    }
  }
});

function queue(node) {
  pending.add(node);
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    const nodes = [...pending];
    pending.clear();
    if (SHEET.disabled) return;
    const elements = new Set();
    for (const n of nodes) if (n.isConnected) collect(n, elements);
    markIcons([...elements]);
  });
}

function collect(node, out) {
  if (node instanceof ShadowRoot) styleRoot(node);
  else if (node.nodeType === Node.ELEMENT_NODE) visit(node, out);
  for (const el of node.querySelectorAll("*")) visit(el, out);
}

function visit(el, out) {
  if (out.has(el)) return;
  out.add(el);
  if (!(el instanceof HTMLElement)) return;
  const root = chrome.dom.openOrClosedShadowRoot(el);
  if (root && !seenRoots.has(root)) {
    seenRoots.add(root);
    observer.observe(root, { childList: true, subtree: true });
    collect(root, out);
  }
}

function styleRoot(root) {
  if (!root.adoptedStyleSheets.includes(SHEET)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, SHEET];
}

applySettings();
chrome.storage.onChanged.addListener(applySettings);

// shadow-main.js announces roots attached after their host was already on the page.
document.addEventListener("slop-sans-shadow", (e) => {
  const host = e.composedPath()[0];
  requestAnimationFrame(() => queue(host));
}, true);

// Icon fonts are often declared in stylesheets that arrive after the elements do.
addEventListener("load", () => queue(document.documentElement));
