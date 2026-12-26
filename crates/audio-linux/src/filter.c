// SPDX-License-Identifier: AGPL-3.0-only
#include "local.h"
#include <pipewire/pipewire.h>
#include <pipewire/filter.h>
#include <pipewire/extensions/metadata.h>
#include <pthread.h>
#include <errno.h>
#include <limits.h>

#define MAX_OBJECTS 2048
#define NONE SPA_ID_INVALID
#define TARGET "target.object"
#include "topology.h"
struct graph {
    struct pw_thread_loop *loop;
    struct pw_context *context;
    struct pw_core *core;
    struct pw_registry *registry;
    struct pw_filter *filter;
    struct spa_hook registry_hook, core_hook, filter_hook, meta_hook, settings_hook;
    struct pw_metadata *metadata,*settings;
    struct pw_proxy *links[2];
    bool started, overridden, previous, have_value;
    int done;
    uint32_t source, destination, id, rate, meta_id;
    char source_serial[24],chosen[24], old_value[1024], old_type[96], value[1024], type[96];
    struct item items[MAX_OBJECTS];
    atomic_bool enabled;
    atomic_int fault;
    void *in[2],*out[2],*owner;
    aur_process effect;
    float frames[AUR_LIMIT*2];
    uint64_t expected;
    bool initialized;
};
static pthread_once_t once=PTHREAD_ONCE_INIT;
static void init(void){pw_init(NULL,NULL);}
static bool text(char *to,size_t size,const char *src){
    if (!src || strlen(src)>=size) return false;
    memcpy(to,src,strlen(src)+1);
    return true;
}
static uint32_t number(const char *s){
    if(!s||!s[0]||s[0]=='-')return NONE;
    char *end=NULL;
    unsigned long value=strtoul(s,&end,10);
    if(*end || value>=UINT32_MAX)return NONE;
    return (uint32_t)value;
}
static bool eq(const char *a,const char *b){return a&&b&&strcmp(a,b)==0;}
static struct item *lookup(struct graph *g, uint32_t id){
    return find_item(g->items,MAX_OBJECTS,id);
}
static void fail(struct graph *g,int status){
    atomic_store(&g->enabled,false);
    atomic_store(&g->fault,status);
    pw_thread_loop_signal(g->loop,false);
}
static void removed(void *data,uint32_t id){
    struct graph *g=data;
    struct item *item=lookup(g,id);
    if(item)item->kind=EMPTY;
    if(id==g->source||id==g->destination||id==g->id||id==g->meta_id)fail(g,AUR_LOST);
    pw_thread_loop_signal(g->loop,false);
}
static void added(void *data,uint32_t id,uint32_t perms,const char *iface,uint32_t version,const struct spa_dict *props){
    (void)perms;(void)version;
    struct graph *g=data;
    if(!props)return;
    struct item value={.id=id};
    #define get(name) spa_dict_lookup(props,name)
    if(eq(iface,PW_TYPE_INTERFACE_Device)){
        const char *api=get(PW_KEY_DEVICE_API);
        if(!eq(api,"alsa")&&!eq(api,"bluez5"))return;
        value.kind=HARDWARE;
    }else if(eq(iface,PW_TYPE_INTERFACE_Node)){
        const char *cls=get(PW_KEY_MEDIA_CLASS);
        const char *uid=get(PW_KEY_OBJECT_SERIAL);
        if(!uid||!*uid||!text(value.serial,sizeof(value.serial),uid))return;
        if(eq(cls,"Stream/Output/Audio")&&number(get(PW_KEY_APP_PROCESS_ID))!=(uint32_t)getpid()){
            value.kind=STREAM;
        }else if(eq(cls,"Audio/Sink")){
            value.kind=SINK;
            value.node=number(get(PW_KEY_DEVICE_ID));
        }
        else return;
        const char *label=get(PW_KEY_NODE_DESCRIPTION);
        if(!label)label=get(PW_KEY_APP_NAME);
        if(!label)label=get(PW_KEY_NODE_NAME);
        if(!label||!text(value.label,sizeof(value.label),label))return;
        if(value.kind==SINK){
            const char *device=get(PW_KEY_NODE_NAME);
            if(!device||!*device||strlen(device)>255)return;
            snprintf(value.key,sizeof(value.key),"pw-output:%s/%s",uid,device);
        }else snprintf(value.key,sizeof(value.key),"pw-stream:%s",uid);
    }else if(eq(iface,PW_TYPE_INTERFACE_Port)){
        value.kind=PORT;
        value.node=number(get(PW_KEY_NODE_ID));
        const char *ch=get(PW_KEY_AUDIO_CHANNEL);
        value.channel=eq(ch,"FL")?'L':eq(ch,"FR")?'R':0;
        value.sending=eq(get(PW_KEY_PORT_DIRECTION),"out");
    }else if(eq(iface,PW_TYPE_INTERFACE_Link)){
        value.kind=EDGE;
        value.source=number(get(PW_KEY_LINK_OUTPUT_NODE));
        value.dest=number(get(PW_KEY_LINK_INPUT_NODE));
        value.first=number(get(PW_KEY_LINK_OUTPUT_PORT));
        value.last=number(get(PW_KEY_LINK_INPUT_PORT));
        if(atomic_load(&g->enabled)&&((value.dest==g->id&&value.source!=g->source)||
           (value.source==g->id&&value.dest!=g->destination)||(value.source==g->source&&value.dest!=g->id)))fail(g,AUR_LOST);
    }else if(eq(iface,PW_TYPE_INTERFACE_Metadata)){
        const char *name=get(PW_KEY_METADATA_NAME);
        if(eq(name,"default"))value.kind=DEFAULT_META;
        else if(eq(name,"settings"))value.kind=GRAPH_META;
        else return;
    }else return;
    #undef get
    for(size_t i=0;i<MAX_OBJECTS;i++)if(g->items[i].kind==EMPTY){
        g->items[i]=value;
        pw_thread_loop_signal(g->loop,false);
        return;
    }
    fail(g,AUR_DRIVER);
}
static void synced(void *data,uint32_t id,int seq){
    struct graph *g=data;
    if(id==PW_ID_CORE){g->done=seq;pw_thread_loop_signal(g->loop,false);}
}
static void core_error(void *data,uint32_t id,int seq,int res,const char *message){
    (void)id;(void)seq;(void)message;
    if(res<0)fail(data,res==-EACCES?AUR_ACCESS:AUR_DRIVER);
}
static const struct pw_core_events core_events={PW_VERSION_CORE_EVENTS,.done=synced,.error=core_error};
static const struct pw_registry_events registry_events={PW_VERSION_REGISTRY_EVENTS,.global=added,.global_remove=removed};
static int meta_change(void *data,uint32_t subject,const char *key,const char *type,const char *value){
    struct graph *g=data;
    if(subject!=g->source || (key&&!eq(key,TARGET)))return 0;
    g->have_value=value!=NULL;
    if(!text(g->value,sizeof(g->value),value?value:"")||!text(g->type,sizeof(g->type),type?type:""))
        fail(g,AUR_TARGET);
    if(atomic_load(&g->enabled)&&!eq(g->value,g->chosen))fail(g,AUR_LOST);
    pw_thread_loop_signal(g->loop,false);return 0;
}
static int graph_setting(void *data,uint32_t subject,const char *key,const char *type,const char *value){
    (void)subject;(void)type;
    struct graph *g=data;
    if(eq(key,"clock.rate")){
        uint32_t rate=number(value);
        if(rate>=8000&&rate<=192000){
            if(g->filter){if(g->rate!=rate)fail(g,AUR_FORMAT);}
            else g->rate=rate;
        }
    }
    return 0;
}
static const struct pw_metadata_events metadata_events={PW_VERSION_METADATA_EVENTS,.property=meta_change};
static const struct pw_metadata_events settings_events={PW_VERSION_METADATA_EVENTS,.property=graph_setting};

