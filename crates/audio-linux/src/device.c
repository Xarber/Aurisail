// SPDX-License-Identifier: AGPL-3.0-only
#include "local.h"

int32_t aur_list(void *ctx,aur_visit visit){
    if (!visit || !ctx) return AUR_TARGET;
    // A native PipeWire server takes priority over its Pulse compatibility service.
    int result = pipe_inventory(ctx,visit);
    if(result==AUR_PLATFORM)return pulse_inventory(ctx,visit);
    return result;
}
int32_t aur_start(const char *source,const char *output,uint32_t rate,void *ctx,aur_process process,void **result){
    if (!source || !output || !ctx || !process || !result) return AUR_TARGET;
    *result=NULL;
    bool use_pulse=strncmp(source,"pulse-stream:",13)==0;
    if(use_pulse?strncmp(output,"pulse-output:",13)!=0:
                 strncmp(source,"pw-stream:",10)||strncmp(output,"pw-output:",10))return AUR_TARGET;
    struct route *r=calloc(1,sizeof(*r));
    if(!r)return AUR_DRIVER;
    r->pulse=use_pulse; r->owner=ctx; r->process=process; r->rate=rate;
    r->input=source; r->output=output;
    int status=use_pulse?pulse_start(r):pipe_start(r);
    r->input=NULL; r->output=NULL;
    if(status==AUR_OK||aur_stop(r)!=AUR_OK)*result=r;
    return status;
}
int32_t aur_status(void *handle){
    if(!handle)return AUR_LOST;
    struct route *r=handle;
    return r->pulse?pulse_status(r):pipe_status(r);
}
int32_t aur_stop(void *handle){
    if(!handle)return AUR_OK;
    struct route *r=handle;
    int status=r->pulse?pulse_stop(r):pipe_stop(r);
    if(status==AUR_OK)free(r);
    return status;
}
