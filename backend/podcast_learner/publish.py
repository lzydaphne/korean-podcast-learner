"""Commit and push the data of videos with git, or take it from git.

The analyses of videos are kept in the repository, so a finished video
reaches GitHub without a manual commit. Only the folder of that video is
committed; the rest of the working tree is left as it is. ``sync`` also
pulls, so the videos analyzed on another computer show up here.
"""

import logging
import subprocess

from podcast_learner import errors

_LOG = logging.getLogger(__name__)
_TIMEOUT = 120
# Changes in these need an install, which a pull does not do.
_PACKAGE_FILES = (":/backend/pyproject.toml", ":/frontend/package.json",
                  ":/frontend/package-lock.json")


def _git(cwd, *args):
    # Titles are Korean, and the locale of a Chinese Windows is cp950.
    return subprocess.run(
        ["git", *args], cwd=cwd, capture_output=True, encoding="utf-8",
        errors="replace", timeout=_TIMEOUT, check=False)


def publish(folder, message):
    """Commit the changes under ``folder`` and push the current branch.

    A deleted folder commits its removal. Failures are logged, never
    raised: the video works without being published.

    :returns: True when the commit reached the remote.
    """
    # A deleted folder cannot be the working directory of git.
    cwd = _existing(folder)
    try:
        return _publish(cwd, folder, message)
    except (OSError, subprocess.SubprocessError):
        _LOG.exception("publishing %s failed", folder)
        return False


def _publish(cwd, folder, message):
    if _git(cwd, "rev-parse", "--show-toplevel").returncode != 0:
        _LOG.info("%s is not in a git repository, not published", folder)
        return False
    branch = _git(cwd, "symbolic-ref", "--quiet", "--short", "HEAD")
    if branch.returncode != 0:
        _LOG.warning("no branch is checked out, %s not published", folder)
        return False

    path = str(folder)
    add = _git(cwd, "add", "--all", "--", path)
    if add.returncode != 0:
        _LOG.warning("git add failed: %s", add.stderr.strip())
        return False
    staged = _git(cwd, "diff", "--cached", "--quiet", "--", path)
    if staged.returncode == 0:
        return _push(cwd, branch.stdout.strip())
    # --only commits this folder and keeps whatever else the user staged.
    commit = _git(cwd, "commit", "--quiet", "--only", "-m", message,
                  "--", path)
    if commit.returncode != 0:
        _LOG.warning("git commit failed: %s", commit.stderr.strip())
        return False
    return _push(cwd, branch.stdout.strip())


def _push(cwd, branch):
    ahead = _git(cwd, "rev-list", "--count", "@{upstream}..HEAD")
    if ahead.returncode == 0 and ahead.stdout.strip() == "0":
        return True
    push = _git(cwd, "push", "--quiet", "origin", branch)
    if push.returncode != 0:
        _LOG.warning(
            "git push failed, the commit stays local: %s",
            push.stderr.strip())
        return False
    return True


def pull(folder):
    """Replace ``folder`` with its version on the remote branch.

    Only that folder changes. The branch is not moved, so a later
    ``git pull`` finds the same files and goes through. Files that git
    ignores, such as a downloaded video, stay.

    :returns: True when the folder changed, False when it was current.
    :raises errors.PipelineError: with a message for the user.
    """
    try:
        return _pull(folder)
    except (OSError, subprocess.SubprocessError) as exc:
        _LOG.exception("pulling %s failed", folder)
        raise errors.PipelineError(f"無法從 GitHub 更新：{exc}") from exc


def _pull(folder):
    # Paths are relative to the folder, which is the working directory.
    def check(result, message):
        if result.returncode != 0:
            _LOG.warning("%s: %s", message, result.stderr.strip())
            raise errors.PipelineError(message)
        return result.stdout.strip()

    check(_git(folder, "rev-parse", "--show-toplevel"),
          "影片資料不在 git 儲存庫裡，無法從 GitHub 更新。")
    check(_git(folder, "rev-parse", "--abbrev-ref", "@{upstream}"),
          "目前的分支沒有對應的 GitHub 分支。")
    check(_git(folder, "fetch", "--quiet"),
          "無法連線到 GitHub，請確認網路後再試。")
    if not check(_git(folder, "ls-tree", "@{upstream}", "--", "."),
                 "讀取 GitHub 上的影片資料失敗。"):
        raise errors.PipelineError("GitHub 上沒有這部影片的分析。")
    if check(_git(folder, "log", "--oneline", "@{upstream}..HEAD", "--",
                  "."), "讀取本機的提交紀錄失敗。"):
        raise errors.PipelineError(
            "這部影片在本機有還沒推上 GitHub 的分析，沒有覆蓋它。")
    # The index, not HEAD: an earlier pull left the branch where it was.
    if _git(folder, "diff", "--cached", "--quiet", "@{upstream}", "--",
            ".").returncode == 0:
        return False
    check(_git(folder, "restore", "--source=@{upstream}", "--staged",
               "--worktree", "--", "."),
          "更新影片資料失敗。")
    return True


