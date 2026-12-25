# Drive both halves of the repository from the root: the Python backend in
# backend/ and the React frontend in frontend/.

ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
BACKEND := $(ROOT)/backend
FRONTEND := $(ROOT)/frontend

# Use the virtual environment in .venv/ when there is one. Windows keeps
# its Python in Scripts/ and has no python3 command.
ifeq ($(OS),Windows_NT)
SYSTEM_PYTHON := python
else
SYSTEM_PYTHON := python3
endif
PYTHON ?= $(firstword $(wildcard $(ROOT)/.venv/bin/python \
	$(ROOT)/.venv/Scripts/python.exe) $(SYSTEM_PYTHON))
# Extras of the backend package to install. Add "whisper" on Apple Silicon
# for local speech-to-text: make pyinstall PYEXTRAS=dev,whisper
PYEXTRAS ?= dev
FLAKE8 ?= $(PYTHON) -m flake8
NPM ?= npm

# PYTHONPATH lets the in-tree package import without installation. make
# exports it, so the recipes need no shell syntax and also run in cmd.exe.
export PYTHONPATH := $(BACKEND)

BACKEND_APP ?= podcast_learner.app:app
# 0.0.0.0 lets a phone on the same network open the app.
HOST ?= 0.0.0.0
BACKEND_HOST ?= $(HOST)
BACKEND_PORT ?= 8000

PYTEST_OPTS ?=

.PHONY: default
default: help

.PHONY: help
help:
	@echo "Backend:  pyinstall screen-remote serve pytest flake8"
	@echo "Frontend: npminstall dev build site vitest e2e eslint tsc"
	@echo "Both:     install run autostart autostart-off test lint checktws"

# Install

.PHONY: install
install: pyinstall npminstall

.PHONY: pyinstall
pyinstall:
	$(PYTHON) -m pip install -e "$(BACKEND)[$(PYEXTRAS)]"

# Prepare the GPU of another computer to read the subtitles in the picture:
# make screen-remote SCREEN_SSH=<host of ~/.ssh/config>
.PHONY: screen-remote
screen-remote:
	$(PYTHON) -m podcast_learner.remote_screen $(SCREEN_SSH)

.PHONY: npminstall
npminstall:
	cd $(FRONTEND) && $(NPM) install

# Run

# Start the backend and the frontend together. Ctrl-C stops both, and so
# does either one exiting. Make on Windows runs recipes with cmd.exe, which
# has no trap or job control, so a Python script does the same work there.
.PHONY: run
ifeq ($(OS),Windows_NT)
run:
	$(PYTHON) $(ROOT)/scripts/run.py $(PYTHON) $(BACKEND_APP) \
		$(BACKEND_HOST) $(BACKEND_PORT) $(HOST)
else
run:
	@trap 'kill 0' INT TERM EXIT; \
	$(MAKE) --no-print-directory serve & backend=$$!; \
	$(MAKE) --no-print-directory dev & frontend=$$!; \
	while kill -0 $$backend 2>/dev/null && kill -0 $$frontend 2>/dev/null; \
		do sleep 1; done
endif

# Start the app at every login, without a terminal window.
.PHONY: autostart
autostart:
	$(PYTHON) $(ROOT)/scripts/autostart.py on $(PYTHON) $(BACKEND_APP) \
		$(BACKEND_HOST) $(BACKEND_PORT) $(HOST)

.PHONY: autostart-off
autostart-off:
	$(PYTHON) $(ROOT)/scripts/autostart.py off

.PHONY: serve
serve:
	cd $(BACKEND) && $(PYTHON) -m uvicorn $(BACKEND_APP) \
		--reload --host $(BACKEND_HOST) --port $(BACKEND_PORT)

.PHONY: dev
dev:
	cd $(FRONTEND) && $(NPM) run dev -- --host $(HOST)

.PHONY: build
build:
	cd $(FRONTEND) && $(NPM) run build

# The read-only copy for a static host, with the analyses in data/videos/.
.PHONY: site
site:
	cd $(FRONTEND) && $(NPM) run build -- --mode static --outDir dist-site

# Test

.PHONY: test
test: pytest vitest

.PHONY: pytest
pytest:
	cd $(BACKEND) && $(PYTHON) -m pytest $(PYTEST_OPTS) tests/

.PHONY: vitest
vitest:
	cd $(FRONTEND) && $(NPM) run test

.PHONY: e2e
e2e:
	cd $(FRONTEND) && $(NPM) run test:e2e

# Lint

.PHONY: lint
lint: flake8 checktws eslint tsc

.PHONY: flake8
flake8:
	@$(PYTHON) -m flake8 --version >/dev/null 2>&1 || { \
		echo "Error: flake8 not found for $(PYTHON)."; \
		echo "  Install: make pyinstall"; \
		exit 1; \
	}
	cd $(ROOT) && $(FLAKE8) backend scripts

.PHONY: checktws
checktws:
	@git -C $(ROOT) grep --untracked -nIE '[[:blank:]]+$$' -- \
		':!frontend/package-lock.json' ':!data/'; \
	rc=$$?; \
	if [ $$rc -eq 0 ]; then \
		echo "Error: trailing whitespace found."; exit 1; \
	elif [ $$rc -ne 1 ]; then \
		echo "Error: git grep failed (exit $$rc)."; exit $$rc; \
	fi

.PHONY: eslint
eslint:
	cd $(FRONTEND) && $(NPM) run lint

.PHONY: tsc
tsc:
	cd $(FRONTEND) && npx tsc -b --pretty false

# vim: set ff=unix fenc=utf8 noet sw=8 ts=8 sts=8:
