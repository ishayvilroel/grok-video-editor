// Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
// Text and caption rendering on a 2D canvas. The live preview and the exporter (headless Chrome)
// both call this file, so what you see in the editor is what lands in the exported video.
import { lineDirections, resolveWords, revealCuts, revealLength, visualPieces } from './bidi';
import type { Dir } from './bidi';
import { transformAt } from './geometry';
import { baseStyle } from './presets';
import type { Clip, Project, TextStyle, Track, Transform, Word } from './types';
import { clamp, clipEnd, projectDuration } from './types';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface Box {
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation: number;
}

export interface TextItem {
  clip: Clip;
  track: Track;
  style: TextStyle;
  transform: Transform;
}

export function resolveItem(track: Track, clip: Clip): TextItem {
  const isCaption = track.kind === 'caption';
  return {
    clip,
    track,
    style: { ...baseStyle, ...((isCaption ? track.style : clip.style) || {}) },
    transform: (isCaption ? track.transform : clip.transform) || clip.transform,
  };
}

const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const easeBack = (p: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
};

function typewriterDuration(style: TextStyle, chars: number, duration: number) {
  return Math.min(duration * 0.7, Math.max(style.animDuration, chars * 0.045));
}

/** True while an entrance or exit animation is running, i.e. the item changes every frame. */
export function isAnimating(item: TextItem, localT: number): boolean {
  const { style, clip } = item;
  const kf = item.track.kind !== 'caption' ? clip.keyframes : undefined;
  if (kf && kf.length > 1 && localT >= kf[0].t && localT <= kf[kf.length - 1].t) return true;
  const inDur = style.animIn === 'typewriter' ? typewriterDuration(style, revealLength(itemParagraphs(item).flat().map((t) => t.text)), clip.duration) : style.animDuration;
  if (style.animIn !== 'none' && localT < inDur) return true;
  if (style.animOut !== 'none' && localT > clip.duration - style.animDuration) return true;
  return false;
}

/** Index of the word being spoken at `localT`, or -1 before the first word. */
export function activeWord(words: Word[] | undefined, localT: number): number {
  if (!words?.length) return -1;
  let idx = -1;
  for (let i = 0; i < words.length; i++) if (words[i].t0 <= localT + 1e-4) idx = i;
  return idx;
}

/** A word of a caption: what is drawn, and which timing entries (`clip.words`) it covers. */
interface Token {
  text: string;
  first: number;
  last: number;
}

// A no-break space or a narrow no-break space (a thousands separator) belongs to its word: it is neither collapsed
// nor a place to wrap.
const BREAKING_SPACE = /[^\S\u00A0\u2007\u202F\uFEFF]+/;
const splitWords = (s: string) => s.split(BREAKING_SPACE).filter(Boolean);

/**
 * The words of an item, one array per explicit line (a line break the author typed). A timed caption keeps its line
 * breaks even when its timing splits the words differently ("New York" as one timing entry): every word is mapped to
 * the timing entries its letters belong to. When the text and the timing disagree about the letters, the timing
 * wins and the line breaks survive only if both count the same words.
 */
function itemParagraphs(item: TextItem): Token[][] {
  const { style, clip } = item;
  const up = (s: string) => (style.uppercase ? s.toUpperCase() : s);
  const lines = (clip.text || '').split(/\r\n|\r|\n/).map((l) => splitWords(up(l)));
  const untimed = (l: string[][]) => {
    let n = 0;
    return l.map((line) => line.map((text) => ({ text, first: n, last: n++ })));
  };
  if (!clip.words?.length) return untimed(lines);
  const timed = clip.words.map((w) => up(w.text));
  const letters = (parts: string[]) => parts.join('').replace(new RegExp(BREAKING_SPACE, 'g'), '');
  if (letters(lines.flat()) === letters(timed)) {
    // the timing entry of every letter, in reading order
    const entryOf = timed.flatMap((t, i) => Array.from({ length: letters([t]).length }, () => i));
    let at = 0;
    return lines.map((line) =>
      line.map((text) => {
        const token = { text, first: entryOf[at], last: entryOf[at + text.length - 1] };
        at += text.length;
        return token;
      }),
    );
  }
  if (lines.flat().length !== timed.length) return [timed.flatMap((t, i) => splitWords(t).map((text) => ({ text, first: i, last: i })))];
  let at = 0;
  return lines.map((line) => line.map(() => ({ text: timed[at], first: at, last: at++ })));
}

