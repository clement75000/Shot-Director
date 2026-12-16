#!/usr/bin/env bash
# Builds the standalone WASM module against the MSFS 2020 SDK (it also runs in MSFS 2024).
#
#   MSFS_SDK=/path/to/sdk ./wasm/build-wasm.sh [version]
#
# MSFS_SDK is the SDK root (the folder holding WASM/ and "SimConnect SDK/"); in CI it comes from
# Navigraph's cargo-msfs. CLANG / WASM_LD pick the compiler (clang 17: newer releases produce
# modules MSFS refuses). On Windows the SDK's own WASM/llvm/bin/clang-cl.exe and wasm-ld.exe work
# too (scripts/build-local.ps1 uses them). The SDK is never committed or redistributed.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
version="${1:-0.0.0-dev}"
sdk="${MSFS_SDK:?set MSFS_SDK to the MSFS SDK root}"
clang="${CLANG:-clang-17}"
clang_cmd=("$clang")
# clang-cl takes MSVC-style flags by default; the flags below are GCC-style.
[[ "$(basename "$clang")" == clang-cl* ]] && clang_cmd+=(--driver-mode=gcc)
wasm_ld="${WASM_LD:-wasm-ld-17}"
out_dir="${OUT_DIR:-$here/build/wasm}"

sysroot="$sdk/WASM/wasi-sysroot"
for required in "$sdk/WASM/include" "$sysroot" "$sdk/SimConnect SDK/include"; do
  if [[ ! -d "$required" ]]; then
    echo "error: $required not found; the SDK root has:" >&2
    ls -la "$sdk" >&2 || true
    exit 1
  fi
done

builtins="$(find "$sdk/WASM" -name 'libclang_rt.builtins-wasm32.a' | head -n 1)"
if [[ -z "$builtins" ]]; then
  echo "error: libclang_rt.builtins-wasm32.a not found under $sdk/WASM" >&2
  exit 1
fi

mkdir -p "$out_dir/obj"

cflags=(
  --target=wasm32-unknown-wasi
  "--sysroot=$sysroot"
  -std=c++17 -O2
  -D_MSFS_WASM=1 -D__wasi__ -D_LIBCPP_HAS_NO_THREADS -D_WINDLL
  "-DSD_VERSION=\"$version\""
  -fno-exceptions -fms-extensions -fvisibility=hidden
  -ffunction-sections -fdata-sections -fno-stack-protector
  # The MVP plus bulk memory, as the SDK's own clang (LLVM 15) builds. Clang 16 and later also use
  # sign-ext and mutable-globals by default, and MSFS 2020 then skips the module without a word
  # (seen 2026-12-14). scripts/assemble-package.ts refuses a module that uses anything else.
  -mcpu=mvp -mbulk-memory
  -Wall -Wextra -Werror -Wno-unused-parameter
  # SimConnect.h marks callbacks __stdcall (CALLBACK), meaningless on wasm32: allowed, and the
  # SDK is included as system headers so its own warnings don't fail our build.
  -Wno-ignored-attributes
  -isystem "$sdk/WASM/include"
  -isystem "$sdk/SimConnect SDK/include"
  -I "$here/src/core"
)

objects=()
for src in "$here"/src/core/*.cpp "$here"/src/module/*.cpp; do
  obj="$out_dir/obj/$(basename "${src%.cpp}").o"
  echo "  CXX $(basename "$src")"
  "${clang_cmd[@]}" "${cflags[@]}" -c "$src" -o "$obj"
  objects+=("$obj")
done

# What the simulator's loader calls besides module_init/module_deinit, as the SDK's own build
# exports them. --export-dynamic alone misses these: they are hidden symbols of the SDK's libc. The
# sim copies data (CommBus messages, strings) into the module with malloc/free, runs the static
# constructors through __wasm_call_ctors, and manages the paged heap (the commit_pages import)
# through the last five. Without them the module is found but never starts.
exports=(
  --export=malloc --export=free --export=__wasm_call_ctors
  --export-if-defined=mallinfo --export-if-defined=mchunkit_begin
  --export-if-defined=mchunkit_next --export-if-defined=get_pages_state
  --export-if-defined=mark_decommit_pages
)

echo "  LD  shot-director.wasm"
"$wasm_ld" \
  --no-entry --allow-undefined --export-dynamic --export-table "${exports[@]}" \
  --gc-sections --strip-debug -O2 \
  -L "$sysroot/lib/wasm32-wasi" \
  -lc++ -lc++abi -lc \
  "${objects[@]}" "$builtins" \
  -o "$out_dir/shot-director.wasm"

ls -l "$out_dir/shot-director.wasm"
