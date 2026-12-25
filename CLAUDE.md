# Agent Instructions

This file provides guidance to AI coding agents working in this repository
(Claude Code, Codex, and Cursor). `AGENTS.md` at the repo root and
`.cursor/AGENTS.md` are symlinks to this file.

## Project Overview

A web app for learning Korean from podcasts, for Traditional Chinese
speakers. It has two halves:

- `backend/` -- Python (FastAPI + uvicorn) service. It owns the work that
  cannot run in a browser, for example fetching podcast feeds and audio,
  transcription, and Korean text analysis.
- `frontend/` -- React 19 + TypeScript + Vite + Tailwind CSS v4 single-page
  app. The UI is in Traditional Chinese.

The user submits a YouTube link. The backend gets the Korean transcript
(uploaded subtitles, or local Whisper when there are none), then runs Claude
Code (`claude -p`) to translate it and to explain its vocabulary and grammar.
The frontend has a study mode (lists) and a watch mode (subtitles drawn over
the embedded player, with clickable words). `plan.md` holds the system design
and the open decisions.

## Build, Test, Lint

All workflows are driven through `make` from the repo root. The Makefile sets
`PYTHONPATH=backend` so the in-tree `podcast_learner` package imports without
installation.

**Install**

- `make install` -- both halves (`make pyinstall` + `make npminstall`).
- `make pyinstall` -- `pip install -e "backend[dev]"`. Add the local Whisper
  runner with `make pyinstall PYEXTRAS=dev,whisper`.
- The Makefile uses the Python in `.venv/` when it exists (`bin/python`, or
  `Scripts/python.exe` on Windows), else `python3` (`python` on Windows).
- `make screen-remote SCREEN_SSH=host` -- prepare the GPU of an SSH host to
  read the subtitles in the picture.
- `make npminstall` -- `npm install` in `frontend/`.

**Run**

- `make run` -- backend and frontend together. Ctrl-C stops both.
  On Windows, make runs recipes with cmd.exe, so this target runs
  `scripts/run.py` there instead of shell job control. Keep the other
  user-facing recipes free of shell syntax for the same reason.
- `make autostart` / `make autostart-off` -- start the app at login
  (`scripts/autostart.py`: launchd on macOS, the Startup folder on Windows).
- `make serve` -- backend dev server at `http://127.0.0.1:8000` with reload.
  The ASGI app is `BACKEND_APP` (default `podcast_learner.app:app`).
- `make dev` -- frontend dev server at `http://127.0.0.1:5173/`. Vite proxies
  `/api` to the backend, so the frontend uses relative `/api/...` URLs.
- `make build` -- frontend production build into `frontend/dist/`.

**Test**

- `make test` -- backend pytest + frontend Vitest.
- `make pytest` -- backend tests. `make pytest PYTEST_OPTS="-k name"` forwards
  options verbatim to pytest.
- `make vitest` -- frontend unit tests (`frontend/src/**/*.test.ts(x)`).
- `make e2e` -- Playwright tests in `frontend/e2e/` (port 5174, separate from
  dev).

**Lint** (`make lint` runs all four)

- `make flake8` -- Python style and the 79-char line limit.
- `make checktws` -- reject trailing whitespace in tracked files.
- `make eslint` -- frontend ESLint.
- `make tsc` -- frontend type check (`tsc -b`: app, tests, and config files).

Inside `frontend/`, the `npm run dev|build|lint|test|test:e2e` scripts work
directly as well.

## Architecture

```
backend/
  pyproject.toml        Python package metadata and dependencies
  podcast_learner/      Backend package (FastAPI app, services)
  tests/                pytest suite
frontend/
  src/                  React app (components, hooks, lib, pages, types)
  e2e/                  Playwright tests
  public/               Static assets
```

- HTTP routes are mounted under `/api` (`app.py`).
- `pipeline.py` runs one video at a time on a background thread:
  `youtube.py` (yt-dlp) -> `transcript.py` or `transcribe.py` (mlx-whisper
  on Apple Silicon, faster-whisper elsewhere) -> `screen.py` (subtitles in
  the picture, optional; `remote_screen.py` runs it on the GPU of an SSH
  host) -> `proofread.py`
  -> `analysis.py` (chunks, one `claude.py` call per chunk) -> `store.py`
  (JSON files under `data/`).
- `korean.py` (kiwipiepy) decides which words get a vocabulary entry. The
  dictionary form of a token is the id of its entry, which is how a word in
  a subtitle links to its explanation.
- The pipeline takes its YouTube source, transcriber, and Claude runner as
  arguments. Tests pass fakes (`backend/tests/fakes.py`); they never call
  the network, Whisper, OCR, or Claude.
- `publish.py` commits and pushes each finished video, and `sync` behind
  `POST /api/sync` also pulls, so a Mac and a Windows PC share videos.