/** One drawable stretch of a word, placed on its line. */
interface Placed {
  text: string;
  dir: Dir;
  x: number;
  w: number;
  /** Index of the word in the item's flat word list, and the timing entries it covers (`clip.words`). */
  index: number;
  first: number;
  last: number;
  /** Where in the word the piece starts. */
  start: number;
  line: number;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draw one text item at clip-local time `localT`. Returns its box in frame pixels. */
export function drawTextItem(ctx: Ctx, item: TextItem, W: number, H: number, localT: number): Box {
  const { style, clip } = item;
  // a title can be animated with keyframes; captions share one fixed position per track
  const transform = item.track.kind !== 'caption' && clip.keyframes?.length ? transformAt(clip, localT) : item.transform;
  const k = (Math.min(W, H) / 1080) * transform.scale;
  const fontPx = Math.max(4, style.fontSize * k);
  const paragraphs = itemParagraphs(item);
  const allWords = paragraphs.flat().map((t) => t.text);
  // Each explicit line has its own base direction (first strong character); automatic wraps inherit it.
  const dirs = lineDirections(paragraphs.map((p) => p.map((t) => t.text).join(' ')));

  ctx.save();
  ctx.font = `${style.fontWeight} ${fontPx}px "${style.fontFamily}", "Assistant", sans-serif`;
  ctx.textBaseline = 'middle';
  (ctx as any).fontKerning = 'normal';
  const space = ctx.measureText(' ').width;
  const maxW = style.maxWidth * W * Math.max(1, transform.scale);
  const lineH = fontPx * style.lineHeight;

  // Greedy line breaking. The bidi levels are resolved once per explicit line; every wrapped line is a slice of it.
  const lines: { para: number; from: number; to: number }[] = [];
  const resolved = paragraphs.map((para, pi) => resolveWords(para.map((t) => t.text), dirs[pi]));
  paragraphs.forEach((para, pi) => {
    (ctx as any).direction = dirs[pi];
    let from = 0;
    let width = 0;
    para.forEach((token, i) => {
      const w = ctx.measureText(token.text).width;
      if (i > from && width + space + w > maxW) {
        lines.push({ para: pi, from, to: i });
        from = i;
        width = 0;
      }
      width += (i > from ? space : 0) + w;
    });
    lines.push({ para: pi, from, to: para.length });
  });

  // Visual ordering of each line (bidi runs cut at word boundaries), measured piece by piece.
  const firstOfPara = paragraphs.map((_, pi) => paragraphs.slice(0, pi).reduce((n, p) => n + p.length, 0));
  const measured = lines.map((line) => {
    const pieces = visualPieces(resolved[line.para], line.from, line.to).map((p) => {
      (ctx as any).direction = p.dir;
      return { ...p, w: p.word < 0 ? space : ctx.measureText(p.text).width };
    });
    return { line, pieces, width: pieces.reduce((n, p) => n + p.w, 0) };
  });
  const blockW = Math.max(1, ...measured.map((l) => l.width));
  const blockH = lines.length * lineH;
  const placed: Placed[] = [];
  measured.forEach(({ line, pieces, width }, li) => {
    const align = style.align;
    let x = align === 'center' ? -width / 2 : align === 'left' ? -blockW / 2 : blockW / 2 - width;
    for (const p of pieces) {
      if (p.word >= 0) {
        const token = paragraphs[line.para][p.word];
        placed.push({ text: p.text, dir: p.dir, x, w: p.w, index: firstOfPara[line.para] + p.word, first: token.first, last: token.last, start: p.start, line: li });
      }
      x += p.w;
    }
  });

  // Entrance / exit animation.
  const chars = revealLength(allWords);
  let alpha = transform.opacity;
  let scale = 1;
  let dy = 0;
  let visibleChars = Infinity;
  const dur = Math.max(0.01, style.animDuration);
  if (style.animIn !== 'none') {
    const p = clamp(localT / dur, 0, 1);
    if (style.animIn === 'fade') alpha *= p;
    if (style.animIn === 'pop') {
      scale *= Math.max(0.01, easeBack(p));
      alpha *= clamp(p * 3, 0, 1);
    }
    if (style.animIn === 'slide-up') {
      dy += (1 - easeOut(p)) * fontPx * 1.1;
      alpha *= clamp(p * 2, 0, 1);
    }
    if (style.animIn === 'typewriter') visibleChars = Math.floor((localT / typewriterDuration(style, chars, clip.duration)) * chars + 1e-6);
  }
  if (style.animOut !== 'none') {
    const p = clamp((clip.duration - localT) / dur, 0, 1);
    alpha *= p;
    if (style.animOut === 'pop') scale *= 0.6 + 0.4 * p;
    if (style.animOut === 'slide-up') dy -= (1 - easeOut(p)) * fontPx * 0.8;
  }

  const cx = transform.x * W;
  const cy = transform.y * H;
  const padX = style.bgColor ? style.bgPadX * k : 0;
  const padY = style.bgColor ? style.bgPadY * k : 0;
  ctx.translate(cx, cy + dy);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.globalAlpha = clamp(alpha, 0, 1);

  const shadow = (on: boolean) => {
    ctx.shadowColor = on ? style.shadowColor : 'transparent';
    ctx.shadowBlur = on ? style.shadowBlur * k : 0;
    ctx.shadowOffsetY = on ? style.shadowY * k : 0;
  };
  const hasShadow = style.shadowBlur > 0 || style.shadowY !== 0;
  if (style.bgColor) {
    shadow(hasShadow);
    ctx.fillStyle = style.bgColor;
    roundRect(ctx, -blockW / 2 - padX, -blockH / 2 - padY, blockW + 2 * padX, blockH + 2 * padY, style.bgRadius * k);
    ctx.fill();
    shadow(false);
  }

  const active = activeWord(clip.words, localT);
  const spoken = (w: Placed) => w.first <= active && active <= w.last;
  let fill: string | CanvasGradient = style.color;
  if (style.gradient?.length) {
    const g = ctx.createLinearGradient(-blockW / 2, 0, blockW / 2, 0);
    style.gradient.forEach((c, i) => g.addColorStop(i / Math.max(1, style.gradient!.length - 1), c));
    fill = g;
  }
  ctx.lineJoin = 'round';
  ctx.lineWidth = style.strokeWidth * k;
  ctx.strokeStyle = style.strokeColor;

  // The typewriter types graphemes in reading order; a piece shows the part of its word that has been typed.
  const cuts = Number.isFinite(visibleChars) ? revealCuts(allWords, visibleChars) : null;
  const drawn = placed.flatMap((w) => {
    if (style.highlight === 'reveal' && clip.words?.length && w.first > active) return [];
    const text = cuts ? w.text.slice(0, clamp(cuts[w.index] - w.start, 0, w.text.length)) : w.text;
    return text ? [{ w, text }] : [];
  });
  // The box behind the spoken word spans all of its pieces that sit next to each other on a line.
  const boxes: { x0: number; x1: number; line: number }[] = [];
  if (style.highlight === 'box') {
    for (const { w } of drawn) {
      if (!spoken(w)) continue;
      const prev = boxes[boxes.length - 1];
      if (prev && prev.line === w.line && Math.abs(prev.x1 - w.x) < 1e-6) prev.x1 = w.x + w.w;
      else boxes.push({ x0: w.x, x1: w.x + w.w, line: w.line });
    }
  }
  ctx.fillStyle = style.highlightColor;
  const px = fontPx * 0.16;
  for (const b of boxes) {
    roundRect(ctx, b.x0 - px, -blockH / 2 + b.line * lineH + fontPx * 0.04, b.x1 - b.x0 + 2 * px, lineH - fontPx * 0.08, fontPx * 0.2);
    ctx.fill();
  }

  // Every piece is drawn with its own resolved direction, so the canvas never reorders or mirrors it a second time.
  for (const pass of ['stroke', 'fill'] as const) {
    for (const { w, text } of drawn) {
      const y = -blockH / 2 + w.line * lineH + lineH / 2;
      const x = w.dir === 'rtl' ? w.x + w.w : w.x;
      (ctx as any).direction = w.dir;
      ctx.textAlign = w.dir === 'rtl' ? 'right' : 'left';
      const isActive = spoken(w) && style.highlight !== 'none' && style.highlight !== 'reveal';
      if (pass === 'stroke') {
        if (style.strokeWidth > 0) {
          shadow(hasShadow && !style.bgColor);
          ctx.strokeText(text, x, y);
          shadow(false);
        }
      } else {
        shadow(hasShadow && !style.bgColor && style.strokeWidth <= 0 && !(isActive && style.highlight === 'box'));
        ctx.fillStyle = isActive ? style.highlightTextColor : fill;
        ctx.fillText(text, x, y);
        shadow(false);
      }
    }
  }
  ctx.restore();
  return { cx, cy, w: blockW + 2 * padX, h: blockH + 2 * padY, rotation: transform.rotation };
}

/** Text and caption clips visible at time `t`, bottom layer first. */
export function itemsAt(p: Project, t: number): TextItem[] {
  const out: TextItem[] = [];
  for (let i = p.tracks.length - 1; i >= 0; i--) {
    const track = p.tracks[i];
    if (track.hidden || (track.kind !== 'text' && track.kind !== 'caption')) continue;
    for (const clip of track.clips) if (t >= clip.start && t < clipEnd(clip)) out.push(resolveItem(track, clip));
  }
  return out;
}

/**
 * The text tracks grouped by where they sit among the video layers. `below` is the index of the video track the band
 * goes under (-1: above every video layer, the usual case). A title placed under a video layer, such as text behind
 * a person whose background was removed, makes its own band. The preview and the export both draw text this way.
 */
export function textBands(p: Project): { below: number; ids: Set<string> }[] {
  const bands: { below: number; ids: Set<string> }[] = [];
  let ids = new Set<string>();
  for (let ti = p.tracks.length - 1; ti >= 0; ti--) {
    const t = p.tracks[ti];
    if ((t.kind === 'text' || t.kind === 'caption') && !t.hidden && t.clips.length) ids.add(t.id);
    else if (t.kind === 'video' && !t.hidden && t.clips.length && ids.size) (bands.push({ below: ti, ids }), (ids = new Set()));
  }
  if (ids.size) bands.push({ below: -1, ids });
  return bands;
}

/** Draw the text layer (or one band of it: `only` the given tracks) for time `t` onto a cleared canvas. Returns the box of each clip. */
export function drawOverlay(ctx: Ctx, p: Project, t: number, only?: Set<string>): Map<string, Box> {
  const boxes = new Map<string, Box>();
  ctx.clearRect(0, 0, p.width, p.height);
  for (const item of itemsAt(p, t)) if (!only || only.has(item.track.id)) boxes.set(item.clip.id, drawTextItem(ctx, item, p.width, p.height, t - item.clip.start));
  return boxes;
}

export interface OverlaySegment {
  /** First frame and number of frames this picture stays on screen. */
  frame: number;
  frames: number;
  /** Time to render the picture at. */
  t: number;
  empty: boolean;
}

/** Split the text layer into runs of frames that look identical, so the exporter renders each picture once. */
export function overlaySegments(p: Project, totalFrames?: number): OverlaySegment[] {
  const fps = p.fps;
  const F = totalFrames ?? Math.ceil(projectDuration(p) * fps - 1e-6);
  const keys: string[] = new Array(F).fill('');
  for (const track of p.tracks) {
    if (track.hidden || (track.kind !== 'text' && track.kind !== 'caption')) continue;
    for (const clip of track.clips) {
      const item = resolveItem(track, clip);
      const a = Math.max(0, Math.ceil(clip.start * fps - 0.5 - 1e-6));
      const b = Math.min(F, Math.ceil(clipEnd(clip) * fps - 0.5 - 1e-6));
      const timed = item.style.highlight !== 'none' && clip.words?.length;
      for (let f = a; f < b; f++) {
        const local = (f + 0.5) / fps - clip.start;
        keys[f] += `|${clip.id}:${timed ? activeWord(clip.words, local) : ''}${isAnimating(item, local) ? ':f' + f : ''}`;
      }
    }
  }
  const segs: OverlaySegment[] = [];
  for (let f = 0; f < F; f++) {
    const last = segs[segs.length - 1];
    if (last && keys[f] === keys[f - 1]) last.frames++;
    else segs.push({ frame: f, frames: 1, t: (f + 0.5) / fps, empty: keys[f] === '' });
  }
  return segs;
}
