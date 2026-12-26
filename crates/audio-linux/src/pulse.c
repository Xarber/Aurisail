// SPDX-License-Identifier: AGPL-3.0-only
// Existing non-default null sink only. Never open an unscoped monitor.
#include "local.h"
#include <pulse/pulseaudio.h>
#include <pthread.h>
#include <time.h>

#define COUNT 128
struct sink {
    bool cable;
    unsigned users;
    uint32_t id, rate, client, input, monitor;
    char name[256], label[256], monitor_name[256], key[288], app[256];
};
struct pulse {
    pa_mainloop *loop;
    pa_context *context;
    pa_stream *in,*out;
    pthread_t thread;
    bool started, subscribed, gap, changed;
    atomic_int fault;
    atomic_bool quitting;
    struct sink sinks[COUNT],*source,*output;
    size_t count;
    char fallback[256];
    unsigned full;
    struct route *route;
    float frames[AUR_LIMIT*2];
};
static int64_t millis(void){
    struct timespec time;
    clock_gettime(CLOCK_MONOTONIC,&time);
    return 1000LL*time.tv_sec + time.tv_nsec/1000000;
}
static bool copy(char *to,size_t size,const char *src){
    if(!src||!*src||strlen(src)>=size)return false;
    memcpy(to,src,strlen(src)+1);
    return true;
}
static int step(struct pulse *p,int64_t until){
    if(atomic_load(&p->fault))return atomic_load(&p->fault);
    if(millis()>=until)return AUR_TIMEOUT;
    if(pa_mainloop_iterate(p->loop,0,NULL)<0)return AUR_DRIVER;
    if(!PA_CONTEXT_IS_GOOD(pa_context_get_state(p->context)))return AUR_LOST;
    struct timespec pause={0,1000000};
    nanosleep(&pause,NULL);
    return atomic_load(&p->fault);
}
static int wait_operation(struct pulse *p,pa_operation *op){
    if(!op)return AUR_DRIVER;
    int64_t until=millis()+1500;
    int status=AUR_OK;
    while(pa_operation_get_state(op)==PA_OPERATION_RUNNING){
        status=step(p,until);
        if(status){pa_operation_cancel(op);break;}
    }
    if(!status&&pa_operation_get_state(op)!=PA_OPERATION_DONE)status=AUR_DRIVER;
    pa_operation_unref(op);
    return status;
}
static void server(pa_context *ctx,const pa_server_info *i,void *data){
    (void)ctx;
    struct pulse *p=data;
    if(!i||!copy(p->fallback,sizeof(p->fallback),i->default_sink_name))
        atomic_store(&p->fault,AUR_TARGET);
}
static void sink_added(pa_context *ctx,const pa_sink_info *i,int end,void *data){
    (void)ctx;
    struct pulse *p=data;
    if(end<0||(!end&&p->count>=COUNT)){atomic_store(&p->fault,AUR_DRIVER);return;}
    if(end||!i||!i->name||!i->driver||i->sample_spec.channels!=2||
        (i->flags&PA_SINK_NETWORK)||i->sample_spec.rate<8000||i->sample_spec.rate>192000)return;
    bool cable=!strcmp(i->driver,"module-null-sink.c")||!strcmp(i->driver,"module-null-sink");
    if(cable){
        if(!strcmp(i->name,p->fallback)||i->monitor_source==PA_INVALID_INDEX)return;
    }else if(!(i->flags&PA_SINK_HARDWARE))return;
    struct sink *s=&p->sinks[p->count];
    if(!copy(s->name,sizeof(s->name),i->name)||!copy(s->label,sizeof(s->label),i->description))return;
    s->id=i->index;s->rate=i->sample_spec.rate;s->cable=cable;
    if(cable){
        s->monitor=i->monitor_source;
        if(!copy(s->monitor_name,sizeof(s->monitor_name),i->monitor_source_name))return;
    }else snprintf(s->key,sizeof(s->key),"pulse-output:%s",i->name);
    p->count++;
}
static void input_added(pa_context *ctx,const pa_sink_input_info *i,int end,void *data){
    (void)ctx;
    struct pulse *p=data;
    if(end<0){atomic_store(&p->fault,AUR_DRIVER);return;}
    if(end||!i)return;
    for(size_t n=0;n<p->count;n++){
        struct sink *s=&p->sinks[n];
        if(!s->cable||s->id!=i->sink)continue;
        if(++s->users!=1||i->client==PA_INVALID_INDEX||i->index==PA_INVALID_INDEX||i->sample_spec.channels!=2)return;
        const char *app=pa_proplist_gets(i->proplist,PA_PROP_APPLICATION_NAME);
        if(!copy(s->app,sizeof(s->app),app))return;
        s->input=i->index;s->client=i->client;
        snprintf(s->key,sizeof(s->key),"pulse-stream:%u:%u:%u",i->index,i->client,i->sink);
    }
}
static void check_input(pa_context *ctx,const pa_sink_input_info *i,int end,void *data){
    (void)ctx;
    struct pulse *p=data;
    if(end<0){atomic_store(&p->fault,AUR_LOST);return;}
    if(!end&&i&&p->source){
        struct sink *s=p->source;
        if(i->index==s->input?(i->client!=s->client||s->id!=i->sink||i->sample_spec.channels!=2):
            s->id==i->sink)atomic_store(&p->fault,AUR_LOST);
    }
}
static void subscription(pa_context *ctx,pa_subscription_event_type_t event,uint32_t id,void *data){
    struct pulse *p=data;
    if(!p->source){p->changed=true;return;}
    unsigned facility=event&PA_SUBSCRIPTION_EVENT_FACILITY_MASK;
    bool removed=(event&PA_SUBSCRIPTION_EVENT_TYPE_MASK)==PA_SUBSCRIPTION_EVENT_REMOVE;
    if(facility==PA_SUBSCRIPTION_EVENT_SERVER ||
        (facility==PA_SUBSCRIPTION_EVENT_SINK && removed&&(id==p->source->id||id==p->output->id))){
        atomic_store(&p->fault,AUR_LOST);
    }else if(facility==PA_SUBSCRIPTION_EVENT_SINK_INPUT){
        if(removed){
            if(id==p->source->input)atomic_store(&p->fault,AUR_LOST);
        }else{
            pa_operation *op=pa_context_get_sink_input_info(ctx,id,check_input,p);
            if(op)pa_operation_unref(op);else atomic_store(&p->fault,AUR_LOST);
        }
    }
}
static void subscribed(pa_context *ctx,int ok,void *data){
    (void)ctx;
    ((struct pulse *)data)->subscribed=ok!=0;
}
static int discover(struct pulse *p,bool listen){
    if(!p)return AUR_DRIVER;
    atomic_init(&p->fault,AUR_OK);
    atomic_init(&p->quitting,false);
    p->loop=pa_mainloop_new();
    if(!p->loop)return AUR_DRIVER;
    p->context=pa_context_new(pa_mainloop_get_api(p->loop),"Aurisail local processing");
    if(!p->context||pa_context_connect(p->context,NULL,PA_CONTEXT_NOAUTOSPAWN,NULL)<0)return AUR_PLATFORM;
    int64_t until=millis()+1500;
    int status;
    while(pa_context_get_state(p->context)!=PA_CONTEXT_READY){
        if((status=step(p,until)))return status;
    }
    if(pa_context_is_local(p->context)!=1)return AUR_ACCESS;
    if(listen){
        pa_context_set_subscribe_callback(p->context,subscription,p);
        status=wait_operation(p,pa_context_subscribe(p->context,PA_SUBSCRIPTION_MASK_SINK_INPUT|
            PA_SUBSCRIPTION_MASK_SINK|PA_SUBSCRIPTION_MASK_SERVER,subscribed,p));
        if(status||!p->subscribed)return AUR_ACCESS;
        p->changed=false;
    }
    if((status=wait_operation(p,pa_context_get_server_info(p->context,server,p)))||
       (status=wait_operation(p,pa_context_get_sink_info_list(p->context,sink_added,p)))||
       (status=wait_operation(p,pa_context_get_sink_input_info_list(p->context,input_added,p))))return status;
    return p->changed?AUR_LOST:AUR_OK;
}
static void destroy(struct pulse *p){
    if(!p)return;
    if(p->in){pa_stream_disconnect(p->in);pa_stream_unref(p->in);}
    if(p->out){pa_stream_disconnect(p->out);pa_stream_unref(p->out);}
    if(p->context){pa_context_disconnect(p->context);pa_context_unref(p->context);}
    if(p->loop)pa_mainloop_free(p->loop);
    free(p);
}
static bool eligible(const struct sink *s){
    return *s->key&&(!s->cable||s->users==1);
}
int pulse_inventory(void *ctx,aur_visit visit){
    struct pulse *p=calloc(1,sizeof(*p));
    int status=discover(p,false);
    if(!status){
        for(size_t i=0;i<p->count;i++){
            const struct sink *s=&p->sinks[i];
            if(eligible(s))visit(ctx,s->cable?AUR_CABLE:AUR_OUTPUT,s->key,s->cable?s->app:s->label,s->rate);
        }
    }
    destroy(p);return status;
}

