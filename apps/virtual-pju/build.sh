#!/usr/bin/env bash
# Builds public/engine.js (WebAssembly embedded) from firmware/ and sim/. Needs Emscripten's emcc on PATH, or:
#   docker run --rm -v "$PWD:/src" emscripten/emsdk ./build.sh
set -euo pipefail
cd "$(dirname "$0")"
"${EMCC:-emcc}" -O2 -Wall -Wextra -Werror -Wno-unused-command-line-argument -std=gnu11 -Ifirmware firmware/*.c sim/sim.c -o public/engine.js \
  -sMODULARIZE -sEXPORT_NAME=createEngine -sSINGLE_FILE -sENVIRONMENT=web,node \
  -sINCOMING_MODULE_JS_API=onFrame -sEXPORTED_RUNTIME_METHODS=HEAP32
