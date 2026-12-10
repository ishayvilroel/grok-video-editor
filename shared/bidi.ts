// Added by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
// A small, dependency-free subset of the Unicode bidirectional algorithm (UAX #9) for the caption renderer and the
// SRT export. The renderer cannot hand a whole line to the canvas: captions are laid out word by word (the highlight
// and the typewriter need to know where each word sits), so the visual order is resolved here and the canvas then
// draws every run with its direction set explicitly. That avoids the two classic bugs of a per-word canvas draw:
// neutrals (punctuation, brackets, quotes) ordered by the word they are glued to instead of by their surroundings,
// and a run being reordered or mirrored a second time by the canvas.
//
// The levels of an explicit line (one paragraph) are resolved once, over the whole line (`resolveLine`,
// `resolveWords`). Soft wraps are line breaks, which UAX #9 applies after the levels are known: every wrapped slice
// is reordered on its own from those levels (rules L1, L2: `visualRuns`, `visualPieces`).
//
// What is implemented: the Bidi_Class of every character (see BIDI_CLASS_EXCEPTIONS), strong types L / R / AL, numbers
// (EN, AN, ES, ET, CS), combining marks (NSM), neutrals resolved from their surroundings (N1/N2), paired brackets (N0;
// the mirrored glyph is left to the canvas: an rtl run is drawn with direction = 'rtl', which mirrors its brackets),
// trailing whitespace (L1) and the run reordering (L2). The base direction of a line is its first strong character
// (rules P2/P3), where LRM, RLM and ALM count as strong characters. Levels are assigned per grapheme cluster, so a
// piece never cuts through a cluster (an emoji sequence, a letter with niqqud, U+0600 with the digits it prefixes).
//
// Known limitations (documented, not bugs):
// - Explicit embeddings, overrides and isolates (U+202A-202E, U+2066-2069) are not honored: they are treated as
//   zero-width characters without a direction. Captions practically never contain them.
// - Only the common bracket pairs are paired: () [] {} and the angle / CJK brackets in BRACKETS below.
// - The tab character is treated as an ordinary space. Arabic joining and shaping are left to the canvas, which
//   shapes each run on its own.
// - A word can end up in several pieces on screen (e.g. "שלום(abc)" in an RTL line). Pieces keep the word index, so
//   the highlight marks all of them; the typewriter reveals them in logical order. While a piece is only partly
//   revealed it is drawn alone, so a neutral at its edge may flip for a frame or two.
// - Fonts without Hebrew glyphs fall back per glyph in the canvas; widths then come from the fallback font.

export type Dir = 'rtl' | 'ltr';

/** One stretch of a line that is drawn with a single direction. `text` is in logical order; the canvas reverses an rtl run. */
export interface Run {
  text: string;
  dir: Dir;
  /** UTF-16 offsets of the run in the logical line. */
  logicalStart: number;
  logicalEnd: number;
}

export interface VisualLine {
  /** Paragraph direction used for the line: the given base, else the first strong character, else ltr. */
  dir: Dir;
  /** The runs in visual order, left to right on screen. */
  runs: Run[];
}

/** A grapheme cluster of a resolved line with its embedding level. */
interface Cluster {
  start: number;
  end: number;
  level: number;
  /** Whitespace: it drops to the paragraph level at the end of a line (L1). */
  ws: boolean;
}

/** An explicit line whose levels are resolved; slices of it (soft-wrapped lines) are reordered with `visualRuns`. */
export interface Resolved {
  text: string;
  dir: Dir;
  clusters: Cluster[];
}

/** A resolved line made of words joined by single spaces. */
export interface ResolvedWords extends Resolved {
  words: string[];
  /** Offset of every word in `text`. */
  starts: number[];
}

/** A run cut at word boundaries. `word` is the logical word index, or -1 for the space between two words. */
export interface Piece {
  word: number;
  text: string;
  dir: Dir;
  /** UTF-16 offsets of the piece inside its word (0 and 0 for a space). */
  start: number;
  end: number;
}

