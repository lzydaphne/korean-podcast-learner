# System Design

This document records the architecture and the decisions that are still
open. Update it as features land.

## Goal

Help a Traditional Chinese speaker learn Korean from Korean podcasts on
YouTube: watch an episode with Chinese subtitles, look up words and grammar
in context, and study the vocabulary and grammar of the episode.

## Architecture

```
Browser (React SPA)  --/api-->  Python backend (FastAPI)  -->  data/ (JSON)
     frontend/                      backend/podcast_learner/
                                       |-- yt-dlp        (subtitles, audio)
                                       |-- Whisper       (mlx-whisper or faster-whisper)
                                       |-- kiwipiepy     (Korean tokens)
                                       `-- claude -p     (translate, explain)
```

- All backend routes live under `/api`. In development Vite proxies `/api`
  to `http://127.0.0.1:8000`.
- Both development servers listen on `0.0.0.0` (`HOST` in the Makefile), so
  a phone on the same network can use the app. Every page fits a phone
  screen. Below the `lg` breakpoint the video of watch mode stays at the
  top while the page scrolls, and an explanation in the study transcript
  opens as a sheet over the bottom edge.
- The frontend embeds the YouTube player and draws its own subtitles over
  it. The video is downloaded only when the viewer asks for it, for a video
  that YouTube does not play on other sites. The page then plays the local
  file in a `<video>` element, with the same subtitles and controls.

## Processing Pipeline

`POST /api/videos` checks the video and queues it. One worker thread
processes the queue (`pipeline.py`) and records the stage and the progress
in `meta.json`. The frontend polls `GET /api/videos/{id}`.

1. **Metadata and embed check.** This step runs inside the request, so a
   problem shows in the form at once. yt-dlp reads the title, channel,
   duration, and the list of subtitle tracks. The backend also reads the
   embed page of the video (`/embed/<id>` with a `Referer`) and its
   `previewPlayabilityStatus`. The `playable_in_embed` field of yt-dlp is
   not enough: it stays true for a video that the owner blocks on other
   sites (player error 150). A blocked video is refused with the code
   `not_embeddable`, and the form offers to download it
   (`{"download": true}`).
   - **Video download** (only on request). yt-dlp saves `video.mp4`, at
     most 720p, H.264 and AAC when the video has them. It needs ffmpeg.
     When the video also needs Whisper, the file is the audio source, so
     nothing is downloaded twice.
   - `POST /api/videos/{id}/download` does the same for a video that is
     already analyzed. It runs on its own thread and reports through
     `video_download`, `video_progress`, and `video_error` in `meta.json`.
     The watch page offers it when the YouTube player reports an error.
   - `GET /api/videos/{id}/file` serves the file with HTTP Range support.
2. **Transcript.**
   - The video has uploaded Korean subtitles: download that track.
   - Otherwise: download the audio and transcribe it locally with
     `whisper-large-v3-turbo`: mlx-whisper on Apple Silicon, faster-whisper
     on Windows, Linux, and Intel Macs (CUDA when it works, else the CPU). The audio file is
     deleted afterwards.
     Word timestamps are on: without them a line after a pause can start
     ten seconds early.
   - YouTube auto-generated captions are not the transcript. They have no
     punctuation and no sentence boundaries, so Whisper gives better lines
     to study. They do help to proofread it.
   - The cleaned transcript is saved, so a retry never transcribes twice.
   - **Subtitles in the picture** (`screen.py`, the `screen` extra). Many
     Korean videos draw their subtitles into the picture and have no track.
     After Whisper, the picture is downloaded at 720p at most and deleted
     afterwards. RapidOCR reads the lower part twice a second, and only
     centered Korean text of one size counts, which leaves out logos and
     chats. The result is `work/screen.json`.
   - With `PODCAST_LEARNER_SCREEN_SSH`, the GPU of another computer reads the
     picture (`remote_screen.py`). `ssh` carries the sources of
     `screen_worker.py` and `screen.py` in its command and the video on
     standard input, so the host keeps only a virtual environment. Any
     failure falls back to this computer.
   - `is_dialogue` compares both texts. When 70% of the speech is on the
     screen and 70% of the screen is spoken, the subtitles become the
     transcript (`transcript_source` is `screen`) and Whisper only fills the
     parts without a subtitle. In a test against uploaded subtitles this had
     far fewer errors than a proofread Whisper transcript. Below that, the
     text is one more track for the proofreading.
   - Without the extra, or when the picture cannot be read, the video goes on
     with Whisper alone.
