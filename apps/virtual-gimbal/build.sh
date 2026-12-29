#!/usr/bin/env bash
# Builds engine.js (WebAssembly embedded) from firmware/ and sim/. Needs Emscripten's emcc on PATH or in EMCC.
# With the emsdk in ../../.tools (see README.md), on Windows with Git Bash:
#   EMSDK_PYTHON="$PWD/../../.tools/emsdk/python/3.13.3_64bit/python.exe" EMCC=../../.tools/emsdk/upstream/emscripten/emcc.exe ./build.sh
# or: docker run --rm -v "$PWD:/src" emscripten/emsdk ./build.sh
set -euo pipefail
cd "$(dirname "$0")"
"${EMCC:-emcc}" -O2 -Wall -Wextra -Werror -Wno-unused-command-line-argument -std=gnu11 -Ifirmware firmware/*.c sim/*.c -o engine.js \
  -sMODULARIZE -sEXPORT_ES6 -sEXPORT_NAME=createEngine -sSINGLE_FILE -sENVIRONMENT=web,node \
  -sEXPORTED_RUNTIME_METHODS=HEAPF32
