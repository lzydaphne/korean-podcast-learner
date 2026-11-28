"""Commit and push the data of one video with git.

The analyses of videos are kept in the repository, so a finished video
reaches GitHub without a manual commit. Only the folder of that video is
committed; the rest of the working tree is left as it is.
"""

import logging
import subprocess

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

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