type T = 'L' | 'R' | 'AL' | 'EN' | 'ES' | 'ET' | 'AN' | 'CS' | 'NSM' | 'BN' | 'WS' | 'ON';

/**
 * The Bidi_Class of every code point that does not follow `defaultClass` below, as `first[-last]:CLASS` (hex code
 * points, last optional). Generated from the Unicode Character Database (Python 3.13 `unicodedata.bidirectional`,
 * Unicode 15.1); explicit embedding, override and isolate controls are listed as BN, B and S as WS. It is what puts a
 * regional indicator (flags) in class L and emoji in class ON, U+0600-U+0605 in AN, the numeric signs in ES / ET / CS.
 */
const BIDI_CLASS_EXCEPTIONS =
  '9-D:WS,1C-1F:WS,23-25:ET,2B:ES,2C:CS,2D:ES,2E-2F:CS,30-39:EN,3A:CS,85:WS,A0:CS,A2-A5:ET,B0-B1:ET,B2-B3:EN,B9:EN,' +
  'BC-BE:ON,2B9-2BA:ON,2C6-2CF:ON,2EC:ON,374:ON,482:L,55A-55F:L,589:L,58F:ET,5BE:R,5C0:R,5C3:R,5C6:R,5F3-5F4:R,' +
  '600-605:AN,608:AL,609-60A:ET,60B:AL,60C:CS,60D:AL,61B-61F:AL,660-669:AN,66A:ET,66B-66C:AN,66D:AL,6D4:AL,6DD:AN,' +
  '6F0-6F9:EN,6FD-6FE:AL,700-70D:AL,70F:AL,7C0-7C9:R,7FE-7FF:R,830-83E:R,85E:R,888:AL,890-891:AN,8E2:AN,964-965:L,' +
  '970:L,9F2-9F3:ET,9FA:L,9FB:ET,9FD:L,A76:L,AF0:L,AF1:ET,B70:L,BF9:ET,C77:L,C78-C7E:ON,C7F:L,C84:L,CBF:L,CC6:L,' +
  'D4F:L,D79:L,DF4:L,E3F:ET,E4F:L,E5A-E5B:L,F01-F17:L,F1A-F1F:L,F34:L,F36:L,F38:L,F85:L,FBE-FC5:L,FC7-FCC:L,' +
  'FCE-FDA:L,104A-104F:L,109E-109F:L,10FB:L,1360-1368:L,166D-166E:L,16EB-16ED:L,1735-1736:L,17D4-17D6:L,' +
  '17D8-17DA:L,17DB:ET,17F0-17F9:ON,1A1E-1A1F:L,1AA0-1AA6:L,1AA8-1AAD:L,1B5A-1B6A:L,1B74-1B7E:L,1BFC-1BFF:L,' +
  '1C3B-1C3F:L,1C7E-1C7F:L,1CC0-1CC7:L,1CD3:L,200E:L,200F:R,2028-2029:WS,202F:CS,2030-2034:ET,2044:CS,2070:EN,' +
  '2074-2079:EN,207A-207B:ES,2080-2089:EN,208A-208B:ES,20A0-20C0:ET,212E:ET,214F:L,2150-215F:ON,2189:ON,2212:ES,' +
  '2213:ET,2336-237A:L,2395:L,2460-2487:ON,2488-249B:EN,249C-24E9:L,24EA-24FF:ON,26AC:L,2776-2793:ON,2800-28FF:L,' +
  '2CFD:ON,2D70:L,2E2F:ON,3190-3191:L,3196-319F:L,3200-321C:L,322A-3247:L,3251-325F:ON,3260-327B:L,327F:L,' +
  '328A-32B0:L,32B1-32BF:ON,32C0-32CB:L,32D0-3376:L,337B-33DD:L,33E0-33FE:L,A4FE-A4FF:L,A67F:ON,A6F2-A6F7:L,' +
  'A717-A71F:ON,A788:ON,A789-A78A:L,A836-A837:L,A838-A839:ET,A8CE-A8CF:L,A8F8-A8FA:L,A8FC:L,A92E-A92F:L,A95F:L,' +
  'A9C1-A9CD:L,A9DE-A9DF:L,AA5C-AA5F:L,AA77-AA79:L,AADE-AADF:L,AAF0-AAF1:L,AB5B:L,ABEB:L,FB29:ES,FBB2-FBC2:AL,' +
  'FDFC:AL,FE50:CS,FE52:CS,FE55:CS,FE5F:ET,FE62-FE63:ES,FE69-FE6A:ET,FF03-FF05:ET,FF0B:ES,FF0C:CS,FF0D:ES,' +
  'FF0E-FF0F:CS,FF10-FF19:EN,FF1A:CS,FFE0-FFE1:ET,FFE5-FFE6:ET,FFF9-FFFB:ON,10100:L,10102:L,10137-1013F:L,' +
  '10140-10178:ON,1018A-1018B:ON,1018D-1018E:L,101D0-101FC:L,102E1-102FB:EN,1039F:L,103D0:L,1056F:L,10857-1085F:R,' +
  '10877-1087F:R,108A7-108AF:R,108FB-108FF:R,10916-1091B:R,1093F:R,109BC-109BD:R,109C0-109CF:R,109D2-109FF:R,' +
  '10A40-10A48:R,10A50-10A58:R,10A7D-10A7F:R,10A9D-10A9F:R,10AC8:R,10AEB-10AF6:R,10B58-10B5F:R,10B78-10B7F:R,' +
  '10B99-10B9C:R,10BA9-10BAF:R,10CFA-10CFF:R,10D00-10D23:AL,10D30-10D39:AN,10E60-10E7E:AN,10EAD:R,10F1D-10F26:R,' +
  '10F30-10F45:AL,10F51-10F59:AL,10F86-10F89:R,10FC5-10FCB:R,11047-1104D:L,11052-11065:ON,110BB-110C1:L,110CD:L,' +
  '11140-11143:L,11174-11175:L,111C5-111C8:L,111CD:L,111DB:L,111DD-111DF:L,11238-1123D:L,112A9:L,1144B-1144F:L,' +
  '1145A-1145B:L,1145D:L,114C6:L,115C1-115D7:L,11641-11643:L,116B9:L,1171E:NSM,1173C-1173F:L,1183B:L,11944-11946:L,119E2:L,' +
  '11A07-11A08:L,11A3F-11A46:L,11A9A-11A9C:L,11A9E-11AA2:L,11B00-11B09:L,11C3F:L,11C41-11C45:L,11C70-11C71:L,' +
  '11EF7-11EF8:L,11F43-11F4F:L,11FDD-11FE0:ET,11FFF:L,12470-12474:L,12FF1-12FF2:L,13430-1343F:L,16A6E-16A6F:L,' +
  '16AF5:L,16B37-16B3F:L,16B44-16B45:L,16E97-16E9A:L,1BC9C:L,1BC9F:L,1CF50-1CFC3:L,1D000-1D0F5:L,1D100-1D126:L,' +
  '1D129-1D164:L,1D16A-1D16C:L,1D183-1D184:L,1D18C-1D1A9:L,1D1AE-1D1E8:L,1D6C1:L,1D6FB:L,1D735:L,1D76F:L,1D7A9:L,' +
  '1D7CE-1D7FF:EN,1D800-1D9FF:L,1DA37-1DA3A:L,1DA6D-1DA74:L,1DA76-1DA83:L,1DA85-1DA8B:L,1E14F:L,1E2FF:ET,' +
  '1E8C7-1E8CF:R,1E950-1E959:R,1E95E-1E95F:R,1EC71-1ECB4:AL,1ED01-1ED3D:AL,1F100-1F10A:EN,1F10B-1F10C:ON,' +
  '1F110-1F12E:L,1F130-1F169:L,1F170-1F1AC:L,1F1E6-1F202:L,1F210-1F23B:L,1F240-1F248:L,1F250-1F251:L,' +
  '1FBF0-1FBF9:EN,';

