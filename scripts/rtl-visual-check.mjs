// Added by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
// A real-browser check of the right-to-left caption layout. Not part of `npm test` or CI: it needs Chrome.
//
//   node scripts/rtl-visual-check.mjs                 run both checks
//   node scripts/rtl-visual-check.mjs --write-fixture regenerate tests/fixtures/rtl-icu-reference.json from Chrome
//   node scripts/rtl-visual-check.mjs --shared DIR    check another copy of shared/ (e.g. an older commit)
//
// 1. Order: for every case, the visual order of the characters that shared/bidi.ts computes is compared with the order
//    Chrome's own bidi engine (ICU, the same UAX #9 a browser uses for dir=rtl text) puts them in on screen, read from
//    the DOM with Range rectangles. Wrapped cases (a soft line break in the middle of a line) are laid out by Chrome
//    in a narrow box and compared line by line.
// 2. Pixels: the real drawTextItem (the renderer the preview and the exporter share) draws a caption on a real <canvas>;
//    a DOM element with the same font, size, width and dir shows the same text with the browser's native bidi. The
//    two pictures must agree. A wrong order, a double reversal or an unmirrored bracket differs by a lot more than the
//    anti-aliasing noise this tolerates.
//
// Environment: CHROME_PATH (default /usr/bin/google-chrome), RTL_EVIDENCE_DIR (where the PNGs go; default a temp dir).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const SHARED = path.resolve(opt('--shared', path.join(ROOT, 'shared')));
const OUT = path.resolve(process.env.RTL_EVIDENCE_DIR ?? path.join(os.tmpdir(), 'rtl-visual-check'));
const FIXTURE = path.join(ROOT, 'tests/fixtures/rtl-icu-reference.json');
const CHROME = process.env.CHROME_PATH ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));

const RLM = '\u200F';
const LRM = '\u200E';
const NBSP = '\u00A0';
const NNBSP = '\u202F';

/** [name, text, base direction or null (first strong), word ranges of the soft-wrapped lines or null] */
const ORDER_CASES = [
  ['pure Hebrew', 'שלום עולם'],
  ['Hebrew with one English word', 'שלום world עולם'],
  ['line starting with English', 'Hello שלום עולם'],
  ['line starting with English in an RTL paragraph', 'Hello שלום עולם', 'rtl'],
  ['English line', 'Hello world'],
  ['integer', 'שלום 12 עולם'],
  ['year at the end', 'שנת 2026'],
  ['number first', '2026 שנת'],
  ['percentage', 'בערך 12.5% עולם'],
  ['shekel amount', 'מחיר ₪1,234.50 היום'],
  ['negative number', 'שלום -5 היום'],
  ['negative number at the end', 'טמפרטורה -5'],
  ['plus sign', 'שלום +5 היום'],
  ['trailing minus', 'שלום 5- היום'],
  ['time', 'בשעה 10:30 בבוקר'],
  ['full stop', 'שלום.'],
  ['punctuation', 'מה, איך? כן! הנה: לא; סוף.'],
  ['punctuation at the start', '...שלום'],
  ['exclamation after English', 'שלום world!'],
  ['comma between English words', 'שלום red, blue עולם'],
  ['brackets around Hebrew', 'שלום (עולם)'],
  ['brackets around English', 'שלום (hello) עולם'],
  ['brackets around a number', 'שלום (12) עולם'],
  ['nested Hebrew brackets', 'שלום (אב [גד] הו) עולם'],
  ['nested brackets around English', 'שלום [a (b) c] עולם'],
  ['braces in an English line', 'abc {שלום}'],
  ['unmatched brackets', 'שלום ] עולם ( אב'],
  ['gershayim', 'צה״ל'],
  ['geresh', 'ג׳ירפה'],
  ['quotes around Hebrew', 'הוא אמר "שלום" ו\'עולם\''],
  ['quotes around English', 'אמר "hello" לו'],
  ['URL', 'היכנסו ל https://example.com/a?b=1&c=2 עכשיו'],
  ['URL in brackets', 'שלחו ל (https://a.com/x[1]) תודה'],
  ['full stop after a URL', 'היכנסו ל https://a.com. תודה'],
  ['email', 'כתבו ל user@example.com עכשיו'],
  ['ZWJ emoji', 'שלום 👨‍👩‍👧 עולם'],
  ['emoji between English words', 'שלום hello 😀 world עולם'],
  ['emoji at the end after English', 'שלום hello 😀'],
  ['niqqud', 'שָׁלוֹם עוֹלָם'],
  ['niqqud next to English', 'שָׁלוֹם world'],
  ['leading RLM', `${RLM}hello world`],
  ['leading LRM', `${LRM}שלום`],
  ['RLM after final punctuation', `שלום world!${RLM}`],
  ['LRM after final punctuation', `שלום world!${LRM}`],
  ['no-break space in a number', `שלום 1${NBSP}234.50`],
  ['narrow no-break space in a number', `שלום 1${NNBSP}234.50`],
  ['flag first', '🇮🇱 שלום'],
  ['flag after English', 'שלום abc🇮🇱'],
  ['Arabic number sign', 'שלום \u060012'],
  ['Arabic-Indic digits', 'שלום ١٢٣ עולם'],
  ['wrapped: numbers keep the context of the whole line', 'שלום abc 12 34 עולם', null, [[0, 2], [2, 5]]],
  ['wrapped: English across the break', 'שלום abc def עולם', null, [[0, 2], [2, 4]]],
  ['wrapped: bracket pair across the break', 'שלום (hello world) עולם', null, [[0, 2], [2, 4]]],
  ['wrapped: sign and number', 'שלום abc -5 היום', null, [[0, 2], [2, 4]]],
];

