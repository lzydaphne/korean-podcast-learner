import importlib.util
import pathlib
import plistlib

_PATH = (pathlib.Path(__file__).resolve().parents[2]
         / "scripts" / "autostart.py")
_SPEC = importlib.util.spec_from_file_location("autostart", _PATH)
autostart = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(autostart)

ARGV = ["/my venv/python", "pkg.app:app", "0.0.0.0", "8000", "0.0.0.0"]


def test_launch_agent_keeps_the_path_but_no_secrets():
    agent = plistlib.loads(autostart.launch_agent(ARGV, {
        "PATH": "/opt/homebrew/bin", "PODCAST_LEARNER_AUTO_PUSH": "0",
        "ANTHROPIC_API_KEY": "secret"}))

    assert agent["EnvironmentVariables"] == {
        "PATH": "/opt/homebrew/bin", "PODCAST_LEARNER_AUTO_PUSH": "0"}
    assert agent["RunAtLoad"] is True
    assert agent["ProgramArguments"][0] == ARGV[0]
    assert agent["ProgramArguments"][2:] == ARGV


def test_startup_script_quotes_a_path_with_spaces():
    script = autostart.startup_script(ARGV)
    run = next(line for line in script.splitlines()
               if line.startswith("shell.Run"))

    # Inside a VBScript string a quote is doubled.
    literal = run.removeprefix('shell.Run "').removesuffix('", 0, False')
    line = literal.replace('""', '"')
    assert '"' not in literal.replace('""', "")
    assert line.startswith('cmd /c ""/my venv/python" ')
    assert line.endswith('2>&1"')

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
