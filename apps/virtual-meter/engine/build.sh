#!/usr/bin/env bash
# Builds ../public/engine.js (WebAssembly embedded). Needs Emscripten's emcc on PATH,
# or run it in Docker from the repository root:
#   docker run --rm -v "$PWD:/src" emscripten/emsdk apps/virtual-meter/engine/build.sh
# Unchanged Gurux files are reused from engine/build/. JOBS sets the parallelism.
set -euo pipefail
cd "$(dirname "$0")"
export EMCC=${EMCC:-emcc}
mkdir -p build
compile() {
  o="build/$(basename "$1" .c).o"
  if [ "$o" -nt "$1" ] && [ "$o" -nt build.sh ]; then return 0; fi
  "$EMCC" -Oz -flto -DNDEBUG -Igurux/include -c "$1" -o "$o"
}
export -f compile
cores=$(nproc 2>/dev/null || echo 4)
printf '%s\0' meter.c gurux/src/*.c | xargs -0 -P "${JOBS:-$(( (cores + 1) / 2 ))}" -I{} bash -c 'compile "$1"' _ {}
"$EMCC" -Oz -flto build/*.o -o ../public/engine.js \
  -sMODULARIZE -sEXPORT_NAME=createEngine -sSINGLE_FILE -sENVIRONMENT=web,node \
  -sALLOW_MEMORY_GROWTH -sINCOMING_MODULE_JS_API=onFrame \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,UTF8ToString,stringToNewUTF8
