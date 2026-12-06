#!/usr/bin/env bash
# Linux / macOS: ilk çalıştırmada sanal ortamı kurar, sonra veriyi işleyip uygulamayı açar.
set -e
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv
  .venv/bin/pip install -q -r requirements.txt
fi
exec .venv/bin/python build.py "$@"