3. **Proofreading** (not for uploaded subtitles, `proofread.py`). Whisper
   picks wrong homophones and misspells names. Claude reads the transcript
   in chunks and returns only the lines that have a clear recognition
   error. Spoken style is kept. Each chunk carries two more tracks of the
   same time span when the video has them (`work/captions.json`): `auto`,
   the Korean captions that YouTube recognized (`ko-orig`; a plain `ko` can
   be a machine translation), and `reference`, one uploaded subtitle track
   in another language. A correction that halves or doubles the length of a
   line is a rewrite, so it is ignored unless `auto` has the same words. An
   empty correction removes a line that Whisper invented, only when `auto`
   does not have it. The timing never changes. Uploaded subtitles are not
   proofread. Lines read from the picture have their own prompt
   (`SCREEN_SYSTEM`): it repairs misread letters and missing spaces, and
   removes effect captions that neither `whisper` nor `auto` heard.
4. **Tokens.** Kiwi (kiwipiepy) splits every line into morphemes. A token
   is a word between spaces (어절), with the punctuation around it split
   off; a word that holds two content words (한국어공부를) is split in two.
   Content words (nouns, verbs, adjectives, adverbs, and so on) get a link
   to a vocabulary entry: the dictionary form is the entry id. A noun or a
   root followed by 하/되 is one verb or adjective (공부하다, 깨끗하다).
5. **Analysis.** The transcript is cut into chunks of about 1200 characters.
   Each chunk is one `claude -p` call with a JSON Schema
   (`--json-schema`), and several calls run in parallel. A call returns:
   - the Traditional Chinese translation of every line,
   - an entry for every word that first appears in the chunk,
   - the grammar patterns in the chunk, with the lines that use them.

   The word list comes from the tokenizer, not from Claude. This makes the
   vocabulary complete and makes every entry link back to the subtitles.
   Grammar patterns from different chunks are merged by pattern text.
   Finished chunks are cached on disk, so a retry resumes.
6. **Scenes.** One more Claude request per 300 lines cuts the video into
   ranges, each with a scene of a fixed list (`scenes.py`). A video is ready
   without them when this fails.
7. **Store.** `content.json` holds the segments, vocabulary, and grammar.

`claude -p` runs with no tools, no MCP servers, and no user or project
settings. `ANTHROPIC_API_KEY` is removed from its environment by default so
that it uses the Claude Code login.

## Data Model

```
data/videos/<video id>/
  meta.json       id, url, title, status, stage, progress, error, counts,
                  local_video, video_download, folder
  content.json    segments, vocabulary, grammar
  scenes.json     where each scene begins, in seconds
  video.mp4       the downloaded video, only when the viewer asked for it
  work/           transcript.json, screen.json, proofread/ and chunks/ (cached Claude results)
```

- Segment: `id`, `start`, `end`, `ko`, `zh`, `tokens`, `grammar` (ids).
- Token: `s` (surface), `v` (vocabulary id, optional).
- Vocabulary entry: `word`, `reading` (pronunciation in Hangul, such as
  [조타] for 좋다), `hanja` (the Chinese characters of a Sino-Korean word, or
  empty), `pos`, `level` (TOPIK 1級 to 6級), `meaning`, `usage`, `example`,
  `count`, `segments`.
- Grammar entry: `pattern`, `level`, `meaning`, `explanation`, `usage`,
  `examples`, `occurrences` (segment and the matching text).
- `data/videos/` is in git, except downloaded audio and video. `publish.py`
  commits the folder of a finished or deleted video (`git commit --only`,
  so the rest of the working tree is untouched) and pushes the current
  branch, on its own thread. `PODCAST_LEARNER_AUTO_PUSH=0` turns it off;
  tests pass a fake publisher.
- `POST /api/videos/{id}/pull` (the 從 GitHub 更新 button) runs `git fetch`
  and `git restore --source=@{upstream}` on the folder of that one video.
  The branch does not move, so a later `git pull` still goes through. It
  refuses when the folder has a local commit that is not pushed, and runs
  on the publishing thread so that git never runs twice at once.
- `POST /api/sync` (the 同步 button) runs `publish.sync` on the same
  thread: commit the ready videos and all deletions, `git fetch`, rebase
  onto the upstream with `--autostash`, push. A failed rebase is aborted.
  `local_video` is computed from the file on disk when the metadata is
  read, because the metadata travels between computers and the video file
  does not.

