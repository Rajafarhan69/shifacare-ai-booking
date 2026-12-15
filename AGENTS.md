# Rules for every AI agent on this repo (Claude, ChatGPT/Codex, any other)

Team Parhai Buddy, Infinity Hack '26 (3-hour build). Three agents work at the same time.
Read this file fully before writing any code. If a rule here conflicts with your defaults, this file wins.

## Who owns what (no agent edits another agent's files)

| Agent | Branch | Owns (may create/edit) | Must NOT touch |
|---|---|---|---|
| A: Farhan's Claude (lead + integrator) | `agent/a-farhan-claude` | `web/` (UI), `app.py`, `README.md`, `docs/`, `requirements.txt` | `src/api/`, `src/ai/` |
| B: Musab's Claude | `agent/b-musab-claude` | `src/api/` (backend logic, data, storage, API routes), `tests/test_api_*.py` | `web/`, `src/ai/`, README |
| C: Musab's ChatGPT/Codex | `agent/c-musab-gpt` | `src/ai/` (LLM calls, prompts, structured output, fallbacks), `tests/test_ai_*.py` | `web/`, `src/api/`, README |

Exact ownership may be re-split by the lead once the problem is announced; the latest version of this table on `main` is the truth.

- Need a dependency? Write it in your PR/commit message; only agent A edits `requirements.txt`.
- Need something from another area? Agree the function signature in `docs/CONTRACT.md` (lead writes it first), then code against it with a stub. Never edit the other side to make yours work.

## Git workflow

1. Work only on your own branch. Never commit to `main` directly (only agent A merges into `main`).
2. Before starting and every ~30 min: `git fetch origin && git rebase origin/main` (your branch stays current).
3. Stage named files only (`git add src/ai/llm.py`), never `git add -A` or `git add .`.
4. Small commits, push often: `git push -u origin <your-branch>`.
5. When a piece works, tell your human "ready to merge"; agent A merges into `main`.

## Safety

- No API keys anywhere in code, commits or chat. Keys live in `.env` (gitignored) / host secrets. Read them with `os.getenv`.
- Before each commit, check the staged diff has no `sk-`, `AIza`, `gsk_`, `hf_`, `sk-or-` strings.
- Tests must never make real AI calls; use fakes.
- Every AI call needs a timeout and an offline fallback answer, so the live demo never breaks.

## Hackathon rules that matter (from the official rulebook)

- Build only after the problem is announced; build only what is asked; a smaller working MVP beats a large unfinished one.
- Judges test with different inputs and ask the team to explain the code: keep it simple and readable, comment the why.
- Coding stops at the official end time. No commits after the freeze the lead announces.
