# Rules for every AI agent on this repo (Claude, ChatGPT/Codex, any other)

Project: **ShifaCare AI Booking Assistant**, team Parhai Buddy, Infinity Hack '26 (3-hour build).
Three agents work at the same time on separate branches. Read this file and `docs/CONTRACT.md` before writing code.
If a rule here conflicts with your defaults, this file wins.

Stack: Next.js (App Router, TypeScript) on Vercel, Postgres (Neon) via `postgres`, PGlite locally/tests, vitest.
All npm packages are already installed. Do NOT edit `package.json` / `package-lock.json`; if you truly need a package, tell your human and agent A adds it.

## Who owns what (never edit another agent's files)

| Agent | Branch | Owns (may create/edit) |
|---|---|---|
| A: Farhan's Claude (lead + integrator) | `agent/a-farhan-claude` | `app/**`, `components/**`, `lib/auth/**`, `lib/chat/**`, `lib/types.ts`, `lib/config.ts`, `public/**`, `package.json`, `README.md`, `docs/**`, root config files |
| B: Musab's Claude | `agent/b-musab-claude` | `lib/clinic/**`, `tests/clinic/**` |
| C: Musab's ChatGPT/Codex | `agent/c-musab-gpt` | `lib/ai/**`, `tests/ai/**` |

- Code against the signatures in `docs/CONTRACT.md` exactly (names, inputs, outputs). If you think the contract is wrong, tell your human; agent A changes it.
- B and C must not import each other's modules. A joins them in `lib/chat/`.

## Git workflow

1. Work only on your own branch. Only agent A merges into `main`.
2. At start and every ~30 min: `git fetch origin && git rebase origin/main`.
3. Stage named files only (`git add lib/ai/dates.ts`), never `git add -A` / `git add .`.
4. Small commits, push often: `git push -u origin <your-branch>`. First push within 30 minutes.
5. When a piece works and its tests pass (`npx vitest run tests/<yours>`), tell your human "ready to merge".

## Safety

- No API keys or database URLs anywhere in code, commits or chat. Read them with `process.env`. `.env*` is gitignored.
- Before each commit, check the staged diff has no real keys (`AIza…`, `gsk_…`, `sk-or-…`, `postgres://…@`).
- Tests never make real AI or network calls.
- "Today" is always `CLINIC_TODAY` from `lib/config.ts` (2026-12-15, Tuesday). Never use `new Date()` for clinic logic.

## Challenge rules that decide marks

- The AI only understands the request. Availability, double-booking prevention and saving are done by code + DB.
- Never change anything before the patient confirms. Never double-book. Never book outside hours. Never show one patient's data to another.
- Judges test with different wording, patients, days and times. Never hard-code answers to the examples.
- Simple, readable code with short "why" comments: judges ask the team to explain it.
- Coding stops at the official end time.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
