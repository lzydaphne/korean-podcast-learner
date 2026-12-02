"""Run Claude Code in print mode (``claude -p``) for structured output."""

import json
import os
import pathlib
import shutil
import subprocess
import tempfile

# npm installs Claude Code on Windows as a batch file. Starting one runs
# cmd.exe, which garbles the multi-line, Korean system prompt.
_SHIM_SUFFIXES = (".cmd", ".bat", ".ps1")
_PACKAGE = ("node_modules", "@anthropic-ai", "claude-code")


class ClaudeError(Exception):
    pass


def _not_found(claude_bin):
    return ClaudeError(
        f"找不到 Claude Code（{claude_bin}）。請確認已安裝並登入 Claude "
        "Code，或用 PODCAST_LEARNER_CLAUDE_BIN 指定 claude 執行檔的完整"
        "路徑，然後重新啟動後端。")


def resolve_command(claude_bin):
    """Return the command that starts Claude Code without a shell.

    :param claude_bin: A command name or a path.
    :raises ClaudeError: when Claude Code cannot be found.
    """
    found = shutil.which(claude_bin)
    if found is None and claude_bin == "claude":
        # The native installer puts it here, and a terminal opened before
        # the install does not have it on its PATH yet.
        local_bin = pathlib.Path.home() / ".local" / "bin"
        found = next((
            str(path) for path in (local_bin / "claude.exe",
                                   local_bin / "claude")
            if path.is_file()), None)
    if found is None:
        raise _not_found(claude_bin)
    path = pathlib.Path(found)
    if path.suffix.lower() in _SHIM_SUFFIXES:
        return _unwrap_npm_shim(path, claude_bin)
    return [found]


def _unwrap_npm_shim(shim, claude_bin):
    """Return the command that an npm batch file would have run."""
    package = shim.parent.joinpath(*_PACKAGE)
    try:
        with open(package / "package.json", encoding="utf-8") as f:
            entry = json.load(f).get("bin")
    except (OSError, ValueError):
        raise _not_found(claude_bin) from None
    if isinstance(entry, dict):
        entry = entry.get("claude")
    if not isinstance(entry, str):
        raise _not_found(claude_bin)
    target = package / entry
    if target.suffix.lower() in (".js", ".mjs", ".cjs"):
        node = shutil.which("node")
        if node is None:
            raise _not_found(claude_bin)
        return [node, str(target)]
    if not target.is_file():
        raise _not_found(claude_bin)
    return [str(target)]


def run_json(prompt, system, schema, settings):
    """Return Claude's answer as an object that matches a JSON Schema.

    :param prompt: The user message.
    :param system: The system prompt. It replaces the Claude Code default.
    :param schema: JSON Schema that the answer must satisfy.
    :param settings: A ``config.Settings``.
    """
    command = [
        *resolve_command(settings.claude_bin), "-p",
        "--model", settings.claude_model,
        "--effort", settings.claude_effort,
        "--output-format", "json",
        "--json-schema", json.dumps(schema),
        "--system-prompt", system,
        # A plain completion: no tools, no project or user configuration.
        "--tools", "",
        "--strict-mcp-config",
        "--setting-sources", "",
        "--disable-slash-commands",
        "--no-session-persistence",
    ]
    env = dict(os.environ)
    if not settings.claude_keep_api_key:
        env.pop("ANTHROPIC_API_KEY", None)

    with tempfile.TemporaryDirectory() as cwd:
        try:
            # Not the locale encoding: cp950 on a Chinese Windows has no
            # Hangul.
            completed = subprocess.run(
                command, input=prompt, capture_output=True,
                encoding="utf-8", errors="replace", cwd=cwd, env=env,
                timeout=settings.claude_timeout)
        except FileNotFoundError as exc:
            raise _not_found(settings.claude_bin) from exc
        except subprocess.TimeoutExpired as exc:
            raise ClaudeError("claude -p timed out") from exc

    try:
        reply = json.loads(completed.stdout)
    except json.JSONDecodeError as exc:
        detail = (completed.stderr or completed.stdout).strip()[-500:]
        raise ClaudeError(f"claude -p failed: {detail}") from exc
    if reply.get("is_error"):
        raise ClaudeError(f"claude -p failed: {reply.get('result')}")
    output = reply.get("structured_output")
    if not isinstance(output, dict):
        raise ClaudeError("claude -p returned no structured output")
    return output

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
