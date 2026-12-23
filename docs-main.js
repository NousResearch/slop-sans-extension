// Google Docs and Sheets paint text onto a canvas, where CSS has no effect. This swaps the
// font inside the canvas calls themselves. Docs measures words through the same calls, so it
// wraps lines and places the caret for Slop Sans. Only this browser's view changes; the
// document's real font is untouched.
(() => {
  const proto = CanvasRenderingContext2D.prototype;
  const SLOP = '"Slop Sans", ';
  const ICON_FONT = /icon|symbol|wingdings|webdings|emoji/i;
  const LTR = "\u202d", POP = "\u202c"; // Docs wraps left-to-right text in these

  let fontReady = false;
  Promise.all(["", "bold ", "italic ", "italic bold "].map((style) => document.fonts.load(`${style}16px "Slop Sans"`)))
    .then((faces) => { fontReady = faces.every((f) => f.length > 0); });

  // "layout": Docs measures in Slop Sans. "fit": the font arrived after Docs had begun
  // measuring, so squeeze Slop Sans into the space Docs gave the original font.
  let mode = null;
  const isOff = () => document.documentElement.hasAttribute("data-slop-off");
  function currentMode() {
    if (mode === null) mode = isOff() ? "off" : fontReady ? "layout" : "fit";
    return mode;
  }

  const font = Object.getOwnPropertyDescriptor(proto, "font");
  const { fillText, measureText, save, restore, translate, scale } = proto;
  const wordSpacing = Object.getOwnPropertyDescriptor(proto, "wordSpacing");
  const withSlop = (f) => (ICON_FONT.test(f) || f.includes(SLOP) ? f : f.replace(/(\d(?:px|pt|em|rem)(?:\/\S+)?\s+)/, `$1${SLOP}`));
  // Chrome shapes canvas text one word at a time unless kerning is on, and the font then never
  // sees a whole phrase.
  const fontKerning = Object.getOwnPropertyDescriptor(proto, "fontKerning");
  function setSlop(ctx, f) {
    const slop = withSlop(f);
    font.set.call(ctx, slop);
    if (slop.includes(SLOP)) fontKerning.set.call(ctx, "normal");
  }
  const widthOf = (ctx, text) => measureText.call(ctx, text).width;

  // Docs splits a line into pieces (single words when justified), but the font only spots a
  // phrase drawn in one go. Hold back-to-back pieces of a line and draw them together.
  const lines = new Map(); // ctx -> { text, x, y, end, gaps }

  function flush(ctx) {
    const line = lines.get(ctx);
    if (!line) return;
    lines.delete(ctx);
    const text = LTR + line.text + POP;
    if (mode === "layout" && !line.gaps) return void fillText.call(ctx, text, line.x, line.y);

    const width = line.end - line.x;
    save.call(ctx);
    if (mode === "fit") setSlop(ctx, font.get.call(ctx));
    const natural = widthOf(ctx, text);
    translate.call(ctx, line.x, line.y);
    if (mode === "layout") wordSpacing.set.call(ctx, `${(width - natural) / line.gaps}px`);
    else if (natural > 0) scale.call(ctx, width / natural, 1);
    fillText.call(ctx, text, 0, 0);
    restore.call(ctx);
  }

  function hold(ctx, raw, x, y) {
    const text = raw.slice(1, -1);
    const size = parseFloat(font.get.call(ctx).match(/([\d.]+)px/)?.[1] ?? 16);
    const end = x + widthOf(ctx, raw);
    const line = lines.get(ctx);
    if (line && line.y === y) {
      const gap = x - line.end;
      if (gap > size * 0.1 && gap < size * 1.5) {
        line.text += " " + text;
        line.gaps = line.text.split(" ").length - 1;
        line.end = end;
        return;
      }
    }
    flush(ctx);
    lines.set(ctx, { text, x, y, end, gaps: 0 });
    queueMicrotask(() => flush(ctx));
  }

  const isDocsPage = (ctx) => ctx.canvas.classList?.contains("kix-canvas-tile-content");

  // Anything other than more text on the same canvas draws the held line first.
  for (const name of Object.getOwnPropertyNames(proto)) {
    if (["constructor", "canvas", "font", "fillText", "measureText"].includes(name)) continue;
    const d = Object.getOwnPropertyDescriptor(proto, name);
    if (typeof d.value === "function") {
      proto[name] = function (...args) { if (lines.size) flush(this); return d.value.apply(this, args); };
    } else if (d.set) {
      Object.defineProperty(proto, name, { ...d, set(v) { if (lines.size) flush(this); d.set.call(this, v); } });
    }
  }

  Object.defineProperty(proto, "font", {
    ...font,
    get() { return font.get.call(this).replace(SLOP, ""); },
    set(v) {
      if (lines.size) flush(this);
      if (currentMode() === "layout") setSlop(this, String(v));
      else font.set.call(this, v);
    },
  });

  proto.measureText = function (text) {
    currentMode();
    return measureText.call(this, text);
  };

  proto.fillText = function (text, x, y, ...rest) {
    const s = String(text);
    if (currentMode() !== "off" && !rest.length && isDocsPage(this) && this.textAlign !== "center"
        && s.startsWith(LTR) && s.endsWith(POP) && !ICON_FONT.test(font.get.call(this))) {
      return hold(this, s, x, y);
    }
    if (lines.size) flush(this);
    return fillText.call(this, text, x, y, ...rest);
  };
})();
