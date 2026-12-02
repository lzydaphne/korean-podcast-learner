import dataclasses
import json
import os
import pathlib
import stat
import subprocess
import sys

import pytest

from podcast_learner import claude
from podcast_learner import config


def make_settings(tmp_path, script, **overrides):
    """Return settings whose ``claude`` binary is a shell script."""
    path = tmp_path / "claude"
    path.write_text("#!/bin/sh\n" + script, encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IEXEC)
    settings = config.Settings(data_dir=tmp_path, claude_bin=str(path))
    return dataclasses.replace(settings, **overrides)


def reply(**fields):
    return "cat >/dev/null; echo '" + json.dumps(fields) + "'\n"


def test_run_json_returns_the_structured_output(tmp_path):
    settings = make_settings(
        tmp_path, reply(is_error=False, structured_output={"zh": "早安"}))

    assert claude.run_json("안녕", "system", {}, settings) == {
        "zh": "早安"}


def test_run_json_sends_the_prompt_on_stdin_in_print_mode(tmp_path):
    script = (
        'printf \'{"structured_output": {"prompt": "%s", "args": "%s"}}\''
        ' "$(cat)" "$*"\n')
    settings = make_settings(
        tmp_path, script, claude_model="haiku", claude_effort="low")

    output = claude.run_json("hello", "system", {}, settings)

    assert output["prompt"] == "hello"
    assert output["args"].startswith("-p --model haiku --effort low")


def test_run_json_passes_hangul_whatever_the_locale(tmp_path):
    # A Chinese Windows uses cp950, which has no Hangul. An ASCII locale
    # fails the same way and exists on every test machine.
    script = (
        'printf \'{"structured_output": {"prompt": "%s"}}\' "$(cat)"\n')
    make_settings(tmp_path, script)
    code = (
        "import json, sys\n"
        "from podcast_learner import claude, config\n"
        "settings = config.Settings(data_dir=sys.argv[1],"
        " claude_bin=sys.argv[2])\n"
        "output = claude.run_json('\\uc548\\ub155', 's', {}, settings)\n"
        "print(json.dumps(output))\n")
    env = {
        **os.environ, "LC_ALL": "POSIX", "PYTHONUTF8": "0",
        "PYTHONCOERCECLOCALE": "0",
        "PYTHONPATH": str(pathlib.Path(claude.__file__).parents[1]),
    }

    completed = subprocess.run(
        [sys.executable, "-X", "utf8=0", "-c", code, str(tmp_path),
         str(tmp_path / "claude")],
        capture_output=True, env=env, check=True)

    assert json.loads(completed.stdout) == {"prompt": "안녕"}


def test_default_is_sonnet_at_medium_effort(tmp_path):
    settings = config.Settings(data_dir=tmp_path)

    assert (settings.claude_model, settings.claude_effort) == (
        "sonnet", "medium")


def test_run_json_hides_the_api_key_unless_asked_to_keep_it(
        tmp_path, monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "secret")
    script = (
        'cat >/dev/null; printf \'{"structured_output": {"key": "%s"}}\''
        ' "$ANTHROPIC_API_KEY"\n')

    hidden = claude.run_json(
        "p", "s", {}, make_settings(tmp_path, script))
    kept = claude.run_json(
        "p", "s", {}, make_settings(tmp_path, script,
                                    claude_keep_api_key=True))

    assert hidden == {"key": ""}
    assert kept == {"key": "secret"}


@pytest.mark.parametrize("script", [
    reply(is_error=True, result="Credit balance is too low"),
    reply(is_error=False, result="plain text, no structured output"),
    "cat >/dev/null; echo 'not json'; exit 1\n",
])
def test_run_json_raises_on_a_failed_call(tmp_path, script):
    with pytest.raises(claude.ClaudeError):
        claude.run_json("p", "s", {}, make_settings(tmp_path, script))


def test_run_json_raises_when_the_cli_is_missing(tmp_path):
    settings = config.Settings(
        data_dir=tmp_path, claude_bin=str(tmp_path / "missing"))

    with pytest.raises(claude.ClaudeError, match="找不到 Claude Code"):
        claude.run_json("p", "s", {}, settings)


@pytest.fixture
def path_dir(tmp_path, monkeypatch):
    """An empty PATH directory, and a home without Claude Code."""
    folder = tmp_path / "bin"
    folder.mkdir()
    monkeypatch.setenv("PATH", str(folder))
    monkeypatch.setenv("PATHEXT", ".EXE;.CMD")
    monkeypatch.setattr(pathlib.Path, "home", lambda: tmp_path / "home")
    return folder


def executable(path, text="#!/bin/sh\n"):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IEXEC)
    return path


def npm_install(folder, bin_entry):
    shim = executable(folder / "claude.cmd", "@node cli.js %*\n")
    package = folder.joinpath(
        "node_modules", "@anthropic-ai", "claude-code")
    package.mkdir(parents=True)
    (package / "package.json").write_text(
        json.dumps({"bin": bin_entry}), encoding="utf-8")
    return shim, package


def test_resolve_finds_claude_on_the_path(path_dir):
    found = executable(path_dir / "claude")

    assert claude.resolve_command("claude") == [str(found)]


def test_resolve_finds_the_native_install_off_the_path(path_dir, tmp_path):
    native = executable(tmp_path / "home" / ".local" / "bin" / "claude.exe")

    assert claude.resolve_command("claude") == [str(native)]


def test_resolve_runs_the_script_behind_an_npm_batch_file(path_dir):
    shim, package = npm_install(path_dir, {"claude": "cli.js"})
    node = executable(path_dir / "node")

    assert claude.resolve_command(str(shim)) == [
        str(node), str(package / "cli.js")]


def test_resolve_runs_the_binary_behind_an_npm_batch_file(path_dir):
    shim, package = npm_install(path_dir, "bin/claude.exe")
    binary = executable(package / "bin" / "claude.exe")

    assert claude.resolve_command(str(shim)) == [str(binary)]


def test_resolve_refuses_a_batch_file_it_cannot_unwrap(path_dir):
    shim = executable(path_dir / "claude.cmd")

    with pytest.raises(claude.ClaudeError, match="PODCAST_LEARNER_CLAUDE_BIN"):
        claude.resolve_command(str(shim))

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