/** Captions drawn by the real renderer and by the browser's DOM, then compared as pictures. */
const PIXEL_CASES = [
  { name: 'nested-brackets-hebrew', text: 'שלום (אב [גד] הו) עולם' },
  { name: 'nested-brackets-english', text: 'שלום [a (b) c] עולם' },
  { name: 'wrapped-number-line', text: 'שלום abc 12 34 עולם', lines: [[0, 2], [2, 5]] },
  { name: 'signed-number', text: 'שלום -5 היום' },
  { name: 'nbsp-number', text: `שלום 1${NBSP}234.50` },
  { name: 'split-word-highlight', text: 'שלום(abc) x', timed: [['שלום(abc)', 0], ['x', 1]], at: 0.5, highlight: 0 },
];

const FONT_DIR = path.join(ROOT, 'node_modules/@fontsource/assistant/files');
const fontFace = (file, range) => `@font-face{font-family:Assistant;font-weight:400;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(FONT_DIR, file)).toString('base64')}) format('woff2');unicode-range:${range}}`;
const FONT_CSS =
  fontFace('assistant-hebrew-400-normal.woff2', 'U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F') +
  fontFace('assistant-latin-400-normal.woff2', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD');

async function bundle(entry) {
  const r = await build({ stdin: { contents: entry, resolveDir: SHARED, loader: 'ts' }, bundle: true, format: 'iife', globalName: 'M', write: false, platform: 'browser', target: 'chrome120' });
  return r.outputFiles[0].text;
}

// Everything below the next line runs inside the page.
function inPage() {
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const FONT = '400 64px Assistant';
  const box = (width, dir) => {
    const d = document.createElement('div');
    d.dir = dir ?? 'auto';
    d.style.cssText = `position:absolute;left:0;top:0;font:${FONT};line-height:1.2;color:#000;background:#fff;margin:0;padding:0;${width ? `width:${width}px;text-align:center;white-space:normal;` : 'white-space:pre;'}`;
    document.body.appendChild(d);
    return d;
  };
  const widthOf = (text, dir) => {
    const d = box(0, dir);
    d.textContent = text;
    const w = d.firstChild.parentElement.getBoundingClientRect().width;
    d.remove();
    return w;
  };

  /** The characters of `text` as Chrome puts them on screen: per line, logical UTF-16 offsets from left to right. */
  function chromeOrder(text, base, lines) {
    const d = box(0, base);
    if (lines) {
      const words = text.split(' ');
      const widths = lines.map(([a, b]) => widthOf(words.slice(a, b).join(' '), base ?? 'auto'));
      d.style.cssText += `width:${Math.ceil(Math.max(...widths)) + 1}px;white-space:normal;`;
    }
    d.textContent = text;
    const node = d.firstChild;
    const items = [];
    for (const g of seg.segment(text)) {
      const r = document.createRange();
      r.setStart(node, g.index);
      r.setEnd(node, g.index + g.segment.length);
      const rect = r.getBoundingClientRect();
      if (rect.width === 0) continue;
      if (lines && g.segment === ' ') continue;
      items.push({ off: g.index, x: rect.left + rect.width / 2, y: Math.round((rect.top + rect.bottom) / 2 / 20) });
    }
    d.remove();
    const rows = [...new Set(items.map((i) => i.y))].sort((a, b) => a - b);
    return rows.map((y) => items.filter((i) => i.y === y).sort((a, b) => a.x - b.x).map((i) => i.off));
  }

  /** The same, from shared/bidi.ts (lines: word ranges of the soft-wrapped lines). */
  function ownOrder(text, base, lines) {
    const words = text.split(' ');
    const starts = words.map((_, i) => words.slice(0, i).join(' ').length + (i ? 1 : 0));
    const ranges = lines ?? [[0, words.length]];
    const resolved = M.resolveLine ? M.resolveLine(text, base ?? undefined) : null;
    return ranges.map(([a, b]) => {
      const from = starts[a];
      const to = starts[b - 1] + words[b - 1].length;
      const runs = resolved ? M.visualRuns(resolved, from, to) : M.visualLine(text.slice(from, to), base ?? undefined).runs.map((r) => ({ ...r, logicalStart: r.logicalStart + from }));
      const order = [];
      for (const run of runs) {
        const gs = [...seg.segment(run.text)].map((g) => run.logicalStart + g.index);
        order.push(...(run.dir === 'rtl' ? gs.reverse() : gs));
      }
      return order;
    });
  }

  async function ready() {
    const st = document.createElement('style');
    st.textContent = window.__fontCss;
    document.head.appendChild(st);
    await Promise.all(['שלום', 'abc 12'].map((s) => document.fonts.load(FONT, s)));
    await document.fonts.ready;
    document.body.style.margin = '0';
  }

  const loadImg = (b64) => new Promise((res) => Object.assign(new Image(), { src: 'data:image/png;base64,' + b64, onload() { res(this); } }));
  const pixels = (img) => {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const lum = new Uint8Array(c.width * c.height);
    for (let i = 0; i < lum.length; i++) lum[i] = Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
    return { w: c.width, h: c.height, lum };
  };
  const inkBox = (p) => {
    let x0 = p.w, y0 = p.h, x1 = -1, y1 = -1;
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.lum[y * p.w + x] < 160) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { x0, y0, x1, y1 };
  };

  /** Draw a caption with the real renderer on a real canvas; also reports the y of every drawn line. */
  function drawCanvas(c) {
    const W = 1080;
    const H = 1080;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
    const words = c.timed ? c.timed.map(([text, t0]) => ({ text, t0, t1: t0 + 1 })) : undefined;
    const clip = { id: 'c', type: 'caption', start: 0, duration: 10, in: 0, speed: 1, volume: 1, muted: false, transform: { x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 }, fx: {}, tin: {}, tout: {}, text: c.text, words };
    const track = { id: 't', kind: 'caption', name: 'c', muted: false, hidden: false, clips: [clip] };
    const style = { ...M.baseStyle, fontWeight: 400, color: '#000', shadowBlur: 0, shadowY: 0, maxWidth: c.maxWidth / W, highlight: c.timed ? 'color' : 'none', highlightTextColor: '#d00000' };
    const ys = new Set();
    const fillText = ctx.fillText.bind(ctx);
    ctx.fillText = (t, x, y) => (ys.add(Math.round(y)), fillText(t, x, y));
    M.drawTextItem(ctx, { clip, track, style, transform: clip.transform }, W, H, c.at ?? 0);
    return { url: cv.toDataURL('image/png').split(',')[1], lines: ys.size };
  }

  /** The same caption as DOM text, for the browser's native bidi. */
  function domHtml(c) {
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    if (!c.timed) return esc(c.text);
    return c.timed.map(([text], i) => (i === c.highlight ? `<span style="color:#d00000">${esc(text)}</span>` : esc(text))).join(' ');
  }

  async function pixelCase(c, dir) {
    const draw = drawCanvas(c);
    const d = box(c.maxWidth, dir);
    d.id = 'dom';
    d.innerHTML = domHtml(c);
    return { canvasB64: draw.url, canvasLines: draw.lines };
  }

  const INK = 140;
  /** A pixel dilated by `r`: set when there is ink within r pixels. */
  const dilate = (p, r) => {
    const ink = (x, y) => p.lum[y * p.w + x] < INK;
    const rows = new Uint8Array(p.w * p.h);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) for (let k = -r; k <= r && !rows[y * p.w + x]; k++) if (x + k >= 0 && x + k < p.w && ink(x + k, y)) rows[y * p.w + x] = 1;
    const out = new Uint8Array(p.w * p.h);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) for (let k = -r; k <= r && !out[y * p.w + x]; k++) if (y + k >= 0 && y + k < p.h && rows[(y + k) * p.w + x]) out[y * p.w + x] = 1;
    return out;
  };

  /**
   * How far two pictures of the same text are apart: the share of ink that has no ink of the other picture within
   * `tol` pixels. Anti-aliasing and sub-pixel word positions stay below it; a moved word, a reordered run or a bracket
   * that is not mirrored does not. The pictures are cropped to their ink and the best small shift is used.
   */
  async function diff(a64, b64, tol) {
    const [A, B] = [pixels(await loadImg(a64)), pixels(await loadImg(b64))];
    const [ba, bb] = [inkBox(A), inkBox(B)];
    const w = Math.max(ba.x1 - ba.x0, bb.x1 - bb.x0) + 1 + 8;
    const h = Math.max(ba.y1 - ba.y0, bb.y1 - bb.y0) + 1 + 8;
    const sizeGap = Math.abs(ba.x1 - ba.x0 - (bb.x1 - bb.x0)) + Math.abs(ba.y1 - ba.y0 - (bb.y1 - bb.y0));
    const [dA, dB] = [dilate(A, tol), dilate(B, tol)];
    const inside = (p, x, y) => x >= 0 && y >= 0 && x < p.w && y < p.h;
    const lumAt = (p, x, y) => (inside(p, x, y) ? p.lum[y * p.w + x] : 255);
    const dilAt = (p, d, x, y) => (inside(p, x, y) ? d[y * p.w + x] : 0);
    let best = { miss: Infinity, dx: 0, dy: 0, ink: 1 };
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        let miss = 0, ink = 0;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const [ax, ay, bx, by] = [ba.x0 - 4 + x, ba.y0 - 4 + y, bb.x0 - 4 + x + dx, bb.y0 - 4 + y + dy];
            const [a, b] = [lumAt(A, ax, ay) < INK, lumAt(B, bx, by) < INK];
            ink += (a ? 1 : 0) + (b ? 1 : 0);
            if (a && !dilAt(B, dB, bx, by)) miss++;
            if (b && !dilAt(A, dA, ax, ay)) miss++;
          }
        }
        if (miss < best.miss) best = { miss, dx, dy, ink };
      }
    }
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const octx = out.getContext('2d');
    const img = octx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const [ax, ay, bx, by] = [ba.x0 - 4 + x, ba.y0 - 4 + y, bb.x0 - 4 + x + best.dx, bb.y0 - 4 + y + best.dy];
        const [a, b] = [lumAt(A, ax, ay) < INK, lumAt(B, bx, by) < INK];
        const missA = a && !dilAt(B, dB, bx, by);
        const missB = b && !dilAt(A, dA, ax, ay);
        const i = (y * w + x) * 4;
        const px = missA ? [220, 0, 0] : missB ? [0, 90, 220] : a || b ? [90, 90, 90] : [255, 255, 255];
        [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]] = [...px, 255];
      }
    }
    octx.putImageData(img, 0, 0);
    return { ratio: best.miss / Math.max(1, best.ink), sizeGap, diffB64: out.toDataURL('image/png').split(',')[1] };
  }

  Object.assign(window, { chromeOrder, ownOrder, ready, pixelCase, diff, firstStrongDir: (t) => M.firstStrong(t) });
}