def sync(videos_dir, ready_ids):
    """Commit the finished videos, pull, and push.

    The folders of ``ready_ids`` are committed with every deletion under
    ``videos_dir``; a video still being analyzed stays out. The commits of
    the other computer are pulled with a rebase, so the history stays a
    line.

    :raises errors.PipelineError: with a message for the UI.
    :returns: ``{"pulled": n, "pushed": n}``, counts of commits.
    """
    try:
        return _sync(videos_dir, ready_ids)
    except (OSError, subprocess.SubprocessError) as exc:
        raise errors.PipelineError(f"同步失敗：{exc}") from exc


def _sync(videos_dir, ready_ids):
    cwd = _existing(videos_dir)
    if _git(cwd, "rev-parse", "--show-toplevel").returncode != 0:
        raise errors.PipelineError("資料夾不在 git repository 裡，無法同步。")
    if _git(cwd, "rev-parse", "--verify", "--quiet",
            "@{upstream}").returncode != 0:
        raise errors.PipelineError(
            "目前的分支沒有對應的 GitHub 分支。請先執行一次 "
            "git push --set-upstream origin <分支名稱>。")

    paths = [str(videos_dir / video_id) for video_id in ready_ids]
    if paths:
        _check(_git(cwd, "add", "--all", "--", *paths), "git add")
    if videos_dir.is_dir():
        # Deletions and changes of videos that are already in git.
        _check(_git(cwd, "add", "--update", "--", str(videos_dir)),
               "git add")
    staged = _git(cwd, "diff", "--cached", "--quiet", "--", str(videos_dir))
    if staged.returncode != 0:
        _check(_git(cwd, "commit", "--quiet", "--only", "-m", "Sync videos",
                    "--", str(videos_dir)), "git commit")

    _check(_git(cwd, "fetch", "--quiet"), "git fetch")
    pulled = _count(cwd, "HEAD..@{upstream}")
    if pulled:
        rebase = _git(cwd, "rebase", "--quiet", "--autostash", "@{upstream}")
        if rebase.returncode != 0:
            _git(cwd, "rebase", "--abort")
            raise errors.PipelineError(
                "同步失敗：這台電腦和 GitHub 上改了同一個檔案，無法自動合併。"
                f"請在終端機用 git pull 處理。\n{_tail(rebase)}")
    pushed = _count(cwd, "@{upstream}..HEAD")
    if pushed:
        _check(_git(cwd, "push", "--quiet"), "git push")
    return {"pulled": pulled, "pushed": pushed}


def has_update(videos_dir):
    """Fetch, and tell whether GitHub has commits that are not here.

    :raises errors.PipelineError: when the app cannot install them by
        itself, with a message for the UI.
    """
    cwd = _existing(videos_dir)
    if _git(cwd, "rev-parse", "--verify", "--quiet",
            "@{upstream}").returncode != 0:
        return False
    if _git(cwd, "fetch", "--quiet").returncode != 0:
        raise errors.PipelineError("無法連線到 GitHub，稍後會再試。")
    if not _count(cwd, "HEAD..@{upstream}"):
        return False
    packages = _git(cwd, "diff", "--name-only", "HEAD...@{upstream}", "--",
                    *_PACKAGE_FILES)
    _check(packages, "git diff")
    if packages.stdout.strip():
        raise errors.PipelineError(
            "新版本需要安裝套件。請關掉程式，執行 git pull 和 make install，"
            "再重新啟動。")
    return True


def apply_update(videos_dir):
    """Move the branch to what ``has_update`` fetched.

    Nobody watches this, so git refuses instead of stashing the changes of
    the user, and nothing is pushed.

    :raises errors.PipelineError: with a message for the UI.
    """
    cwd = _existing(videos_dir)
    if _count(cwd, "@{upstream}..HEAD"):
        result = _git(cwd, "rebase", "--quiet", "--no-autostash",
                      "@{upstream}")
        if result.returncode != 0:
            _git(cwd, "rebase", "--abort")
    else:
        result = _git(cwd, "merge", "--quiet", "--ff-only", "@{upstream}")
    if result.returncode != 0:
        raise errors.PipelineError(
            "這台電腦有還沒同步的修改，沒有自動更新。請按「⇅ 同步」。\n"
            f"{_tail(result)}")


def remote_ids(videos_dir):
    """Return the ids of the videos on the remote branch.

    It only saves double work, so a failure gives an empty set.
    """
    try:
        if _git(videos_dir, "fetch", "--quiet").returncode != 0:
            return set()
        # Without the slash, git names the folder and not its content.
        listing = _git(
            videos_dir, "ls-tree", "--name-only", "@{upstream}", "./")
    except (OSError, subprocess.SubprocessError):
        _LOG.exception("listing the videos on GitHub failed")
        return set()
    if listing.returncode != 0:
        return set()
    return {line.strip("/").split("/")[-1]
            for line in listing.stdout.splitlines()}


def _existing(folder):
    """Return ``folder`` or its nearest parent that exists."""
    while not folder.is_dir():
        folder = folder.parent
    return folder


def _count(cwd, revisions):
    result = _git(cwd, "rev-list", "--count", revisions)
    _check(result, "git rev-list")
    return int(result.stdout.strip())


def _check(result, what):
    if result.returncode != 0:
        raise errors.PipelineError(f"同步失敗（{what}）：{_tail(result)}")


def _tail(result):
    return (result.stderr or result.stdout).strip()[-300:]

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
