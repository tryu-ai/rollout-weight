#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Pass the path of an unpacked, verified Zstandard 1.6.0 release.
set -eu
lib="$(cd "$1/lib" && pwd)"
cd "$(dirname "$0")"
zig="${ZIG:-zig}"
test "$("$zig" version)" = 0.14.1
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
"$zig" cc -target wasm32-freestanding -Iheaders -mbulk-memory -nostdlib -O3 -DNDEBUG -flto \
    -DZSTD_LEGACY_SUPPORT=0 -DZSTD_DISABLE_ASM \
    -DZSTD_NO_TRACE -ffreestanding -I"$lib" \
    -Wl,--no-entry -Wl,--export-memory -Wl,--strip-all \
    -Wl,--max-memory=37748736 \
    bridge.c "$lib"/common/entropy_common.c "$lib"/common/error_private.c \
    "$lib"/common/fse_decompress.c "$lib"/common/xxhash.c "$lib"/common/zstd_common.c \
    "$lib"/decompress/*.c -o "$tmp"

python3 - "$tmp" <<'PY3'
import base64, hashlib, pathlib, sys
raw = pathlib.Path(sys.argv[1]).read_bytes()
print('Decoder SHA-256', hashlib.sha256(raw).hexdigest())
pathlib.Path('decode.b64').write_bytes(base64.encodebytes(raw))
PY3
