import os

from podcast_learner import store


def test_write_waits_for_a_reader_of_the_old_file(tmp_path, monkeypatch):
    path = tmp_path / "meta.json"
    store.write_json(path, {"n": 1})
    replace = os.replace
    refusals = [PermissionError(), PermissionError()]

    def busy_replace(source, target):
        if refusals:
            raise refusals.pop()
        replace(source, target)

    monkeypatch.setattr(os, "replace", busy_replace)
    store.write_json(path, {"n": 2})

    assert store.read_json(path) == {"n": 2}

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