static bool ready(struct pulse *p){
    return pa_context_get_state(p->context)==PA_CONTEXT_READY&&
        pa_stream_get_state(p->in)==PA_STREAM_READY&&pa_stream_get_state(p->out)==PA_STREAM_READY&&
        pa_stream_get_device_index(p->in)==p->source->monitor&&pa_stream_get_monitor_stream(p->in)==p->source->input&&
        pa_stream_get_device_index(p->out)==p->output->id;
}
static void interrupted(pa_stream *s,void *data){
    (void)s;
    ((struct pulse *)data)->gap=true;
}
static void received(pa_stream *s,size_t available,void *data){
    (void)available;
    struct pulse *p=data;
    if(atomic_load(&p->fault)||atomic_load(&p->quitting))return;
    if(!ready(p)){atomic_store(&p->fault,AUR_LOST);return;}
    size_t size=0;
    const void *input=NULL;
    if(pa_stream_peek(s,&input,&size)<0){atomic_store(&p->fault,AUR_DRIVER);return;}
    if(!size)return;
    size_t room=pa_stream_writable_size(p->out);
    if(size%8||size>sizeof(p->frames)||room==(size_t)-1){
        atomic_store(&p->fault,AUR_FORMAT);
    }else if(!input||room<size){
        p->gap=true;
        if(++p->full>24)atomic_store(&p->fault,AUR_TIMEOUT);
    }else{
        p->full=0;
        memcpy(p->frames,input,size);
        if(p->route->process(p->route->owner,p->frames,(uint32_t)(size/8),p->gap?AUR_GAP:0))
            atomic_store(&p->fault,AUR_CALLBACK);
        else if(!atomic_load(&p->quitting)&&pa_stream_write(p->out,p->frames,size,NULL,0,PA_SEEK_RELATIVE)<0)
            atomic_store(&p->fault,AUR_DRIVER);
        memset(p->frames,0,size);
        p->gap=false;
    }
    if(pa_stream_drop(s)<0)atomic_store(&p->fault,AUR_DRIVER);
}
static void *pump(void *data){
    struct pulse *p=data;
    while(!atomic_load(&p->fault)&&!atomic_load(&p->quitting)){
        if(pa_mainloop_iterate(p->loop,1,NULL)<0||!ready(p))atomic_store(&p->fault,AUR_LOST);
    }
    return NULL;
}
static int connected(struct pulse *p,pa_stream *s){
    int64_t until=millis()+1800;
    while(pa_stream_get_state(s)!=PA_STREAM_READY){
        if(!PA_STREAM_IS_GOOD(pa_stream_get_state(s)))return AUR_ACCESS;
        int status=step(p,until);
        if(status)return status;
    }
    return AUR_OK;
}
int pulse_start(struct route *route){
    struct pulse *p=calloc(1,sizeof(*p));
    route->impl=p;
    int status=discover(p,true);
    if(status)return status;
    for(size_t i=0;i<p->count;i++){
        struct sink *s=&p->sinks[i];
        if(!eligible(s)||s->rate!=route->rate)continue;
        if(s->cable&&!strcmp(s->key,route->input))p->source=s;
        if(!s->cable&&!strcmp(s->key,route->output))p->output=s;
    }
    if(!p->source||!p->output)return AUR_TARGET;
    p->route=route;
    pa_sample_spec spec={PA_SAMPLE_FLOAT32NE,route->rate,2};
    pa_channel_map map;
    pa_channel_map_init_stereo(&map);
    p->out=pa_stream_new(p->context,"Local effects",&spec,&map);
    p->in=pa_stream_new(p->context,"Isolated playback",&spec,&map);
    uint32_t chunk=8*(route->rate/100);
    pa_buffer_attr attr={.maxlength=chunk*4,.tlength=chunk*3,.prebuf=chunk,.minreq=chunk,.fragsize=chunk};
    pa_stream_flags_t flags=PA_STREAM_DONT_MOVE|PA_STREAM_ADJUST_LATENCY;
    if(!p->in||!p->out||pa_stream_set_monitor_stream(p->in,p->source->input)<0||
       pa_stream_connect_playback(p->out,p->output->name,&attr,flags,NULL,NULL)<0)return AUR_ACCESS;
    if((status=connected(p,p->out)))return status;
    pa_stream_set_overflow_callback(p->in,interrupted,p);
    pa_stream_set_underflow_callback(p->out,interrupted,p);
    pa_stream_set_read_callback(p->in,received,p);
    if(pa_stream_connect_record(p->in,p->source->monitor_name,&attr,flags)<0)return AUR_ACCESS;
    if((status=connected(p,p->in)))return status;
    if(!ready(p))return AUR_TARGET;
    if(pthread_create(&p->thread,NULL,pump,p)!=0)return AUR_DRIVER;
    p->started=true;
    return AUR_OK;
}
int pulse_status(struct route *route){
    struct pulse *p=route->impl;
    return p?atomic_load(&p->fault):AUR_LOST;
}
int pulse_stop(struct route *route){
    struct pulse *p=route->impl;
    if(!p)return AUR_OK;
    if(p->started){
        atomic_store(&p->quitting,true);
        pa_mainloop_wakeup(p->loop);
        if(pthread_join(p->thread,NULL)!=0)return AUR_DRIVER;
    }
    destroy(p);
    route->impl=NULL;
    return AUR_OK;
}
