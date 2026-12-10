<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# CI, dependencies and change record

## Sub-features

CI checks build and types, tests, dependency audit, tracked-file safety and Gitleaks for all Git refs and the checkout. The fork disables the upstream CLA workflow while retaining its text. Dependency overrides resolve patched `cross-spawn` and `ws`. The dated changes record identifies upstream, implementers and the modified-file notices.

## How to get to it (user POV)

Open the repository's Actions tab to inspect CI. In a checkout, read the changes record and the workflow. [Changes](../../../../CHANGES.md), [CI workflow](../../../../.github/workflows/ci.yml)

## Driving it with npm and Git

Preconditions: Use a checkout with dependencies installed and full Git history. The npm audit command contacts the package registry. Keep AI providers out of this run.

```bash
npm run typecheck
npm run build
npm test
npm run test:diff
npm run test:edit
npm audit --audit-level=high
git ls-files | rg '^(data/|\.env)'
npm ls cross-spawn ws
```

Expect each npm command to exit 0 and the Git output to list only `.env.example`. The tracking guard in CI also handles nested directories and filenames with newlines. The workflow downloads the pinned release archive, checks it against the embedded SHA-256 and fails if either Gitleaks scan finds a secret. To reproduce the scans with the checksum-verified binary in a clean checkout, run:

```bash
gitleaks git . --log-opts="--all" --redact --no-banner
gitleaks dir . --redact --no-banner
```

## Gotchas

Use a clean checkout for the directory scan to exclude unrelated local artifacts. The CI action tags are listed as a pinning follow-up in the changes record. Keep evidence outside the Git worktree.