const exceptions = BIDI_CLASS_EXCEPTIONS.split(',')
  .filter(Boolean)
  .map((e) => {
    const [range, cls] = e.split(':');
    const [a, b] = range.split('-');
    return { first: parseInt(a, 16), last: parseInt(b ?? a, 16), cls: cls as T };
  });

/** The class of a code point that has no entry in the table: derived from its general category and block. */
function defaultClass(ch: string, cp: number): T {
  if (/[\p{Mn}\p{Me}]/u.test(ch)) return 'NSM';
  if (/[\p{Cc}\p{Cf}]/u.test(ch)) return 'BN';
  if (/\p{Zs}/u.test(ch)) return 'WS';
  if (/[\p{P}\p{S}]/u.test(ch)) return 'ON';
  if (/[\p{L}\p{Cn}]/u.test(ch)) {
    if ((cp >= 0x1ee00 && cp <= 0x1eeff) || (cp >= 0x0600 && cp <= 0x07bf) || (cp >= 0x0860 && cp <= 0x08ff) || (cp >= 0xfb50 && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfeff)) return 'AL';
    if ((cp >= 0x0590 && cp <= 0x05ff) || (cp >= 0x07c0 && cp <= 0x085f) || (cp >= 0xfb1d && cp <= 0xfb4f) || (cp >= 0x10800 && cp <= 0x10fff) || (cp >= 0x1e800 && cp <= 0x1edff)) return 'R';
  }
  return 'L';
}

/** The bidi class of one character, as the Unicode Character Database lists it (explicit formatting controls: BN). */
function classify(ch: string): T {
  const cp = ch.codePointAt(0)!;
  let lo = 0;
  let hi = exceptions.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const e = exceptions[mid];
    if (cp < e.first) hi = mid - 1;
    else if (cp > e.last) lo = mid + 1;
    else return e.cls;
  }
  return defaultClass(ch, cp);
}

const typeCache = new Map<string, T>();
function typeOf(ch: string): T {
  let t = typeCache.get(ch);
  if (!t) typeCache.set(ch, (t = classify(ch)));
  return t;
}

/** Opening bracket -> closing bracket. U+2329/U+232A are canonically equivalent to U+3008/U+3009 (see `canon`). */
const BRACKETS: Record<string, string> = { '(': ')', '[': ']', '{': '}', '\u27E8': '\u27E9', '\u3008': '\u3009', '\u300A': '\u300B', '\u300C': '\u300D', '\u300E': '\u300F', '\u3010': '\u3011', '\u3014': '\u3015', '\u3016': '\u3017', '\u3018': '\u3019', '\u301A': '\u301B' };
const CLOSERS = new Set(Object.values(BRACKETS));
const canon = (ch: string) => (ch === '\u2329' ? '\u3008' : ch === '\u232A' ? '\u3009' : ch);

/** The direction of the first strong character, or null for a line that has none (digits and punctuation only). */
export function firstStrong(text: string): Dir | null {
  for (const ch of text) {
    const t = typeOf(ch);
    if (t === 'L') return 'ltr';
    if (t === 'R' || t === 'AL') return 'rtl';
  }
  return null;
}

/**
 * The base direction of each explicit line (a line break the author typed; automatic wraps belong to their line).
 * The first strong character wins; a line without one inherits from the line before it, and leading ones from the
 * first line that has a direction. Text without any strong character is ltr.
 */
export function lineDirections(lines: string[]): Dir[] {
  const found = lines.map(firstStrong);
  let prev: Dir = found.find((d) => d !== null) ?? 'ltr';
  return found.map((d) => (prev = d ?? prev));
}

