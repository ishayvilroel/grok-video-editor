// Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const exempt = new Set(['LICENSE', 'TRADEMARK.md']);
const textExcludedDirs = new Set(['.git', 'node_modules', 'data']);
const walkExcludedDirs = new Set(['.git', 'node_modules', 'dist']);

function walkFiles(directory = ''): string[] {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const file = directory ? `${directory}/${entry.name}` : entry.name;
    if (!entry.isDirectory()) return [file];
    return walkExcludedDirs.has(entry.name) ? [] : walkFiles(file);
  });
}

function repositoryFiles(): string[] {
  const options = { cwd: root, encoding: 'utf8' } as const;
  const git = spawnSync('git', ['rev-parse', '--show-prefix'], options);
  if (git.status !== 0 || git.stdout.trim()) return walkFiles().sort();

  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], options);
  return [...new Set(files.split('\0').filter(Boolean))].sort();
}

const files = repositoryFiles();

// Spell the query in parts so this test is itself scanned.
const prefix = 'yu' + 'v';
const upper = prefix.toUpperCase();
const upstream = new RegExp(prefix, 'i');
const author = 'Yu' + 'val Avidani';
const credit = `based on ${upper}.AI Studio by ${author}`;
const upstreamUrl = `https://github.com/hoodini/${prefix}-studio`;
const allowedLines = new Map([
  ['README.md', [`[${credit}](${upstreamUrl})`]],
  ['src/components/About.tsx', [`            <a className="link-btn" href="${upstreamUrl}" target="_blank" rel="noreferrer">${credit}</a>`]],
  ['CHANGES.md', [`Grok Video Studio is a modified version of [${upper}.AI Studio by ${author}](${upstreamUrl}) at \`1a7ce54\`.`]],
  ['package.json', [`  "author": "${author}",`]],
  ['docs/BRANDING-ALLOWLIST.md', [
    `| \`README.md\` | The linked credit “${credit}” to \`${upstreamUrl}\` |`,
    `| \`package.json\` | The original author field, “${author}” |`,
  ]],
]);
const pixelFormatLines = new Map([
  ['docs/AI_INSTALL_PROMPT.md', 1],
  ['docs/ARCHITECTURE.md', 1],
  ['docs/BRANDING-ALLOWLIST.md', 5],
  ['server/export.ts', 10],
  ['server/matte.py', 2],
  ['server/media.ts', 2],
]);
const pixelFormats = new RegExp(`\\b${prefix}(?:420p|a(?:420p|444p)?)\\b`, 'g');

test('the repository contains only allowlisted upstream branding and pixel format names', () => {
  const unexpected: string[] = [];

  for (const file of files) {
    const segments = file.split('/');
    const name = segments.pop()!;
    if (exempt.has(file) || segments.some((segment) => textExcludedDirs.has(segment))) continue;
    if (name !== '.env.example' && /^\.env(?:\.|$)/.test(name)) continue;

    const path = join(root, file);
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) continue;
    const content = readFileSync(path, 'utf8');
    if (content.includes('\0')) continue;

    const exact = new Set(allowedLines.get(file));
    let pixelLinesLeft = pixelFormatLines.get(file) ?? 0;
    for (const [index, line] of content.split(/\r?\n/).entries()) {
      if (!upstream.test(line) || exact.delete(line)) continue;
      if (pixelLinesLeft > 0 && !upstream.test(line.replace(pixelFormats, ''))) {
        pixelLinesLeft--;
        continue;
      }
      unexpected.push(`${file}:${index + 1}`);
    }
  }

  assert.deepEqual(unexpected, [], 'Unexpected upstream brand references. See docs/BRANDING-ALLOWLIST.md.');
});

test('the repository contains only the five brand media files', () => {
  const mediaExtension = /\.(?:gif|png|jpe?g|svg|webp|ico|mp4|webm|mov)$/i;
  const brandDirectory = 'public/brand';
  const entries = readdirSync(join(root, brandDirectory), { withFileTypes: true });
  assert.deepEqual(
    entries.map((entry) => entry.name).sort(),
    ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'mark.svg', 'wordmark.svg'],
    'Unexpected contents in public/brand/',
  );
  assert.ok(entries.every((entry) => entry.isFile()), 'Brand media must be regular files');
  assert.deepEqual(
    files.filter((file) => mediaExtension.test(file) && !file.startsWith(`${brandDirectory}/`)),
    [],
    'Media outside public/brand/',
  );
});

test('documentation does not refer to removed snapshot files or private workspace paths', () => {
  const removed = /\b(?:CLA\.md|CHANGELOG\.md|demo\.gif|demo\.mp4|banner\.jpg|social-preview|docs\/(?:screenshots|assets)|mark-(?:1024|128)|public\/home|films\/engine\.js)\b/i;
  const omissionNotices = [
    'Upstream history, the upstream `CLA.md`, and the upstream `CHANGELOG.md` are not included.',
    'The upstream `CLA.md` is not included in this snapshot.',
  ];
  const unexpected: string[] = [];

  for (const file of files) {
    if (!/^(?:[^/]+\.md$|docs\/.*\.md$|\.cursor\/.*\.md$|\.github\/)/i.test(file)) continue;
    const path = join(root, file);
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) continue;
    let content = readFileSync(path, 'utf8');
    if (file === 'CHANGES.md') {
      for (const notice of omissionNotices) content = content.replace(notice, '');
    }
    for (const [index, line] of content.split(/\r?\n/).entries()) {
      if (removed.test(line) || (file === 'CHANGES.md' && line.includes('/workspace/'))) {
        unexpected.push(`${file}:${index + 1}`);
      }
    }
  }

  assert.deepEqual(unexpected, [], 'Unexpected snapshot file references');
});

test('package scripts point to existing local scripts', () => {
  const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
  for (const [name, command] of Object.entries(scripts)) {
    for (const [file] of command.matchAll(/\bscripts\/[\w./-]+\.(?:mjs|ts)\b/g)) {
      assert.ok(lstatSync(join(root, file), { throwIfNoEntry: false })?.isFile(), `npm script "${name}" references missing ${file}`);
    }
  }
});

test('the editor declares the new play mark as its sole favicon', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const favicons = (html.match(/<link\b[^>]*>/gi) ?? []).filter((link) =>
    /\srel\s*=\s*(?:"(?:shortcut )?icon"|'(?:shortcut )?icon'|icon)(?=\s|\/?>)/i.test(link),
  );
  assert.equal(favicons.length, 1);
  assert.match(favicons[0], /\shref="\/brand\/mark\.svg"/);
});
