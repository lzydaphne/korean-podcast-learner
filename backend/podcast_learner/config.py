"""Runtime settings, read from the environment."""

import dataclasses
import os
import pathlib

from podcast_learner import transcribe

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]


@dataclasses.dataclass(frozen=True)
class Settings:
    data_dir: pathlib.Path
    claude_bin: str = "claude"
    claude_model: str = "sonnet"
    claude_effort: str = "medium"
    claude_timeout: int = 900
    claude_workers: int = 4
    # The CLI prefers ANTHROPIC_API_KEY over its own login. Dropping the key
    # makes the subprocess use the Claude Code subscription instead.
    claude_keep_api_key: bool = False
    whisper_model: str = dataclasses.field(
        default_factory=transcribe.default_model)
    # An SSH host whose GPU transcribes instead of this computer.
    whisper_ssh: str = ""
    # Commit and push the data of each finished or deleted video.
    auto_push: bool = False
    # Pull new commits, of the app itself too, while no video is processed.
    auto_pull: bool = False


def load():
    """Return the settings for this process."""
    env = os.environ
    return Settings(
        data_dir=pathlib.Path(
            env.get("PODCAST_LEARNER_DATA", REPO_ROOT / "data")),
        claude_bin=env.get("PODCAST_LEARNER_CLAUDE_BIN", "claude"),
        claude_model=env.get("PODCAST_LEARNER_CLAUDE_MODEL", "sonnet"),
        claude_effort=env.get("PODCAST_LEARNER_CLAUDE_EFFORT", "medium"),
        claude_timeout=int(env.get("PODCAST_LEARNER_CLAUDE_TIMEOUT", "900")),
        claude_workers=int(env.get("PODCAST_LEARNER_CLAUDE_WORKERS", "4")),
        claude_keep_api_key=env.get(
            "PODCAST_LEARNER_CLAUDE_KEEP_API_KEY", "") == "1",
        whisper_model=env.get(
            "PODCAST_LEARNER_WHISPER_MODEL", transcribe.default_model()),
        whisper_ssh=env.get("PODCAST_LEARNER_WHISPER_SSH", "").strip(),
        auto_push=env.get("PODCAST_LEARNER_AUTO_PUSH", "1") == "1",
        auto_pull=env.get("PODCAST_LEARNER_AUTO_PULL", "1") == "1",
    )

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
