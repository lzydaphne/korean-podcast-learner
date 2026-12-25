import subprocess

from fastapi.testclient import TestClient
import pytest

from podcast_learner import app as app_module
from podcast_learner import config
from podcast_learner import errors
from podcast_learner import pipeline as pipeline_module
from podcast_learner import publish
from podcast_learner import store as store_module
from podcast_learner import update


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


@pytest.fixture
def other(repo, tmp_path):
    """A second clone that has pushed a newer analysis of ``abc``."""
    work, remote = repo
    publish.publish(video(work), "Add")
    clone = tmp_path / "other"
    git(tmp_path, "clone", "--quiet", str(remote), str(clone))
    folder = clone / "data" / "videos" / "abc"
    (folder / "content.json").write_text('{"new": true}\n')
    (folder / "extra.json").write_text("{}\n")
    (clone / "app.py").write_text("print('other code')\n")
    git(clone, "add", "--all")
    git(clone, "commit", "--quiet", "-m", "Newer")
    git(clone, "push", "--quiet")
    return work


def test_pull_takes_only_the_video_from_the_remote(other):
    folder = other / "data" / "videos" / "abc"
    (folder / "video.mp4").write_text("ignored by git\n")
    (other / ".gitignore").write_text("*.mp4\n")

    assert publish.pull(folder)

    assert (folder / "content.json").read_text() == '{"new": true}\n'
    assert (folder / "extra.json").is_file()
    assert (folder / "video.mp4").is_file()
    assert (other / "app.py").read_text() == "print('hi')\n"
    # Pulling again finds nothing, and a normal pull still goes through.
    assert not publish.pull(folder)
    git(other, "pull", "--quiet", "--ff-only")
    assert (other / "app.py").read_text() == "print('other code')\n"


def test_pull_keeps_an_analysis_that_is_not_pushed(other):
    folder = other / "data" / "videos" / "abc"
    git(other, "remote", "set-url", "origin", str(other.parent / "missing"))
    (folder / "content.json").write_text('{"local": true}\n')
    publish.publish(folder, "Local")
    git(other, "remote", "set-url", "origin",
        str(other.parent / "remote.git"))

    with pytest.raises(errors.PipelineError, match="還沒推上"):
        publish.pull(folder)
    assert (folder / "content.json").read_text() == '{"local": true}\n'


def test_pull_of_a_video_missing_on_the_remote(repo):
    work, remote = repo
    folder = video(work)

    with pytest.raises(errors.PipelineError, match="GitHub 上沒有"):
        publish.pull(folder)


@pytest.fixture
def second(repo):
    """A second computer: another clone of the same remote."""
    work, remote = repo
    clone = work.parent / "second"
    git(work.parent, "clone", "--quiet", str(remote), str(clone))
    return clone


def videos(work):
    return work / "data" / "videos"


def test_sync_brings_a_video_to_the_other_computer(repo, second):
    work, remote = repo
    video(work, "mac")

    assert publish.sync(videos(work), ["mac"]) == {"pulled": 0, "pushed": 1}
    assert publish.sync(videos(second), []) == {"pulled": 1, "pushed": 0}

    assert (videos(second) / "mac" / "content.json").is_file()


def test_sync_merges_the_videos_of_both_computers(repo, second):
    work, remote = repo
    video(work, "mac")
    video(second, "win")
    publish.sync(videos(work), ["mac"])

    assert publish.sync(videos(second), ["win"]) == {
        "pulled": 1, "pushed": 1}
    publish.sync(videos(work), [])

    for clone in (work, second):
        assert sorted(p.name for p in videos(clone).iterdir()) == [
            "mac", "win"]
    # A rebase, not a merge: the history stays one line.
    assert git(remote, "rev-list", "--merges", "--count", "HEAD") == "0"


def test_sync_leaves_out_a_video_that_is_not_ready(repo):
    work, remote = repo
    video(work, "ready")
    video(work, "busy")

    publish.sync(videos(work), ["ready"])

    assert git(remote, "ls-tree", "-r", "--name-only", "HEAD").split() == [
        "app.py", "data/videos/ready/content.json"]


def test_sync_pushes_a_deletion(repo, second):
    work, remote = repo
    folder = video(work, "mac")
    publish.sync(videos(work), ["mac"])
    publish.sync(videos(second), [])
    (folder / "content.json").unlink()
    folder.rmdir()

    publish.sync(videos(work), [])
    publish.sync(videos(second), [])

    assert not (videos(second) / "mac").exists()


def test_sync_keeps_the_uncommitted_work_of_the_user(repo, second):
    work, remote = repo
    video(second, "win")
    publish.sync(videos(second), ["win"])
    (work / "app.py").write_text("print('editing')\n")

    publish.sync(videos(work), [])

    assert (work / "app.py").read_text() == "print('editing')\n"
    assert (videos(work) / "win" / "content.json").is_file()


