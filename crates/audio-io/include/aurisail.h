// SPDX-License-Identifier: AGPL-3.0-only
#ifndef AURISAIL_DEVICE_H
#define AURISAIL_DEVICE_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif

enum {
    AUR_OK = 0, AUR_PLATFORM, AUR_TARGET, AUR_ACCESS, AUR_FORMAT,
    AUR_DRIVER, AUR_CALLBACK, AUR_LOST, AUR_TIMEOUT, AUR_IN_USE, AUR_PRESSURE
};
enum { AUR_APP = 1, AUR_CABLE = 2, AUR_OUTPUT = 3 };
enum { AUR_GAP = 1, AUR_LIMIT = 8192 };
// The discovery visitor runs synchronously. Key and label are borrowed UTF-8 strings.
// The host must independently confirm a selected route before starting.
typedef void (*aur_visit)(void *context, int32_t role, const char *key,
                          const char *label, uint32_t rate);
// process temporarily borrows an exclusive, aligned interleaved stereo block.
// A nonzero result must silence the block and end the route.
typedef int32_t (*aur_process)(void *context, float *stereo, uint32_t frames, uint32_t flags);
int32_t aur_list(void *context, aur_visit visit);
// Set *handle to NULL on failure unless cleanup must be retried off the callback thread.
int32_t aur_start(const char *source, const char *output, uint32_t rate,
                  void *context, aur_process process, void **handle);
int32_t aur_status(void *handle);
// Only AUR_OK releases the owner. Never free context before a successful stop.
int32_t aur_stop(void *handle);
#ifdef __cplusplus
}
#endif
#endif
