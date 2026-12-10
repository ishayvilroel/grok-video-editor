// Added by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
// SRT export: right-to-left lines carry an RLM so players that guess the direction per cue still get it right.
// The stored caption text is never touched; the marks exist only in the exported file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addCaption, listCaptions, newProject, toSrt } from '../shared/ops';
import type { Project } from '../shared/types';

const RLM = '\u200F';
const LRM = '\u200E';

function srtOf(...texts: string[]): { p: Project; srt: string } {
  const p = newProject('t');
  texts.forEach((t, i) => addCaption(p, i * 3, t, 2));
  return { p, srt: toSrt(p) };
}
const cue = (n: number, from: string, to: string, text: string) => `${n}\n${from} --> ${to}\n${text}\n`;
const first = (text: string) => srtOf(text).srt;

test('LTR cue is byte for byte what it was before', () => {
  assert.equal(first('Hello world'), cue(1, '00:00:00,000', '00:00:02,000', 'Hello world'));
});

test('Hebrew line gets a leading RLM', () => {
  assert.equal(first('שלום עולם'), cue(1, '00:00:00,000', '00:00:02,000', `${RLM}שלום עולם`));
});

test('a line that starts with English is LTR (first strong) and stays unchanged', () => {
  assert.equal(first('Hello שלום'), cue(1, '00:00:00,000', '00:00:02,000', 'Hello שלום'));
});

test('marks are added per line: Hebrew line 1, English line 2', () => {
  assert.equal(first('שלום עולם\nHello world'), cue(1, '00:00:00,000', '00:00:02,000', `${RLM}שלום עולם\nHello world`));
  assert.equal(first('Hello\nשלום'), cue(1, '00:00:00,000', '00:00:02,000', `Hello\n${RLM}שלום`));
});

test('a neutral-only line follows the line before it', () => {
  assert.equal(first('שלום\n...\nHello\n123'), cue(1, '00:00:00,000', '00:00:02,000', `${RLM}שלום\n${RLM}...\nHello\n123`));
});

test('CRLF cues keep their line breaks and get marks per line', () => {
  assert.equal(first('שלום\r\nHello'), cue(1, '00:00:00,000', '00:00:02,000', `${RLM}שלום\r\nHello`));
  assert.equal(first('Hello\r\nWorld'), cue(1, '00:00:00,000', '00:00:02,000', 'Hello\r\nWorld'));
});

test('final punctuation after English in a Hebrew line is pinned with a trailing RLM', () => {
  assert.equal(first('שלום world!'), cue(1, '00:00:00,000', '00:00:02,000', `${RLM}שלום world!${RLM}`));
  assert.equal(first('שלום (hello)'), cue(1, '00:00:00,000', '00:00:02,000', `${RLM}שלום (hello)${RLM}`));
});

test('no trailing mark when the line already ends right', () => {
  for (const t of ['שלום עולם!', 'שלום world', 'שלום 12.', 'שלום.']) {
    assert.equal(first(t), cue(1, '00:00:00,000', '00:00:02,000', `${RLM}${t}`), t);
  }
});

test('existing marks are respected and never doubled', () => {
  assert.equal(first(`${RLM}שלום`), cue(1, '00:00:00,000', '00:00:02,000', `${RLM}שלום`));
  assert.equal(first(`${LRM}שלום`), cue(1, '00:00:00,000', '00:00:02,000', `${LRM}שלום`));
  assert.equal(first(`${RLM}שלום world!${RLM}`), cue(1, '00:00:00,000', '00:00:02,000', `${RLM}שלום world!${RLM}`));
  assert.equal(first(`שלום world!${RLM}`), cue(1, '00:00:00,000', '00:00:02,000', `${RLM}שלום world!${RLM}`));
});

test('exporting twice gives the same file and leaves the captions alone', () => {
  const { p, srt } = srtOf('שלום world!', 'Hello', 'עולם\nHello');
  const before = JSON.stringify(p);
  assert.equal(toSrt(p), srt);
  assert.equal(JSON.stringify(p), before);
  assert.deepEqual(listCaptions(p).map((c) => c.text), ['שלום world!', 'Hello', 'עולם\nHello']);
});

test('numbering and timestamps are unchanged', () => {
  const p = newProject('t');
  addCaption(p, 3661.5, 'עולם', 2);
  addCaption(p, 1, 'Hello', 2);
  addCaption(p, 5, 'שלום', 1.25);
  assert.equal(
    toSrt(p),
    [cue(1, '00:00:01,000', '00:00:03,000', 'Hello'), cue(2, '00:00:05,000', '00:00:06,250', `${RLM}שלום`), cue(3, '01:01:01,500', '01:01:03,500', `${RLM}עולם`)].join('\n'),
  );
});

const T = ['00:00:00,000', '00:00:02,000'] as const;
const one = (text: string) => cue(1, ...T, text);

test('a blank line inside an RTL cue carries an RLM so it is not read as the end of the cue (CRLF too)', () => {
  assert.equal(first('שלום\n\nעולם'), one(`${RLM}שלום\n${RLM}\n${RLM}עולם`));
  assert.equal(first('שלום\r\n\r\nעולם'), one(`${RLM}שלום\r\n${RLM}\r\n${RLM}עולם`));
  assert.equal(first('שלום\n'), one(`${RLM}שלום\n${RLM}`));
  // after an English line the blank line is left to right and untouched
  assert.equal(first('Hello\r\n\r\nשלום'), one(`Hello\r\n\r\n${RLM}שלום`));
  assert.equal(first('Hello\n\nworld'), one('Hello\n\nworld'));
});

test('a flag is English (regional indicators are left-to-right letters), so a line that starts with one stays LTR', () => {
  assert.equal(first('🇮🇱 שלום'), one('🇮🇱 שלום'));
  assert.equal(first('שלום abc🇮🇱'), one(`${RLM}שלום abc🇮🇱`));
});

test('other emoji do not decide the direction', () => {
  assert.equal(first('😀 שלום'), one(`${RLM}😀 שלום`));
});

test('no trailing RLM after an emoji or after a % that belongs to a number', () => {
  for (const t of ['שלום abc 😀', 'שלום abc 12.5%', 'שלום 12.5%', 'שלום abc 👨‍👩‍👧', 'שלום abc 12%']) {
    assert.equal(first(t), one(`${RLM}${t}`), t);
  }
});

test('trailing RLM only after punctuation that would otherwise jump to the wrong side', () => {
  for (const t of ['שלום abc 12.', 'שלום abc 😀!', 'שלום world!', 'שלום (hello)', 'שלום abc?']) {
    assert.equal(first(t), one(`${RLM}${t}${RLM}`), t);
  }
});

test('a line that ends in Hebrew needs no trailing RLM', () => {
  assert.equal(first('abc שלום!'), one('abc שלום!'));
  assert.equal(first('שלום abc שלום.'), one(`${RLM}שלום abc שלום.`));
});
