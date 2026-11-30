#!/bin/bash
# Double-click in Finder to open the app: update, install, start, open the
# browser.
cd "$(dirname "$0")" || exit 1
PY=
for candidate in .venv/bin/python python3.13 python3.12 \
        /opt/homebrew/bin/python3.13 python3; do
    if command -v "$candidate" >/dev/null 2>&1; then
        PY=$candidate
        break
    fi
done
if [ -z "$PY" ]; then
    echo "✖ 找不到 Python，請先執行 brew install python@3.13。"
    read -r -p "按 Enter 關閉視窗…"
    exit 1
fi
"$PY" scripts/start.py || read -r -p "按 Enter 關閉視窗…"