- `inbox.py` submits the new videos of a YouTube playlist, so that a phone
  can add videos. Its state (`data/inbox.json`) stays on one computer.
- A folder of videos is only the `folder` name in their `meta.json`. There is
  no list of folders, so there is nothing to merge between computers.
- Colors come from the tokens in `frontend/src/index.css`, which match the
  Haru site in light and dark. Words are green (`leaf`), grammar is `plum`.
- The app runs on macOS and Windows. Every subprocess talks UTF-8
  explicitly: the locale of a Chinese Windows is cp950, which has no
  Hangul.
- Text shown to the user (errors, prompts, UI) is Traditional Chinese.
- In development the two servers run separately (`make serve` and
  `make dev`); Vite proxies `/api` to `BACKEND_URL`
  (default `http://127.0.0.1:8000`).
- Python tests are the default for backend logic. Frontend logic goes in
  plain modules under `src/lib/` so Vitest can test it without rendering.

## Agent Tooling (Claude Code, Codex, and Cursor)

### Claude Code (`.claude/`)

- `settings.json` -- `permissions.allow` whitelists the `make` targets,
  test/lint tools, and read-only git/gh. `permissions.deny` blocks `sudo` and
  `rm -rf` of root/home. `hooks` wires `check-source.sh` on `Write|Edit`.
  `statusLine` runs `statusline.sh`.
- `hooks/check-source.sh` -- PostToolUse on Python files. Reports trailing
  whitespace, a missing modeline, and lines over 79 characters; exits 2 with
  `path:line -- rule -- fix`.
- `skills/python-style-review` -- judgment-call Python review (naming,
  imports, comments, test intent), scoped to `git diff`. Invoke after
  editing `backend/`.
- `skills/codex` -- run the Codex CLI for a second opinion.
- `launch.json` -- `frontend` (`make dev`, port 5173) and `backend`
  (`make serve`, port 8000) launch configurations.

### Codex (`.codex/` and `.agents/`)

- `AGENTS.md` at the repository root is a symlink to `CLAUDE.md`.
- `.agents/skills/` is a symlink to `.claude/skills/`.
- `.codex/config.toml` configures the Codex TUI status line.
- `.codex/hooks.json` wires `PostToolUse` to the shared `check-source.sh`.
- `.codex/hooks/` is a symlink to `.claude/hooks/`.

### Cursor (`.cursor/`)

- `cli.json` -- permissions translated from `.claude/settings.json`
  (`Shell(...)` replaces `Bash(...)`).
- `hooks.json` -- wires the shared `check-source.sh`.
- `hooks/`, `skills/`, `statusline.sh`, `AGENTS.md` -- symlinks into
  `.claude/` and to `CLAUDE.md`.

## Code Style

`STYLE.md` is the canonical source. At a glance:

- **Python**: PEP-8, 79-char hard limit, flake8, modeline at EOF, import
  modules rather than names.
- **TypeScript**: ESLint + strict `tsc`; follow the surrounding code.
- **All source**: UTF-8, Unix LF, no trailing whitespace. Korean text is
  fine in strings, data, and docs; identifiers and comments are English.
- **Comments**: Default to none. Add one only for what the code cannot say.

## Documents

- `plan.md` holds the system design. Update it with every big feature or
  refactoring.
- Update `README.md` for any change that affects users or developers.

## Pull Request Guidelines

- Pushing directly to `main` is allowed. When the user asks to commit or
  push, do it on the current branch, `main` included. Create a branch or a
  pull request only when the user asks for one.
- Never add AI attribution: no `Co-Authored-By:` trailer for an AI agent in a
  commit message, and no "Generated with" line in a pull request body.
- Before pushing, run `make lint` and `make test`, and invoke
  `python-style-review` for changed backend files. Report the actual results;
  never declare the branch clean without running the checks.
- Write the PR subject and body against the real diff. Keep it short and
  accurate.
- Reference related issues ("Related to #12") instead of closing keywords.

## Writing Style for Prose

- Minimize em-dashes. Prefer a comma, a colon, parentheses, or two sentences.
- Write plainly. Short sentences beat long ones.
- Do not hard-wrap GitHub prose (issues, PRs, comments): write one line per
  paragraph. Source files and Markdown in the repo keep their wrap widths.

## Continuous Integration

`.github/workflows/ci.yml` runs two jobs on push and pull request to `main`:
`backend` (flake8, trailing whitespace, pytest) and `frontend` (ESLint, tsc,
Vitest, Playwright, build). Keep each step's `run:` short; move real logic
into a Makefile target or a script.

<!-- vim: set ft=markdown ff=unix fenc=utf8 et sw=2 ts=2 sts=2 tw=79: -->