- `update.py` pulls the branch every five minutes on the publishing thread,
  while nothing is processed: fast-forward, or a rebase when there are local
  commits, never with a stash and never with a push. It refuses a version
  that changes the package files. `scripts/run.py` restarts the backend when
  its code changed. It does not use the reloader of uvicorn, whose Ctrl-C on
  Windows reaches every process of the console.

- `inbox.py` reads one unlisted YouTube playlist on a background thread and
  submits its new videos: one at a time, with no daily limit. The state is
  in `data/inbox.json`, which git ignores, so only the computer where the
  playlist was connected works on it. Before submitting, it skips the
  videos that are already on GitHub. `recover` marks a video that a restart
  cut off as `interrupted`, and the inbox submits it again. The routes are
  `GET`, `PUT` and `DELETE /api/inbox` and `POST /api/inbox/check`.
- A playlist was chosen over a form on the hosted copy: that copy has no
  backend, and a write from it would need a token on the phone.

## Frontend

- `/` lists the videos and accepts a new link. It offers the last video
  played in this browser, and filters by folder (`?folder=`).
- A folder is only the `folder` name in the metadata of its videos, set
  with `PUT /api/videos/{id}/folder` and `POST /api/folders/rename`. An
  empty folder does not exist. The hosted copy shows folders but cannot
  change them.
- `/v/:id/study` (先學習): vocabulary and grammar lists with level filter,
  search, and sort, and the full transcript. A sentence links to its moment
  in watch mode. What the page showed is kept in `sessionStorage`
  (`lib/studyView.ts`), and the link carries the study page in its history
  state, so that watch mode can offer the way back, also from another video.
- `/v/:id/watch` (邊看邊學): the player with the subtitle overlay. A click on
  a word or a grammar tag pauses the video and shows the entry. The side
  panel shows the current sentence and the transcript. 先聽再看 hides the
  current sentence until it is revealed and implies 每句暫停. The Chinese
  stays in view while 中文字幕 is on.
- The list of common words is computed in the frontend (`lib/words.ts`):
  at build time for the hosted copy, on opening the page elsewhere.
- **GPT** beside a transcript sentence is a link to the user's own ChatGPT
  with the question filled in (`lib/ask.ts`). It calls no API. The user sends
  the question, so it can be changed first.
- Hard sentences (難句) are stored by video and start time, not by index,
  because a new analysis can shift the indices (`lib/stars.ts`). They are one
  set for all videos, which syncs like the starred cards. The sets that each
  video had before are moved into it at the start, and stay as a backup under
  `stars-old:`.
- The scene of a hard sentence is the one at its time. The scene of a word is
  computed with the list of words (`lib/scenes.ts`): the one that uses it
  most for its size, or 通用 when a common word has no clear one.
- Words marked 已會 are a set of vocabulary ids in `localStorage`
  (`lib/storedSet.ts`). An id is a dictionary form, so it holds in every
  video.
- How often a word or a pattern was forgotten (`lib/forgotten.ts`) is a set
  with one item for each time, `<id>|<moment>`, that syncs as another list of
  stars: `forgotten-words` and `forgotten-grammar`. So
  taps on two devices add up instead of one replacing the other. Haru reads
  the same lists, and accepts at most 20,000 items in each.
- A set of stars keeps the order in which they were added, also after a sync.
  `lib/starSort.ts` sorts the starred cards from it.
- `vite build --mode static` makes the hosted copy. `static-site.ts` writes
  `data/videos.json` and `data/videos/<id>.json` in the shape of the API,
  and `READ_ONLY` (`src/lib/site.ts`) hides what needs the backend. Analysis
  stays on the user's computer: it needs the Claude Code login and Whisper,
  and YouTube often refuses downloads from cloud hosts.
- Logic that does not need rendering lives in `src/lib/` with Vitest tests.
- A card goes to a waiting list in the Haru account, with the key that syncs
  the stars. The key adds cards but reads none. Haru moves the cards into its
  library when it is open (`src/lib/haruAccount.ts`).

## Open Decisions

- Podcast sources other than YouTube: RSS feeds or uploaded audio files.
- Existing Traditional Chinese subtitles are ignored. The translation always
  comes from Claude so that it lines up with the Korean segments.
- Review: marking words as known, spaced repetition, and export to the
  flashcard datasets.
- Storage: JSON files are enough for one user. Move to SQLite if the app
  needs queries across videos.

<!-- vim: set ft=markdown ff=unix fenc=utf8 et sw=2 ts=2 sts=2 tw=79: -->