const isNeutral = (t: T) => t === 'ON' || t === 'WS';
/** The strong direction a type counts as for neutral resolution: numbers behave like R (N0, N1). */
const strongOf = (t: T): 'L' | 'R' | null => (t === 'L' ? 'L' : t === 'R' || t === 'EN' || t === 'AN' ? 'R' : null);

/** The weak types of a paragraph (UAX #9 W1-W7), over the characters that take part in the rules. */
function weakTypes(chars: string[], base: 0 | 1) {
  const orig = chars.map(typeOf);
  // Zero-width characters take no part in the rules; afterwards they get the level of the character before them.
  const keep = orig.map((t, i) => (t === 'BN' ? -1 : i)).filter((i) => i >= 0);
  const ch = keep.map((i) => chars[i]);
  const o = keep.map((i) => orig[i]);
  const t: T[] = [...o];
  const n = t.length;
  const e: 'L' | 'R' = base ? 'R' : 'L';
  const sos = e;

  for (let i = 0; i < n; i++) if (t[i] === 'NSM') t[i] = i === 0 ? sos : t[i - 1];
  let last: T = sos;
  for (let i = 0; i < n; i++) {
    if (t[i] === 'L' || t[i] === 'R' || t[i] === 'AL') last = t[i];
    else if (t[i] === 'EN' && last === 'AL') t[i] = 'AN';
  }
  for (let i = 0; i < n; i++) if (t[i] === 'AL') t[i] = 'R';
  for (let i = 1; i + 1 < n; i++) {
    if (t[i] === 'ES' && t[i - 1] === 'EN' && t[i + 1] === 'EN') t[i] = 'EN';
    else if (t[i] === 'CS' && (t[i - 1] === 'EN' || t[i - 1] === 'AN') && t[i + 1] === t[i - 1]) t[i] = t[i - 1];
  }
  for (let i = 0; i < n; i++) {
    if (t[i] !== 'ET') continue;
    let j = i;
    while (j < n && t[j] === 'ET') j++;
    if ((i > 0 && t[i - 1] === 'EN') || (j < n && t[j] === 'EN')) for (let k = i; k < j; k++) t[k] = 'EN';
    i = j - 1;
  }
  for (let i = 0; i < n; i++) if (t[i] === 'ES' || t[i] === 'ET' || t[i] === 'CS') t[i] = 'ON';
  last = sos;
  for (let i = 0; i < n; i++) {
    if (t[i] === 'L' || t[i] === 'R') last = t[i];
    else if (t[i] === 'EN' && last === 'L') t[i] = 'L';
  }
  return { keep, ch, o, t, e, sos };
}

/** The embedding level of every character of one paragraph (UAX #9 W1-W7, N0-N2, I1-I2). L1 is applied per line. */
function resolveLevels(chars: string[], base: 0 | 1): number[] {
  const { keep, ch, o, t, e, sos } = weakTypes(chars, base);
  const n = t.length;

  // N0: a bracket pair takes the direction of what it encloses.
  const stack: { close: string; at: number }[] = [];
  const pairs: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (t[i] !== 'ON') continue;
    const c = canon(ch[i]);
    if (BRACKETS[c]) {
      if (stack.length < 63) stack.push({ close: BRACKETS[c], at: i });
    } else if (CLOSERS.has(c)) {
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].close === c) {
          pairs.push([stack[s].at, i]);
          stack.length = s;
          break;
        }
      }
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  for (const [a, b] of pairs) {
    let inside: 'L' | 'R' | null = null;
    for (let i = a + 1; i < b; i++) {
      const s = strongOf(t[i]);
      if (s === e) {
        inside = e;
        break;
      }
      if (s) inside = s;
    }
    if (!inside) continue;
    let dir: 'L' | 'R' = e;
    if (inside !== e) {
      let before: 'L' | 'R' = sos;
      for (let i = a - 1; i >= 0; i--) {
        const s = strongOf(t[i]);
        if (s) {
          before = s;
          break;
        }
      }
      if (before === inside) dir = inside;
    }
    for (const at of [a, b]) {
      t[at] = dir;
      for (let k = at + 1; k < n && o[k] === 'NSM'; k++) t[k] = dir;
    }
  }

  // N1/N2: other neutrals go with the strong text on both sides, else with the paragraph.
  for (let i = 0; i < n; i++) {
    if (!isNeutral(t[i])) continue;
    let j = i;
    while (j < n && isNeutral(t[j])) j++;
    const before = i === 0 ? sos : strongOf(t[i - 1]);
    const after = j === n ? sos : strongOf(t[j]);
    const dir = before === after && before ? before : e;
    for (let k = i; k < j; k++) t[k] = dir;
    i = j - 1;
  }

  const lv = t.map((x) => (base ? (x === 'R' ? 1 : 2) : x === 'L' ? 0 : x === 'R' ? 1 : 2));
  const levels: number[] = new Array(chars.length);
  let prev: number = base;
  let at = 0;
  for (let i = 0; i < chars.length; i++) {
    if (at < n && keep[at] === i) prev = lv[at++];
    levels[i] = prev;
  }
  return levels;
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** The user-perceived characters of a string: an emoji sequence, or a letter with its niqqud, is one. */
export const graphemes = (s: string): string[] => [...segmenter.segment(s)].map((g) => g.segment);