def test_sync_reports_a_conflict_and_leaves_the_repository_usable(
        repo, second):
    work, remote = repo
    for clone, text in ((work, "mac"), (second, "win")):
        folder = video(clone, "same")
        (folder / "content.json").write_text(text)
    publish.sync(videos(work), ["same"])

    with pytest.raises(errors.PipelineError, match="無法自動合併"):
        publish.sync(videos(second), ["same"])

    assert git(second, "status", "--porcelain") == ""
    assert (videos(second) / "same" / "content.json").read_text() == "win"


def test_sync_after_pulling_one_video(other):
    folder = other / "data" / "videos" / "abc"
    publish.pull(folder)

    assert publish.sync(other / "data" / "videos", ["abc"])["pushed"] == 0

    assert (folder / "content.json").read_text() == '{"new": true}\n'
    assert (other / "app.py").read_text() == "print('other code')\n"
    assert git(other, "status", "--porcelain") == ""


def test_remote_ids_lists_the_videos_of_the_other_computer(repo, second):
    work, _ = repo
    publish.publish(video(work, "abc"), "Add A")
    folder = videos(second)
    folder.mkdir(parents=True, exist_ok=True)

    assert publish.remote_ids(folder) == {"abc"}
    assert publish.remote_ids(folder / "missing") == set()


def test_sync_needs_an_upstream_branch(repo):
    work, remote = repo
    git(work, "switch", "--quiet", "--create", "local-only")

    with pytest.raises(errors.PipelineError, match="沒有對應的 GitHub 分支"):
        publish.sync(videos(work), [])


def commit(work, name, text="new\n"):
    path = work / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    git(work, "add", "--", name)
    git(work, "commit", "--quiet", "-m", f"Change {name}")


def test_update_brings_new_code_and_then_rests(repo, second):
    work, _ = repo
    assert not publish.has_update(videos(second))
    commit(work, "app.py")
    git(work, "push", "--quiet")

    assert publish.has_update(videos(second))
    publish.apply_update(videos(second))

    assert (second / "app.py").read_text() == "new\n"
    assert not publish.has_update(videos(second))


def test_update_keeps_a_commit_that_is_not_pushed(repo, second):
    work, remote = repo
    commit(work, "app.py")
    git(work, "push", "--quiet")
    commit(second, "mine.txt")

    assert publish.has_update(videos(second))
    publish.apply_update(videos(second))

    assert (second / "app.py").read_text() == "new\n"
    assert git(second, "log", "--format=%s", "@{upstream}..") == (
        "Change mine.txt")
    assert "mine.txt" not in git(remote, "log", "--format=%s", "main")


@pytest.mark.parametrize("ahead", [False, True])
def test_update_does_not_touch_unsaved_work(repo, second, ahead):
    work, _ = repo
    commit(work, "app.py")
    git(work, "push", "--quiet")
    if ahead:
        commit(second, "mine.txt")
    (second / "app.py").write_text("editing\n")
    before = git(second, "rev-parse", "HEAD")

    assert publish.has_update(videos(second))
    with pytest.raises(errors.PipelineError, match="還沒同步的修改"):
        publish.apply_update(videos(second))

    assert (second / "app.py").read_text() == "editing\n"
    assert git(second, "rev-parse", "HEAD") == before
    assert git(second, "stash", "list") == ""


def test_update_with_new_packages_is_left_to_the_user(repo, second):
    work, _ = repo
    commit(work, "frontend/package-lock.json")
    git(work, "push", "--quiet")

    with pytest.raises(errors.PipelineError, match="make install"):
        publish.has_update(videos(second))


def test_update_waits_for_a_running_analysis(repo, second):
    work, _ = repo
    commit(work, "app.py")
    git(work, "push", "--quiet")
    data = second / "data"
    pipeline = pipeline_module.Pipeline(
        store_module.Store(data), config.Settings(data_dir=data))

    pipeline._active.add("running")
    assert not pipeline.update()
    assert (second / "app.py").read_text() == "print('hi')\n"

    pipeline._active.clear()
    assert pipeline.update()
    assert (second / "app.py").read_text() == "new\n"


def test_api_tells_why_the_update_failed(repo, second):
    work, remote = repo
    data = second / "data"
    pipeline = pipeline_module.Pipeline(
        store_module.Store(data), config.Settings(data_dir=data))
    updater = update.Updater(pipeline)
    client = TestClient(app_module.create_app(pipeline, updater=updater))
    remote.rename(remote.with_name("gone"))

    updater.check()
    assert "無法連線" in client.get("/api/update").json()["error"]

    remote.with_name("gone").rename(remote)
    updater.check()
    assert client.get("/api/update").json() == {"error": ""}

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
