import importlib.util
import pathlib

_PATH = pathlib.Path(__file__).resolve().parents[2] / "scripts" / "run.py"
_SPEC = importlib.util.spec_from_file_location("run", _PATH)
run = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(run)


def test_backend_restarts_once_after_the_code_settles():
    states = iter([1, 1, 2, 3, 3, 3])
    watcher = run.Watcher(lambda: next(states))

    # 2 is a half-written pull: restarting there would start broken code.
    assert [watcher.changed() for _ in range(5)] == [
        False, False, False, True, False]


def test_code_state_follows_the_backend_code():
    assert any(path.name == "app.py" for path in run.code_state())

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
