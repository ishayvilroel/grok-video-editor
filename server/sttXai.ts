// Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
import type { Word } from '../shared/types';

export const XAI_STT_MODEL = 'grok-voice-transcribe-2.0';
export const XAI_STT_HEBREW_ERROR = 'xAI does not list Hebrew; use the local ivrit.ai engine.';

interface XaiTranscribeOptions {
  audio: Blob | Uint8Array;
  filename: string;
  apiKey: string;
  lang: 'he' | 'en' | 'auto';
  verbatim?: boolean;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

function statusError(status: number): Error {
  switch (status) {
    case 400: return new Error('xAI rejected the request (400). Check the audio format and language.');
    case 401: return new Error('xAI authentication failed (401). Check the xAI API key.');
    case 403: return new Error('xAI denied the request (403). Check access to speech-to-text.');
    case 413: return new Error('xAI rejected the upload (413). The audio file is too large.');
    case 429: return new Error('xAI rejected the request (429). Try again after the rate limit resets.');
    default:
      if (status >= 500) return new Error(`xAI speech-to-text (${status}) is temporarily unavailable.`);
      return new Error(`xAI speech-to-text failed (${status}).`);
  }
}

function networkError(error: unknown, signal: AbortSignal): Error {
  const reason = signal.aborted ? signal.reason : error;
  if (reason?.name === 'TimeoutError' || reason?.cause?.code === 'UND_ERR_CONNECT_TIMEOUT') return new Error('xAI transcription timed out.');
  if (signal.aborted || reason?.name === 'AbortError') return new Error('xAI transcription was canceled.');
  return new Error('Could not reach xAI speech-to-text. Check the internet connection.');
}

export async function xaiTranscribe(opts: XaiTranscribeOptions): Promise<{ language: string; words: Word[] }> {
  if (opts.lang === 'he') throw new Error(XAI_STT_HEBREW_ERROR);
  const form = new FormData();
  form.append('model', XAI_STT_MODEL);
  if (opts.lang !== 'auto') form.append('language', opts.lang);
  if (opts.verbatim) form.append('filler_words', 'true');
  const audio = opts.audio instanceof Blob ? opts.audio : new Blob([new Uint8Array(opts.audio)]);
  form.append('file', audio, opts.filename);

  const timeout = AbortSignal.timeout(120_000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  const fetchImpl = opts.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl('https://api.x.ai/v1/stt', {
      method: 'POST',
      headers: { authorization: `Bearer ${opts.apiKey}` },
      body: form,
      signal,
    });
  } catch (error) {
    throw networkError(error, signal);
  }
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw statusError(response.status);
  }

  const body = await response.text().catch((error: unknown) => { throw networkError(error, signal); });
  let data: { text?: unknown; words?: unknown; language?: unknown } | null;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error('xAI returned invalid JSON.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('xAI returned an invalid transcription response.');

  const hasText = typeof data.text === 'string' && !!data.text.trim();
  const tokens: ({ text?: unknown; start?: unknown; end?: unknown } | null)[] = Array.isArray(data.words) ? data.words : [];
  const words: Word[] = [];
  for (const token of tokens) {
    if (typeof token?.text !== 'string') continue;
    const text = token.text.trim();
    if (!text) continue;
    const { start, end } = token;
    if (typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) {
      throw new Error('xAI returned invalid word timestamps.');
    }
    words.push({ text, t0: start, t1: end });
  }
  if (!words.length && hasText) throw new Error('xAI returned no word timestamps.');
  words.sort((a, b) => a.t0 - b.t0);
  const language = typeof data.language === 'string' && data.language.trim() ? data.language.trim() : opts.lang;
  return { language, words };
}
