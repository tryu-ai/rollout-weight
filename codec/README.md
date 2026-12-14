# Embedded Zstandard decoder

The CLI and browser share the same small WebAssembly decoder for Zstd streams. This makes frame-end checks and support for concatenated frames consistent, including on browsers without native Zstd decompression. A truncated final frame must fail even when earlier records are valid. See the historical [Node issue](https://github.com/nodejs/node/issues/64592) for why the tests include that case.

[Zstandard v1.6.0](https://github.com/meta/zstd/releases/tag/v1.6.0) under its [BSD license](ZSTD-LICENSE). The archive `zstd-1.6.0.tar.gz` from that release has SHA-256 `2ba599ae2a257976278e7e71e998433a387bfd18aa7b78678229fd5d84f5e9b8`. The project builds the standard decoder and the bundled xxHash implementation from unmodified source files. No legacy formats, host imports or network callbacks. [bridge.c](bridge.c) supplies fixed input, output and workspace buffers and caps the window at 32 MiB. The module is in `decode.b64` for embedding in either standalone HTML page.

To rebuild, verify and unpack the upstream archive outside this repository. Use [Zig 0.14.1](https://ziglang.org/download/) on PATH, or set `ZIG` to the compiler executable. From the repository root run the following commands with the unpacked path substituted.

```sh
sh codec/compile.sh ../zstd-1.6.0
python3 build.py --check
node --test tests/scan.cjs
```

Expected decoded module SHA-256 is `03806c1c18e88208e3d7b65982e381bddff43666f7e3fc2d25a3fb43a9a6ee83`. Python and the CLI verify it before embedding or instantiating the module. An offline user can review and rebuild the full application from the repository. A downloaded HTML page still depends on the integrity of that file.
