/* SPDX-License-Identifier: Apache-2.0
 * Fixed memory. One module per file, no host callbacks or allocator.
 * Links the BSD-licensed Zstandard decoder (see ZSTD-LICENSE).
 */
#define ZSTD_STATIC_LINKING_ONLY
#include <zstd.h>
#include <stddef.h>
#include <stdlib.h>

#define API(name) __attribute__((export_name(#name)))
enum { BATCH = 256 * 1024, LOG_WINDOW = 25 };
static unsigned char arena[(1u << LOG_WINDOW) + 1024 * 1024] __attribute__((aligned(16)));
static unsigned char inbuf[BATCH];
static unsigned char outbuf[BATCH];
static ZSTD_DStream* stream;
static size_t consumed, written;

/* Unused by the static decoder. Refuse any dynamic allocation request. */
void* malloc(size_t n) { (void)n; return NULL; }
void* calloc(size_t n, size_t sz) { (void)n; (void)sz; return NULL; }
void free(void* p) { (void)p; }

API(openDecoder) int openDecoder(void) {
    if (ZSTD_estimateDStreamSize(1u << LOG_WINDOW) > sizeof arena) return 0;
    stream = ZSTD_initStaticDStream(arena, sizeof arena);
    return stream && !ZSTD_isError(ZSTD_DCtx_setParameter(stream, ZSTD_d_windowLogMax, LOG_WINDOW));
}
API(inputPtr) unsigned char* inputPtr(void) { return inbuf; }
API(outputPtr) unsigned char* outputPtr(void) { return outbuf; }
API(capacity) size_t capacity(void) { return BATCH; }
API(used) size_t used(void) { return consumed; }
API(made) size_t made(void) { return written; }

/* -1 error, 0 exact end of one frame, 1 more input or output pending. */
API(step) int step(size_t pos, size_t size) {
    if (!stream || pos > size || size > BATCH) return -1;
    ZSTD_inBuffer in = {inbuf, size, pos};
    ZSTD_outBuffer out = {outbuf, BATCH, 0};
    size_t code = ZSTD_decompressStream(stream, &out, &in);
    if (ZSTD_isError(code)) return -1;
    consumed = in.pos;
    written = out.pos;
    return code != 0;
}