const ENTRY = `export * from './bidi'; export { baseStyle } from './presets'; export { drawTextItem } from './renderText';`;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb', '--font-render-hinting=none'] });
let failures = 0;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 800 });
  await page.setContent('<!doctype html><html><body></body></html>');
  await page.evaluate((css) => (window.__fontCss = css), FONT_CSS);
  await page.evaluate(`window.M = (() => { ${(await bundle(ENTRY)).replace(/^var M =/, 'return')} })()`);
  await page.evaluate(`(${inPage.toString()})()`);
  await page.evaluate('ready()');
  const version = await browser.version();
  console.log(`${version}; shared/ = ${path.relative(ROOT, SHARED) || '.'}`);

  // 1. visual order against Chrome's own bidi
  const reference = [];
  let orderBad = 0;
  for (const [name, text, base = null, lines = null] of ORDER_CASES) {
    const chrome = await page.evaluate((t, b, l) => chromeOrder(t, b, l), text, base, lines);
    const own = await page.evaluate((t, b, l) => ownOrder(t, b, l), text, base, lines);
    const keep = new Set(chrome.flat());
    const mine = own.map((row) => row.filter((o) => keep.has(o)));
    const same = JSON.stringify(mine) === JSON.stringify(chrome);
    reference.push({ name, text, base, lines, order: chrome });
    if (!same) {
      orderBad++;
      console.log(`  ORDER MISMATCH ${name}\n    chrome ${JSON.stringify(chrome)}\n    ours   ${JSON.stringify(mine)}`);
    }
  }
  console.log(`order: ${ORDER_CASES.length - orderBad}/${ORDER_CASES.length} cases match Chrome's bidi`);
  failures += orderBad;

  if (argv.includes('--write-fixture')) {
    const fixture = { generatedBy: 'scripts/rtl-visual-check.mjs --write-fixture', browser: version, font: 'Assistant 400 64px (Hebrew + Latin subsets)', note: 'order = per line, the UTF-16 offsets of the characters (zero-width ones left out) from left to right as Chrome displays them; wrapped cases list the word ranges of the lines', cases: reference };
    const { cases, ...head } = fixture;
    fs.writeFileSync(FIXTURE, JSON.stringify(head, null, 1).replace(/\n}$/, `,\n "cases": [\n${cases.map((c) => '  ' + JSON.stringify(c)).join(',\n')}\n ]\n}`) + '\n');
    console.log(`wrote ${path.relative(ROOT, FIXTURE)} (${reference.length} cases)`);
  } else if (fs.existsSync(FIXTURE)) {
    const stored = JSON.parse(fs.readFileSync(FIXTURE, 'utf8')).cases;
    const stale = reference.filter((r, i) => JSON.stringify(r) !== JSON.stringify(stored[i]));
    console.log(stale.length ? `fixture: ${stale.length} case(s) differ from this Chrome: ${stale.map((s) => s.name).join('; ')}` : 'fixture: tests/fixtures/rtl-icu-reference.json is what this Chrome produces');
  }

  // 2. the real renderer on a real canvas against the DOM
  fs.mkdirSync(OUT, { recursive: true });
  const MAX_DIFF = 0.005;
  const TOLERANCE_PX = 3;
  for (const c of PIXEL_CASES) {
    const dir = await page.evaluate((t) => (firstStrongDir(t) === 'ltr' ? 'ltr' : 'rtl'), c.text);
    c.maxWidth = c.maxWidth ?? 1080 * 0.84;
    if (c.lines) {
      // the width at which Chrome breaks the line where the case says
      c.maxWidth = await page.evaluate(
        (t, l, b) => {
          const words = t.split(' ');
          const w = (a, z) => {
            const d = document.createElement('span');
            d.style.cssText = 'position:absolute;white-space:pre;font:400 64px Assistant';
            d.dir = b;
            d.textContent = words.slice(a, z).join(' ');
            document.body.appendChild(d);
            const r = d.getBoundingClientRect().width;
            d.remove();
            return r;
          };
          return Math.ceil(Math.max(...l.map(([a, z]) => w(a, z)))) + 1;
        },
        c.text,
        c.lines,
        dir,
      );
    }
    const r = await page.evaluate((cc, d) => pixelCase(cc, d), c, dir);
    const domShot = await (await page.$('#dom')).screenshot({ type: 'png' });
    const res = await page.evaluate((a, b, t) => diff(a, b, t), r.canvasB64, domShot.toString('base64'), TOLERANCE_PX);
    const expectLines = c.lines ? c.lines.length : 1;
    const ok = res.ratio <= MAX_DIFF && res.sizeGap <= 6 && r.canvasLines === expectLines;
    if (!ok) failures++;
    fs.writeFileSync(path.join(OUT, `${c.name}-canvas.png`), Buffer.from(r.canvasB64, 'base64'));
    fs.writeFileSync(path.join(OUT, `${c.name}-dom.png`), domShot);
    fs.writeFileSync(path.join(OUT, `${c.name}-diff.png`), Buffer.from(res.diffB64, 'base64'));
    console.log(`pixels: ${ok ? 'ok  ' : 'FAIL'} ${c.name.padEnd(24)} ink without a match within ${TOLERANCE_PX}px: ${(res.ratio * 100).toFixed(2)}% (limit ${MAX_DIFF * 100}%), size gap ${res.sizeGap}px, ${r.canvasLines}/${expectLines} line(s)`);
    await page.evaluate(() => document.getElementById('dom')?.remove());
  }
  console.log(`PNGs in ${OUT}`);
} finally {
  await browser.close();
}
console.log(failures ? `FAILED: ${failures}` : 'rtl-visual-check: all good');
process.exit(failures ? 1 : 0);