static int round_trip(struct graph *g){
    int seq=pw_core_sync(g->core,PW_ID_CORE,g->done);
    if(seq<0)return AUR_DRIVER;
    struct timespec deadline;
    if(pw_thread_loop_get_time(g->loop,&deadline,1500000000LL)<0)return AUR_TIMEOUT;
    while(g->done!=seq){
        if(pw_thread_loop_timed_wait_full(g->loop,&deadline)<0)return AUR_TIMEOUT;
    }
    return AUR_OK;
}
static int synchronize(struct graph *g){
    int status=round_trip(g);
    return status?status:atomic_load(&g->fault);
}
static struct graph *allocate_graph(void){
    pthread_once(&once,init);
    struct graph *g=calloc(1,sizeof(*g));
    if(g){
        g->source=g->destination=g->id=g->meta_id=NONE;
        atomic_init(&g->enabled,false);
        atomic_init(&g->fault,0);
    }
    return g;
}
static int discover(struct graph *g){
    if(!g)return AUR_DRIVER;
    g->loop=pw_thread_loop_new("aurisail-local",NULL);
    if(!g->loop)return AUR_PLATFORM;
    g->context=pw_context_new(pw_thread_loop_get_loop(g->loop),NULL,0);
    if(!g->context)return AUR_PLATFORM;
    g->core=pw_context_connect(g->context,NULL,0);
    if(!g->core)return AUR_PLATFORM;
    pw_core_add_listener(g->core,&g->core_hook,&core_events,g);
    g->registry=pw_core_get_registry(g->core,PW_VERSION_REGISTRY,0);
    if(!g->registry)return AUR_DRIVER;
    pw_registry_add_listener(g->registry,&g->registry_hook,&registry_events,g);
    if(pw_thread_loop_start(g->loop)<0)return AUR_DRIVER;
    g->started=true;
    pw_thread_loop_lock(g->loop);
    int status=synchronize(g);
    if(!status){
        for(size_t i=0;i<MAX_OBJECTS;i++){
            const struct item *item=&g->items[i];
            if(item->kind==DEFAULT_META)g->meta_id=item->id;
            if(item->kind==GRAPH_META&&!g->settings){
                g->settings=pw_registry_bind(g->registry,item->id,PW_TYPE_INTERFACE_Metadata,PW_VERSION_METADATA,0);
                if(g->settings)pw_metadata_add_listener(g->settings,&g->settings_hook,&settings_events,g);
            }
        }
        status=synchronize(g);
        if(!status&&(!g->rate||g->meta_id==NONE))status=AUR_ACCESS;
    }
    pw_thread_loop_unlock(g->loop);return status;
}
static void release_graph(struct graph *g){
    if(!g)return;
    atomic_store(&g->enabled,false);
    if(g->started)pw_thread_loop_stop(g->loop);
    for(int i=0;i<2;i++)if(g->links[i])pw_proxy_destroy(g->links[i]);
    if(g->filter)pw_filter_destroy(g->filter);
    if(g->metadata)pw_proxy_destroy((struct pw_proxy*)g->metadata);
    if(g->settings)pw_proxy_destroy((struct pw_proxy*)g->settings);
    if(g->registry)pw_proxy_destroy((struct pw_proxy*)g->registry);
    if(g->core)pw_core_disconnect(g->core);
    if(g->context)pw_context_destroy(g->context);
    if(g->loop)pw_thread_loop_destroy(g->loop);
    free(g);
}
static struct item *channel(struct graph *g,uint32_t id,bool out,char side){
    struct item *found=NULL;
    for(size_t i=0;i<MAX_OBJECTS;i++){
        struct item *p=&g->items[i];
        if(p->kind==PORT && p->node==id && p->sending==out && p->channel==side){
            if(found)return NULL;
            found=p;
        }
    }
    return found;
}
int pipe_inventory(void *ctx,aur_visit visit){
    struct graph *g=allocate_graph();
    int status=discover(g);
    if(!status){
        pw_thread_loop_lock(g->loop);
        for(size_t i=0;i<MAX_OBJECTS;i++){
            struct item *p=&g->items[i];
            if(p->kind==STREAM||local_device(g->items,MAX_OBJECTS,p)){
                bool source=p->kind==STREAM;
                if(channel(g,p->id,source,'L')&&channel(g,p->id,source,'R'))
                    visit(ctx,source?AUR_APP:AUR_OUTPUT,p->key,p->label,g->rate);
            }
        }
        pw_thread_loop_unlock(g->loop);
    }
    release_graph(g);return status;
}
static void run(void *data,struct spa_io_position *position){
    struct graph *g=data;
    if(!position || !position->clock.duration || position->clock.duration>AUR_LIMIT){
        atomic_store(&g->fault,AUR_FORMAT);return;
    }
    uint32_t n=(uint32_t)position->clock.duration;
    float *a=pw_filter_get_dsp_buffer(g->in[0],n),*b=pw_filter_get_dsp_buffer(g->in[1],n);
    float *l=pw_filter_get_dsp_buffer(g->out[0],n),*r=pw_filter_get_dsp_buffer(g->out[1],n);
    if(position->clock.rate.num!=1||position->clock.rate.denom!=g->rate){
        atomic_store(&g->fault,AUR_FORMAT);
    }
    if(!l||!r||!a||!b||atomic_load(&g->fault)||!atomic_load(&g->enabled)){
        if(l)memset(l,0,n*sizeof(float));
        if(r)memset(r,0,n*sizeof(float));
        return;
    }
    uint32_t flags=g->initialized&&g->expected!=position->clock.position?AUR_GAP:0;
    g->initialized=true;g->expected=position->clock.position+n;
    for(uint32_t i=0;i<n;i++){g->frames[2*i]=a[i];g->frames[2*i+1]=b[i];}
    if(g->effect(g->owner,g->frames,n,flags))atomic_store(&g->fault,AUR_CALLBACK);
    if(atomic_load(&g->fault)||!atomic_load(&g->enabled)){
        memset(l,0,n*sizeof(float));memset(r,0,n*sizeof(float));
    }else{
        for(uint32_t i=0;i<n;i++){l[i]=g->frames[2*i];r[i]=g->frames[2*i+1];}
    }
    memset(g->frames,0,n*2*sizeof(float));
}
static void state_changed(void *data,enum pw_filter_state old,enum pw_filter_state state,const char *error){
    (void)old;(void)error;
    struct graph *g=data;
    if(state==PW_FILTER_STATE_ERROR)fail(g,AUR_DRIVER);
    pw_thread_loop_signal(g->loop,false);
}
static const struct pw_filter_events filter_events={PW_VERSION_FILTER_EVENTS,.state_changed=state_changed,.process=run};
static bool linked(struct graph *g){
    return g->have_value && eq(g->value,g->chosen) &&
        stereo_path(g->items,MAX_OBJECTS,g->source,g->id,g->destination);
}
static bool registered(struct graph *g){
    uint32_t node=pw_filter_get_node_id(g->filter);
    if(node==NONE||!lookup(g,node))return false;
    g->id=node;
    for(int i=0;i<2;i++)if(!channel(g,node,true,i?'R':'L')||!channel(g,node,false,i?'R':'L'))return false;
    return true;
}
static int wait_for(struct graph *g,bool (*predicate)(struct graph*)){
    struct timespec deadline;
    if(pw_thread_loop_get_time(g->loop,&deadline,2400000000LL)<0)return AUR_TIMEOUT;
    while(!predicate(g)){
        if(atomic_load(&g->fault))return atomic_load(&g->fault);
        if(pw_thread_loop_timed_wait_full(g->loop,&deadline)<0)return AUR_TIMEOUT;
    }
    return atomic_load(&g->fault);
}
static int connect_output(struct graph *g,int side){
    struct item *out=channel(g,g->id,true,side?'R':'L');
    struct item *in=channel(g,g->destination,false,side?'R':'L');
    if(!out||!in)return AUR_FORMAT;
    struct pw_properties *props=pw_properties_new("object.linger","false",NULL);
    if(!props)return AUR_DRIVER;
    pw_properties_setf(props,PW_KEY_LINK_OUTPUT_PORT,"%u",out->id);
    pw_properties_setf(props,PW_KEY_LINK_OUTPUT_NODE,"%u",g->id);
    pw_properties_setf(props,PW_KEY_LINK_INPUT_PORT,"%u",in->id);
    pw_properties_setf(props,PW_KEY_LINK_INPUT_NODE,"%u",g->destination);
    g->links[side]=pw_core_create_object(g->core,"link-factory",PW_TYPE_INTERFACE_Link,PW_VERSION_LINK,&props->dict,0);
    pw_properties_free(props);
    return g->links[side]?AUR_OK:AUR_DRIVER;
}
static void *add_channel(struct graph *g,bool output,int index){
    const char *name=output?(index?"right_out":"left_out"):(index?"right_in":"left_in");
    return pw_filter_add_port(g->filter,output?PW_DIRECTION_OUTPUT:PW_DIRECTION_INPUT,
        PW_FILTER_PORT_FLAG_MAP_BUFFERS,sizeof(uint32_t),pw_properties_new(
        PW_KEY_FORMAT_DSP,"32 bit float mono audio",PW_KEY_PORT_NAME,name,
        PW_KEY_AUDIO_CHANNEL,index?"FR":"FL",NULL),NULL,0);
}
static int prepare(struct graph *g,struct route *route){
    if(g->rate!=route->rate)return AUR_FORMAT;
    for(size_t i=0;i<MAX_OBJECTS;i++){
        struct item *p=&g->items[i];
        if(p->kind==STREAM&&eq(p->key,route->input)){g->source=p->id;text(g->source_serial,sizeof(g->source_serial),p->serial);}
        if(local_device(g->items,MAX_OBJECTS,p)&&eq(p->key,route->output))g->destination=p->id;
    }
    if(g->source==NONE||g->destination==NONE)return AUR_TARGET;
    g->metadata=pw_registry_bind(g->registry,g->meta_id,PW_TYPE_INTERFACE_Metadata,PW_VERSION_METADATA,0);
    if(!g->metadata)return AUR_ACCESS;
    pw_metadata_add_listener(g->metadata,&g->meta_hook,&metadata_events,g);
    int status=synchronize(g);
    if(status)return status;
    char name[96];
    snprintf(name,sizeof(name),"aurisail.local.%d.%u",getpid(),g->source);
    g->owner=route->owner;g->effect=route->process;
    g->filter=pw_filter_new(g->core,"Aurisail local processing",pw_properties_new(
        PW_KEY_NODE_NAME,name,PW_KEY_NODE_DESCRIPTION,"Aurisail local processing",
        PW_KEY_MEDIA_TYPE,"Audio", PW_KEY_MEDIA_CATEGORY,"Filter",
        PW_KEY_MEDIA_CLASS,"Audio/Sink","node.virtual","true",
        "node.autoconnect","false","node.dont-fallback","true",
        "audio.position","[ FL FR ]", PW_KEY_PRIORITY_SESSION,"0",NULL));
    if(!g->filter)return AUR_DRIVER;
    pw_filter_add_listener(g->filter,&g->filter_hook,&filter_events,g);
    for(int i=0;i<2;i++){
        g->in[i]=add_channel(g,false,i);
        g->out[i]=add_channel(g,true,i);
        if(!g->in[i]||!g->out[i])return AUR_DRIVER;
    }
    if(pw_filter_connect(g->filter,PW_FILTER_FLAG_RT_PROCESS,NULL,0)<0)return AUR_DRIVER;
    status=wait_for(g,registered);
    if(status)return status;
    struct item *item=lookup(g,g->id);
    if(!item||!text(g->chosen,sizeof(g->chosen),item->serial))return AUR_DRIVER;
    if((status=connect_output(g,0))||(status=connect_output(g,1))||(status=synchronize(g)))return status;
    // Keep the previous value in memory and restore it only if our target still owns the assignment.
    g->previous=g->have_value;
    if(!text(g->old_value,sizeof(g->old_value),g->value)||!text(g->old_type,sizeof(g->old_type),g->type))return AUR_TARGET;
    if(pw_metadata_set_property(g->metadata,g->source,TARGET,"Spa:Id",g->chosen)<0)return AUR_ACCESS;
    g->overridden=true;
    status=wait_for(g,linked);
    if(status)return status;
    atomic_store(&g->enabled,true);
    return AUR_OK;
}
int pipe_start(struct route *route){
    struct graph *g=allocate_graph();
    route->impl=g;
    int status=discover(g);
    if(status)return status;
    pw_thread_loop_lock(g->loop);
    status=prepare(g,route);
    pw_thread_loop_unlock(g->loop);return status;
}
int pipe_status(struct route *route){
    struct graph *g=route->impl;
    if(!g)return AUR_LOST;
    pw_thread_loop_lock(g->loop);
    int status=atomic_load(&g->fault);
    if(!status&&!linked(g))status=AUR_LOST;
    if(status)atomic_store(&g->enabled,false);
    pw_thread_loop_unlock(g->loop);return status;
}
int pipe_stop(struct route *route){
    struct graph *g=route->impl;
    if(!g)return AUR_OK;
    atomic_store(&g->enabled,false);
    int status=AUR_OK;
    if(g->started&&g->overridden){
        pw_thread_loop_lock(g->loop);
        // Flush changes from other clients. Do not write to a recycled process ID.
        status=round_trip(g);
        struct item *source=lookup(g,g->source);
        if(!status&&g->metadata&&source&&source->kind==STREAM&&eq(g->source_serial,source->serial)&&eq(g->value,g->chosen)){
            if(pw_metadata_set_property(g->metadata,g->source,TARGET,
                g->previous&&g->old_type[0]?g->old_type:NULL,g->previous?g->old_value:NULL)<0)status=AUR_ACCESS;
            else{
                status=round_trip(g);
                if(!status&&eq(g->value,g->chosen))status=AUR_DRIVER;
            }
        }
        pw_thread_loop_unlock(g->loop);
    }
    release_graph(g);route->impl=NULL;
    // A restoration error is returned once. Stop is idempotent on retry.
    return status;
}
