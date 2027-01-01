# Korean Podcast Learner (韓語 Podcast 學習)

A web app for learning Korean from podcasts, built for Traditional Chinese
speakers. It has a Python backend and a React frontend. The UI and every
explanation are in Taiwanese Traditional Chinese.

## What It Does

Paste the link of a Korean YouTube video. The backend then:

1. Gets the Korean transcript. It uses the uploaded Korean subtitles when
   the video has them. Otherwise it downloads the audio and transcribes it on
   your computer with Whisper (MLX on a Mac with Apple Silicon,
   faster-whisper on Windows). Claude then corrects the clear recognition
   errors of the Whisper transcript. It compares each part with YouTube's
   automatic Korean captions and with uploaded subtitles in another
   language (English, Japanese, or Chinese first), when the video has them.
   Many Korean videos draw their subtitles into the picture instead. With
   the `screen` extra, the backend reads them: when they show every line,
   they become the transcript and Whisper fills the gaps, else (effect
   captions of a variety show) they only help to correct it.
2. Translates every line to Traditional Chinese with Claude Code
   (`claude -p`).
3. Lists the vocabulary (pronunciation, the hanja of Sino-Korean words,
   meaning, usage, example, TOPIK level) and the grammar patterns
   (explanation, how to connect, examples), also with Claude Code.

Some videos cannot be played on other sites, because the owner turned
embedding off. The app tells you so when you paste the link, before it does
any work, and offers a button to download the video to your computer. It then
plays the local file with the same subtitles. The watch page offers the same
button when the YouTube player reports an error. A downloaded file stays in
`data/videos/<id>/video.mp4` until you delete the video in the app. Download
only videos that you are allowed to keep a copy of.

Videos can be sorted into **folders** (資料夾). They are in a sidebar on a
computer and in a row above the list on a phone. Drag a video onto a
folder to move it, or onto **＋ 新資料夾** to make one, which can take several
videos at once. The menu under a video does the same without a mouse.
The open folder can take more videos, be renamed, or be removed. Removing a folder keeps
its videos. A folder is a name in the `meta.json` of its videos, so it is
pushed and synced with them. The hosted copy can filter by folder but not
change one. The top of the page offers to go on with the last video played
in that browser.

A video that is queued or being analyzed can be cancelled with **取消分析**
(cancel), on its card or on its page. A step that is already running, such
as the speech recognition, still finishes before the next video starts.

**常見單字**, at the top of the list, shows the words that appear in two or
more videos, those of the most videos first, with links to each place.

**又忘了** on a word or grammar card counts how often you met it again and could
not remember it. Each tap adds one, **復原** takes the last tap back, and
**星號卡片** can put the cards you forgot most on top. The count syncs with
the stars.

The star on a word or grammar card keeps it in **星號卡片** (starred cards),
which gathers the cards of all videos. A card that other videos use too says
so, with links to each place. Grammar matches when its pattern is written
the same, apart from spaces. The cards can be sorted by when they got their
star, by how often they appear, by level, or by how often you forgot
them, and the browser remembers the choice. The browser keeps the stars; **連接 Haru** on
that page keeps them the same on all devices. Haru asks you to sign in once
for each browser, and gives the site a key that can only read and change the
stars and add cards. Haru asks for confirmation only when this app runs on
your own computer. Changes show on another device when the page is
opened or shown again. **加到 Haru** on that page saves all words or
grammar of the open list at once, and Haru skips those that it has. This
needs Haru 1.35 but no extension.

The page also has the hard sentences (難句) of all videos, by video. Each
plays from its moment in the video, can be removed, and has its own
**＋ Haru** button. They are kept and synced like the stars of the cards.
Sentences, words, and grammar each have a tab, and a menu narrows all three
to one folder or one video.

Sentences and words are also sorted by scene (場景), such as 吃飯點餐,
交通旅行, or 工作, without any work from you. Claude finds the scenes of each
new video, and a word belongs to the scene that uses it most. Words that are
used everywhere are 通用. Grammar has no scenes.

You can then learn in two ways:

- **先學習 (study first):** browse the vocabulary and grammar lists, filter by
  TOPIK level, search, and read the transcript. Each entry links to the
  sentences in the video that use it. After a jump to a sentence,
  **回到剛才的位置** above the video (or the back button of the browser)
  returns to the same place in the list, with its tab, search and filters.
  **我會了** marks a word as known in every video and hides it from the
  list; **隱藏已會** shows it again. The browser keeps the marks, so a phone
  and a computer do not share them.
  A speaker button reads a word or an example sentence aloud with the
  Korean voice of your system (Web Speech API).
