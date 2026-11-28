import subprocess

import pytest

from podcast_learner import publish


def git(cwd, *args):
    return subprocess.run(
        ["git", *args], cwd=cwd, capture_output=True, text=True,
        check=True).stdout.rstrip()


@pytest.fixture
def repo(tmp_path, monkeypatch):
    """A clone with one commit, and the remote it pushes to."""
    for key in ("AUTHOR", "COMMITTER"):
        monkeypatch.setenv(f"GIT_{key}_NAME", "Tester")
        monkeypatch.setenv(f"GIT_{key}_EMAIL", "tester@example.com")
    remote = tmp_path / "remote.git"
    git(tmp_path, "init", "--quiet", "--bare", "--initial-branch=main",
        str(remote))
    work = tmp_path / "work"
    git(tmp_path, "clone", "--quiet", str(remote), str(work))
    git(work, "switch", "--quiet", "--create", "main")
    (work / "app.py").write_text("print('hi')\n")
    git(work, "add", "app.py")
    git(work, "commit", "--quiet", "-m", "Start")
    git(work, "push", "--quiet", "--set-upstream", "origin", "main")
    return work, remote


def video(work, video_id="abc"):
    folder = work / "data" / "videos" / video_id
    folder.mkdir(parents=True)
    (folder / "content.json").write_text("{}\n")
    return folder


def test_commits_and_pushes_only_the_video(repo):
    work, remote = repo
    (work / "app.py").write_text("print('editing')\n")
    (work / "notes.txt").write_text("staged by the user\n")
    git(work, "add", "notes.txt")

    assert publish.publish(video(work), "Add the analysis of A")

    assert git(remote, "log", "-1", "--format=%s") == "Add the analysis of A"
    assert git(remote, "show", "--name-only", "--format=", "HEAD") == (
        "data/videos/abc/content.json")
    # What the user was doing is left alone.
    status = git(work, "status", "--porcelain")
    assert " M app.py" in status
    assert "A  notes.txt" in status


def test_pushes_a_deleted_video(repo):
    work, remote = repo
    folder = video(work)
    publish.publish(folder, "Add")
    (folder / "content.json").unlink()
    folder.rmdir()

    assert publish.publish(folder, "Remove the analysis of A")

    assert git(remote, "log", "-1", "--format=%s") == (
        "Remove the analysis of A")
    assert git(remote, "ls-tree", "-r", "--name-only", "HEAD") == "app.py"


def test_nothing_new_makes_no_commit(repo):
    work, remote = repo
    folder = video(work)
    publish.publish(folder, "Add")

    assert publish.publish(folder, "Again")

    assert git(remote, "rev-list", "--count", "HEAD") == "2"


def test_failed_push_keeps_the_commit_and_retries_later(repo):
    work, remote = repo
    real_remote = git(work, "remote", "get-url", "origin")
    git(work, "remote", "set-url", "origin", str(work.parent / "missing"))

    assert not publish.publish(video(work, "one"), "Add one")
    assert git(work, "log", "-1", "--format=%s") == "Add one"

    git(work, "remote", "set-url", "origin", real_remote)
    assert publish.publish(video(work, "two"), "Add two")
    assert git(remote, "log", "--format=%s", "-2").splitlines() == [
        "Add two", "Add one"]


def test_folder_outside_git_is_skipped(tmp_path):
    folder = tmp_path / "videos" / "abc"
    folder.mkdir(parents=True)

    assert not publish.publish(folder, "Add")

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
