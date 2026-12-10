// Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './store';

export const AGENT_SETTINGS_FILE = path.join(DATA, 'agent.json');

export function readAgentSettingsFile(): { keys?: { xai?: string } } {
  try {
    return JSON.parse(fs.readFileSync(AGENT_SETTINGS_FILE, 'utf8')) ?? {};
  } catch {
    return {};
  }
}

/** The agent and cloud transcription share one xAI key. */
export function getXaiApiKey(saved?: ReturnType<typeof readAgentSettingsFile>): string {
  return process.env.XAI_API_KEY || (saved ?? readAgentSettingsFile()).keys?.xai || '';
}
