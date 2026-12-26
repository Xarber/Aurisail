// SPDX-License-Identifier: AGPL-3.0-only
#pragma once
#include "aurisail.h"
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>
#include <stdatomic.h>
#include <stdio.h>
#include <unistd.h>

struct route {
   const char *input, *output;
   uint32_t rate;
   aur_process process;
   void *owner;
   void *impl;
   bool pulse;
};
int pipe_inventory(void *ctx, aur_visit visit);
int pipe_start(struct route *route);
int pipe_status(struct route *route);
int pipe_stop(struct route *route);
int pulse_inventory(void *ctx, aur_visit visit);
int pulse_start(struct route *route);
int pulse_status(struct route *route);
int pulse_stop(struct route *route);
