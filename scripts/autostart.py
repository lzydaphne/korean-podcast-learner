"""Start the app at login, on macOS with launchd and on Windows from the
Startup folder.

Usage: autostart.py on PYTHON APP BACKEND_HOST BACKEND_PORT HOST
       autostart.py off
"""

import os
import pathlib
import plistlib
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
LABEL = "korean-podcast-learner"
LOG = ROOT / "data" / "autostart.log"
URL = "http://127.0.0.1:5173/"


def command(argv):
    python = shutil.which(argv[0]) or argv[0]
    return [python, str(ROOT / "scripts" / "run.py"), python, *argv[1:]]


def launch_agent(argv, env):
    """Return the launchd property list.

    launchd has a minimal PATH, which lacks npm, ffmpeg, and claude, so the
    one of the terminal is kept.
    """
    kept = {key: value for key, value in env.items()
            if key == "PATH" or key.startswith("PODCAST_LEARNER_")}
    return plistlib.dumps({
        "Label": LABEL,
        "ProgramArguments": command(argv),
        "WorkingDirectory": str(ROOT),
        "EnvironmentVariables": kept,
        "RunAtLoad": True,
        "StandardOutPath": str(LOG),
        "StandardErrorPath": str(LOG),
    })


def startup_script(argv):
    """Return a VBScript that runs the app without a console window."""
    line = f'{subprocess.list2cmdline(command(argv))} > "{LOG}" 2>&1'
    quoted = f'cmd /c "{line}"'.replace('"', '""')
    return (
        'Set shell = CreateObject("WScript.Shell")\r\n'
        f'shell.CurrentDirectory = "{ROOT}"\r\n'
        f'shell.Run "{quoted}", 0, False\r\n')


def _mac(argv):
    path = (pathlib.Path.home() / "Library" / "LaunchAgents"
            / f"{LABEL}.plist")
    domain = f"gui/{os.getuid()}"
    subprocess.run(["launchctl", "bootout", f"{domain}/{LABEL}"],
                   stderr=subprocess.DEVNULL, check=False)
    if argv is None:
        path.unlink(missing_ok=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(launch_agent(argv, os.environ))
    subprocess.run(["launchctl", "bootstrap", domain, str(path)], check=True)
    home = pathlib.Path.home()
    if any(ROOT.is_relative_to(home / name)
           for name in ("Desktop", "Documents", "Downloads")):
        print("注意：專案放在 macOS 保護的資料夾裡。如果打不開，"
              "請把專案移到家目錄下再執行一次。")


def _windows(argv):
    path = (pathlib.Path(os.environ["APPDATA"]) / "Microsoft" / "Windows"
            / "Start Menu" / "Programs" / "Startup" / f"{LABEL}.vbs")
    if argv is None:
        path.unlink(missing_ok=True)
        return
    # Windows Script Host reads UTF-16, which any folder name fits in.
    path.write_text(startup_script(argv), encoding="utf-16", newline="")
    subprocess.Popen(["wscript", str(path)])


def main(argv):
    sys.stdout.reconfigure(errors="replace")
    install = {"darwin": _mac, "win32": _windows}.get(sys.platform)
    if install is None:
        sys.exit("自動啟動只支援 macOS 和 Windows。")
    if argv[0] == "off":
        install(None)
        print("已取消自動啟動。")
        return
    LOG.parent.mkdir(exist_ok=True)
    install(argv[1:])
    print(f"已設定登入後自動啟動，現在也已經啟動：{URL}")
    print(f"之後不用再執行 make run。紀錄檔：{LOG}")


if __name__ == "__main__":
    main(sys.argv[1:])

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
