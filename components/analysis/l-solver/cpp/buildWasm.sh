#!/usr/bin/env bash
# Builds cpp/lSolver.cpp into cpp/built/lSolver.{js,wasm}. The output is
# committed, so nothing else needs emcc. STACK_SIZE is headroom over
# Emscripten's 64 KB default (madil4/awatif#619).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export EMSDK_PYTHON="${EMSDK_PYTHON:-$HOME/Applications/emsdk/python/3.13.3_64bit/bin/python3}"
EMXX="${EMXX:-$HOME/Applications/emsdk/upstream/emscripten/em++}"
EIGEN="${EIGEN3_INCLUDE_DIR:-$HOME/Applications/eigen}"
mkdir -p "$DIR/built"
"$EMXX" "$DIR/lSolver.cpp" -o "$DIR/built/lSolver.js" \
  -O3 -s ASSERTIONS -s ALLOW_MEMORY_GROWTH -s STACK_SIZE=1MB -s MODULARIZE -s EXPORT_ES6 \
  -s EXPORTED_FUNCTIONS=_malloc,_free,_lSolve \
  -s EXPORTED_RUNTIME_METHODS=HEAPF64,HEAPU32,HEAPU8,HEAP32 \
  -I "$EIGEN"