/**
 * Resolve the levels of one explicit line (a paragraph). `base` forces the paragraph direction (a wrapped continuation
 * inherits the direction of its explicit line); without it the first strong character decides. Every grapheme cluster
 * gets the level of its first code point.
 */
export function resolveLine(text: string, base?: Dir): Resolved {
  const dir = base ?? firstStrong(text) ?? 'ltr';
  const chars = [...text];
  const levels = resolveLevels(chars, dir === 'rtl' ? 1 : 0);
  const clusters: Cluster[] = [];
  let cp = 0;
  for (const g of segmenter.segment(text)) {
    const first = chars[cp];
    clusters.push({ start: g.index, end: g.index + g.segment.length, level: levels[cp], ws: typeOf(first) === 'WS' });
    cp += [...g.segment].length;
  }
  return { text, dir, clusters };
}

/**
 * The runs of the slice [from, to) of a resolved line, in visual order, left to right: the line break rules of
 * UAX #9. The levels come from the whole line; whitespace at the end of the slice goes to the paragraph level (L1) and
 * the slice is reordered on its own (L2). Draw each run with the canvas direction set to the run's `dir`.
 */
export function visualRuns(line: Resolved, from = 0, to = line.text.length): Run[] {
  const base = line.dir === 'rtl' ? 1 : 0;
  const cs = line.clusters.filter((c) => c.end > from && c.start < to);
  const levels = cs.map((c) => c.level);
  for (let i = cs.length - 1; i >= 0 && cs[i].ws; i--) levels[i] = base;

  const logical: { level: number; start: number; end: number }[] = [];
  cs.forEach((c, i) => {
    const last = logical[logical.length - 1];
    if (last && last.level === levels[i]) last.end = c.end;
    else logical.push({ level: levels[i], start: c.start, end: c.end });
  });

  // L2: from the highest level down to the lowest odd one, reverse every stretch of runs at or above that level.
  const order = logical.map((_, i) => i);
  const top = Math.max(0, ...levels);
  const lowestOdd = Math.min(...levels.filter((l) => l % 2 === 1), Infinity);
  for (let lvl = top; lvl >= lowestOdd; lvl--) {
    for (let i = 0; i < order.length; i++) {
      if (logical[order[i]].level < lvl) continue;
      let j = i;
      while (j < order.length && logical[order[j]].level >= lvl) j++;
      order.splice(i, j - i, ...order.slice(i, j).reverse());
      i = j - 1;
    }
  }
  return order.map((i) => {
    const r = logical[i];
    return { text: line.text.slice(r.start, r.end), dir: (r.level % 2 ? 'rtl' : 'ltr') as Dir, logicalStart: r.start, logicalEnd: r.end };
  });
}