- **邊看邊學 (learn while watching):** the video plays with Korean and
  Chinese subtitles drawn over it. Click a word or a grammar tag in the
  subtitle and the video pauses and shows the explanation.
  **循環這句** (or the L key) repeats the current sentence until you
  press it again. The previous and next buttons, a click in the
  transcript, or a jump in the player move the loop to that sentence.
  **每句暫停** (or the P key) pauses at the end of every sentence; press
  play for the next one. The setting is remembered.
  **先聽再看** hides each sentence, in the subtitles and beside the video,
  and pauses at its end. **揭曉這一句** (or the W key) shows it. With
  **中文字幕** on, the Chinese stays in view and only the Korean is hidden,
  so you can try to translate it first. The transcript tab still shows
  everything.
  The star beside a sentence (or the F key) adds it to **難句**, the list
  of sentences that are hard to hear. **只聽難句** plays only those, one
  after another. **星號卡片** lists the hard sentences of all videos.
  A menu sets the playback speed, from 0.5 to 1.25 times. It is remembered.

A **＋ Haru** button stands next to every sentence of the video, word,
grammar pattern, and example sentence. It saves that item as a Haru flashcard with the
explanation that the app already has, as the matching Haru type: a 單字
card with the part of speech, usage, example, and a cloze of the example
when the word appears in it unchanged; a 文法 card with how the pattern
connects and what it means; a 句子 card with the explanations of its words
and patterns, and a link to its moment in the video. The cards are built in
`src/lib/haru.ts`.

Every sentence of the transcript also has a copy button (the Korean text)
and a **GPT** button. **GPT** opens a new chat in your own ChatGPT with a
question about the sentence filled in; you press send. It costs this app
nothing. The question is in `src/lib/ask.ts`.

The button needs no extension, on the hosted copy and on your computer
alike. It saves the card to the Haru account with that key, and the page
stays open.
Haru shows the card the next time it is opened. The first card in a browser
goes to Haru to get the key, comes back, and is then saved. For the copy on
your computer, Haru asks once before it gives the key. This needs Haru 1.35. The code is in `src/lib/haruAccount.ts`.

See `plan.md` for the design.

## Tech Stack

- **Backend:** Python 3.12+, FastAPI, uvicorn, pytest, flake8
- **Transcript:** yt-dlp (subtitles and audio), mlx-whisper on Apple
  Silicon or faster-whisper elsewhere (speech-to-text)
- **Korean analysis:** kiwipiepy (morphemes and dictionary forms), Claude Code
  (translation, vocabulary, grammar)
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7
- **Frontend tests:** Vitest (unit), Playwright (end-to-end)

## Getting Started

### Prerequisites

The app runs on macOS and on Windows.

