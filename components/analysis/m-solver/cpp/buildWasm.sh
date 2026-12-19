#!/usr/bin/env bash
# Builds cpp/mSolver.cpp into cpp/built/mSolver.{js,wasm}. The output is
# committed, so nothing else needs emcc. Same toolchain layout as
# ../l-solver/cpp/buildWasm.sh. SINGLE_FILE embeds the wasm in the .js so the
# module is one file that runs in Node without a bundler.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EMXX="${EMXX:-$HOME/Applications/emsdk/upstream/emscripten/em++}"
EIGEN="${EIGEN3_INCLUDE_DIR:-$HOME/Applications/eigen}"
mkdir -p "$DIR/built"
"$EMXX" "$DIR/mSolver.cpp" -o "$DIR/built/mSolver.js" \
  -O3 -s ASSERTIONS -s ALLOW_MEMORY_GROWTH -s STACK_SIZE=1MB -s MODULARIZE -s EXPORT_ES6 \
  -s SINGLE_FILE -s ENVIRONMENT=node,web \
  -s EXPORTED_FUNCTIONS=_malloc,_free,_mSolve \
  -s EXPORTED_RUNTIME_METHODS=HEAPF64,HEAPU32,HEAPU8,HEAP32 \
  -I "$EIGEN"
