"""Commit and push the data of one video with git, or take it from git.

The analyses of videos are kept in the repository, so a finished video
reaches GitHub without a manual commit. Only the folder of that video is
committed; the rest of the working tree is left as it is.
"""

import logging
import subprocess

from podcast_learner import errors

_LOG = logging.getLogger(__name__)
_TIMEOUT = 120


def _git(cwd, *args):
    return subprocess.run(
        ["git", *args], cwd=cwd, capture_output=True, text=True,
        timeout=_TIMEOUT, check=False)


def publish(folder, message):
    """Commit the changes under ``folder`` and push the current branch.

    A deleted folder commits its removal. Failures are logged, never
    raised: the video works without being published.

    :returns: True when the commit reached the remote.
    """
    # A deleted folder cannot be the working directory of git.
    cwd = folder if folder.is_dir() else folder.parent
    while not cwd.is_dir():
        cwd = cwd.parent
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

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