- Python 3.12 or later
- Node.js 22 or later, with npm
- GNU Make
- Git
- [Claude Code](https://claude.com/claude-code), logged in, with `claude` on
  your `PATH`
- `ffmpeg`, for videos without Korean subtitles and for downloading a video

On a Mac:

```bash
brew install python@3.13 node ffmpeg
```

On Windows, in PowerShell (then open a new PowerShell window, so that the
new commands are found; the commands below work in PowerShell and in Git
Bash):

```powershell
winget install Python.Python.3.13 OpenJS.NodeJS.LTS Git.Git Gyan.FFmpeg ezwinports.make
```

On Windows, Whisper runs on an NVIDIA GPU when the CUDA 12 libraries are
there and on the CPU otherwise. The CPU works but is slow for a long
episode. With an NVIDIA card, install the libraries into `.venv/` (about
1.3 GB, no CUDA Toolkit needed); the backend finds them by itself:

```bash
make pyinstall PYEXTRAS=dev,whisper,cuda
```

### Installation

```bash
git clone -b korean https://github.com/lzydaphne/japanese-podcast-learner.git
cd japanese-podcast-learner
python3 -m venv .venv   # On Windows: python -m venv .venv
make install
```

`make install` runs `pip install -e "backend[dev]"` for the backend and
`npm install` in `frontend/`. Use `make pyinstall` or `make npminstall` to
install only one half. The Makefile uses the Python in `.venv/` when that
directory exists (`.venv/bin/python`, or `.venv/Scripts/python.exe` on
Windows). Otherwise it uses `python3` (`python` on Windows).

To transcribe videos that have no Korean subtitles, also install the local
Whisper model runner (mlx-whisper on Apple Silicon, faster-whisper
elsewhere):

```bash
make pyinstall PYEXTRAS=dev,whisper
```

The first transcription downloads the model (about 1.6 GB).

To also read the Korean subtitles in the picture of such a video, add the
`screen` extra (RapidOCR). It downloads the picture of the video (deleted
afterwards) and takes about a third of the length of the video:

```bash
make pyinstall PYEXTRAS=dev,whisper,screen
```

#### Read the subtitles on the GPU of another computer

The `screen` extra uses the CPU. A Linux computer with an NVIDIA GPU (driver
525 or later, Python 3.10 or later) that you reach with SSH can do this step
instead. Your key must log in without a password prompt
(`ssh -o BatchMode=yes <host> true` prints nothing). Prepare the host once:

```bash
make screen-remote SCREEN_SSH=<host>
```

`<host>` is a name from `~/.ssh/config`. The command installs RapidOCR and
the CUDA libraries into `~/.podcast-learner` there (3.5 GB, no root needed;
delete the folder to undo it) and tries the GPU. You may move that folder to
`~/<any folder>/podcast-learner`; the backend finds it there. Then set
`PODCAST_LEARNER_SCREEN_SSH` to the same name, on Windows with
`setx PODCAST_LEARNER_SCREEN_SSH <host>`, open a new terminal, and start the
app again (`make autostart` too, if you use it).

The backend sends the picture of the video over SSH and gets the text back.
No video stays on the host. It takes the GPU with the most free memory and
leaves a full one alone. When the host cannot do it, this computer reads the
picture as before, if it has the `screen` extra, and the log says why.
Whisper and Claude Code do not use the host.

### Development

Start both servers with one command (Ctrl-C stops both):

```bash
make run
```

Or run the backend and the frontend in two terminals:

```bash
make serve   # Backend at http://127.0.0.1:8000 (auto-reload)
make dev     # Frontend at http://127.0.0.1:5173/
```

Both servers listen on `0.0.0.0`, so a phone on the same network can open
`http://<address of the computer>:5173/`. The pages fit a phone screen. There
is no login: anyone on the network can use the app. To listen on this
computer only:

```bash
make run HOST=127.0.0.1
```

The frontend dev server answers only to an IP address, to `localhost`, and to
the hostnames in `server.allowedHosts` in `frontend/vite.config.ts`. Add the
hostname of the computer there to open the app by name.

The frontend dev server forwards requests under `/api` to the backend. To use
a backend at a different address, set `BACKEND_URL`:

```bash
BACKEND_URL=http://127.0.0.1:9000 make dev
```

Open the frontend, paste a YouTube link, and wait for the analysis. A video
with subtitles takes a few minutes. Results are stored under `data/`, so each
video is analyzed only once. The analyses in `data/videos/` are committed,
so they travel with the repository. When a video is ready, the backend
commits its folder and pushes the current branch; deleting a video pushes
its removal. Only that folder is committed, so your other changes are left
alone. A failed push is logged and goes up with the next one. The
repository is public and an analysis contains the subtitles of the video,
so analyze only videos whose creators agreed. Downloaded audio and video
are never committed.

### Adding Videos From a Phone

A YouTube playlist is the inbox:

1. In YouTube, make a playlist and set it to 不公開 (unlisted). A private
   list, Watch later, and Liked videos cannot be read without a login.
2. On the home page of the app on your computer, open **從手機加影片** and
   paste the link of the playlist.
3. On the phone, save a video to that playlist.

While the app runs, it reads the playlist every five minutes and analyzes
the new videos one at a time, with no daily limit. A long playlist can use up
the Claude quota, and the videos after that fail. The card lists the videos
of the playlist with what became of each. One that failed, or that was handled
before but is not on this computer, has a button to analyze it again. A video
that a shutdown cut off goes on after the next start. A video that you delete
in the app does not come back by itself. Connect the playlist on one computer
only: two would analyze the same videos. As with any video, the finished
analysis is pushed to GitHub.

`make autostart` starts the app at every login, without a terminal, on macOS
and Windows. Stop a running `make run` first. Run it again after moving the
project or changing a `PODCAST_LEARNER_*` variable. `make autostart-off`
undoes it.

### Using Two Computers

Clone the repository on both computers, for example a Mac and a Windows
PC, on the same branch. The **⇅ 同步** button on the home page then:

1. commits the finished videos and the deleted ones of this computer (a
   video still being analyzed stays out),
2. pulls the videos of the other computer with a rebase, keeping any
   uncommitted changes of yours,
3. pushes.

Press it on the computer that analyzed a video, then on the other one.
Downloaded video files stay on the computer that downloaded them. If
both computers changed the same file, the sync stops, leaves the
repository as it was, and asks you to run `git pull` yourself.

The app also pulls by itself: at the start and then every five minutes, on
the checked-out branch, for videos and new code alike. It waits while a video
is processed. It pushes nothing, and it never overwrites or stashes your own
changes. When it cannot update, the home page says why, for example when a
new version needs `make install`. New code restarts the backend, so the page
may report a lost connection once. Set `PODCAST_LEARNER_AUTO_PULL=0` to turn
it off.

To take the version on GitHub of one video only, without touching the
rest, use the **⟳ 從 GitHub 更新** button at the top of that video. It
refuses to overwrite an analysis of this computer that is not pushed yet.

### Hosted Read-Only Copy

`make site` builds a copy of the app that needs no backend: the pages and
the finished analyses as plain files, in `frontend/dist-site/`. It is for
studying on a phone or another computer. Adding, deleting, and syncing
videos, and downloading a video are left out; new videos
are still analyzed on your computer.

`.github/workflows/site.yml` builds it on every push of `korean` that
changes a video or the frontend, and replaces the `gh-pages` branch. Set it
up once on GitHub:

1. **Actions** tab: enable workflows (GitHub turns them off in a fork).
2. **Settings > Pages**: deploy from the branch `gh-pages`, folder `/`.

The site is then at `https://<user>.github.io/korean-podcast-learner/`.
Anyone with the link can open it. For another path, set `SITE_BASE`, for
example `SITE_BASE=/podcast/ make site`.

Every page has a **Haru** link to the flashcard site, and Haru's
navigation links back here. The address is `HARU_URL` in `src/lib/site.ts`.

### Configuration

The backend reads these environment variables:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PODCAST_LEARNER_DATA` | `data/` | Where videos are stored |
| `PODCAST_LEARNER_CLAUDE_BIN` | `claude` | Claude Code executable. The backend also looks in `~/.local/bin`, and runs the program behind the `claude.cmd` that npm installs on Windows |
| `PODCAST_LEARNER_CLAUDE_MODEL` | `sonnet` | Model for `claude -p` |
| `PODCAST_LEARNER_CLAUDE_EFFORT` | `medium` | Reasoning effort for `claude -p` |
| `PODCAST_LEARNER_CLAUDE_WORKERS` | `4` | Parallel `claude -p` calls |
| `PODCAST_LEARNER_CLAUDE_TIMEOUT` | `900` | Seconds for one call |
| `PODCAST_LEARNER_CLAUDE_KEEP_API_KEY` | unset | Set to `1` to pass `ANTHROPIC_API_KEY` to Claude Code |
| `PODCAST_LEARNER_WHISPER_MODEL` | `mlx-community/whisper-large-v3-turbo` on Apple Silicon, else `large-v3-turbo` | Whisper model (MLX or faster-whisper) |
| `PODCAST_LEARNER_SCREEN_SSH` | unset | SSH host whose GPU reads the subtitles in the picture (see [above](#read-the-subtitles-on-the-gpu-of-another-computer)) |
| `PODCAST_LEARNER_AUTO_PUSH` | `1` | Set to `0` to stop committing and pushing videos |
| `PODCAST_LEARNER_AUTO_PULL` | `1` | Set to `0` to stop pulling new videos and code |

By default the backend removes `ANTHROPIC_API_KEY` from the environment of
`claude -p`, so Claude Code uses its own login (your subscription) and not
API billing.

### Build

```bash
make build
```

Writes the frontend production build to `frontend/dist/`.

### Testing

```bash
make test                       # Backend pytest + frontend Vitest
make pytest                     # Backend tests only
make pytest PYTEST_OPTS="-k x"  # Pass options to pytest
make vitest                     # Frontend unit tests
make e2e                        # Frontend end-to-end tests (Playwright)
```

Before you run `make e2e` for the first time, install the browser:
`cd frontend && npx playwright install chromium`.

### Linting

```bash
make lint    # flake8, trailing whitespace, ESLint, tsc
```

## Project Structure

```
backend/
  pyproject.toml        Package metadata and dependencies
  podcast_learner/      Backend package (API, pipeline, analysis)
  tests/                pytest suite
frontend/
  src/                  React app
  e2e/                  Playwright tests
  public/               Static assets
Makefile                Entry point for install, run, test, and lint
plan.md                 System design and open decisions
STYLE.md                Coding style guide
CLAUDE.md               Guide for AI coding agents (AGENTS.md links here)
LICENSE                 MIT license
```

## AI Agent Tooling

The repository includes configuration for Claude Code (`.claude/`), Codex
(`.codex/`, `.agents/`), and Cursor (`.cursor/`). They share one guide
(`CLAUDE.md`), one set of hooks, and one set of skills. See `CLAUDE.md` for
details.

## License

MIT