/** The visual order of one line that is not wrapped: `resolveLine` and `visualRuns` in one call. */
export function visualLine(text: string, base?: Dir): VisualLine {
  const line = resolveLine(text, base);
  return { dir: line.dir, runs: visualRuns(line) };
}

/** Resolve a line given as words (joined by single spaces) for `visualPieces`. */
export function resolveWords(words: string[], base: Dir): ResolvedWords {
  const starts: number[] = [];
  let at = 0;
  for (const w of words) {
    starts.push(at);
    at += w.length + 1;
  }
  return { ...resolveLine(words.join(' '), base), words, starts };
}

/**
 * The words [from, to) of a resolved line, i.e. one soft-wrapped line of it, cut into drawable pieces in visual order,
 * left to right. Every piece knows its logical word (an index into the whole line's words), so the word being spoken
 * can be found on screen. The pieces of an rtl run are listed left to right too; each rtl piece is itself drawn right
 * to left by the canvas.
 */
export function visualPieces(line: ResolvedWords, from = 0, to = line.words.length): Piece[] {
  if (from >= to) return [];
  const { words, starts } = line;
  const out: Piece[] = [];
  for (const run of visualRuns(line, starts[from], starts[to - 1] + words[to - 1].length)) {
    const logical: Piece[] = [];
    let pos = run.logicalStart;
    while (pos < run.logicalEnd) {
      let w = starts.length - 1;
      while (w > 0 && starts[w] > pos) w--;
      const wordEnd = starts[w] + words[w].length;
      if (pos >= wordEnd) {
        logical.push({ word: -1, text: ' ', dir: run.dir, start: 0, end: 0 });
        pos++;
        continue;
      }
      const end = Math.min(run.logicalEnd, wordEnd);
      logical.push({ word: w, text: words[w].slice(pos - starts[w], end - starts[w]), dir: run.dir, start: pos - starts[w], end: end - starts[w] });
      pos = end;
    }
    out.push(...(run.dir === 'rtl' ? logical.reverse() : logical));
  }
  return out;
}

/** How many graphemes a reveal animation has to show: the words, without the spaces between them. */
export const revealLength = (words: string[]): number => words.reduce((n, w) => n + graphemes(w).length, 0);

/**
 * Typewriter reveal in reading order: how much of each word (as a UTF-16 offset) is visible once `shown` graphemes of
 * the words have been typed. A piece of a word then shows `piece.text.slice(0, cut - piece.start)`.
 */
export function revealCuts(words: string[], shown: number): number[] {
  let left = shown;
  return words.map((w) => {
    const parts = graphemes(w);
    const k = Math.max(0, Math.min(parts.length, left));
    left -= k;
    return parts.slice(0, k).join('').length;
  });
}

const PICTOGRAPH = /[\p{Extended_Pictographic}\p{Emoji_Modifier}]/u;

/**
 * True when the right-to-left line `line` ends in punctuation that follows left-to-right text, e.g. "שלום world!" or
 * "שלום (hello)": a player that does not run the full algorithm can put that mark on the wrong side, so the SRT export
 * pins it with a trailing RLM. Numbers (a "%" or currency sign that belongs to one), emoji and symbols are not
 * punctuation in this sense, and text that already ends in right-to-left context needs no pin.
 */
export function endsInPunctuationAfterLtr(line: string): boolean {
  const chars = [...line];
  const { ch, o, t } = weakTypes(chars, 1);
  let i = t.length - 1;
  while (i >= 0 && o[i] === 'WS') i--;
  if (i < 0 || t[i] !== 'ON') return false;
  let base = i;
  while (base > 0 && o[base] === 'NSM') base--;
  if (PICTOGRAPH.test(ch[base])) return false;
  while (i >= 0 && isNeutral(t[i])) i--;
  return i >= 0 && t[i] === 'L';
}
