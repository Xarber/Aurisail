// SPDX-License-Identifier: AGPL-3.0-only
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>
enum item_kind { EMPTY, STREAM, SINK, PORT, EDGE, DEFAULT_META, GRAPH_META, HARDWARE };
struct item {
    enum item_kind kind;
    uint32_t id, node, source, dest, first, last;
    char serial[24], key[320], label[256], channel;
    bool sending;
};

static struct item *find_item(struct item *items,size_t count,uint32_t id){
    if(id==UINT32_MAX)return NULL;
    for(size_t i=0;i<count;i++)if(items[i].kind!=EMPTY&&items[i].id==id)return &items[i];
    return NULL;
}
static bool local_device(struct item *items,size_t count,const struct item *output){
    if(!output||output->kind!=SINK)return false;
    struct item *device=find_item(items,count,output->node);
    return device&&device->kind==HARDWARE;
}
// Require exactly one FL and FR before and after the processor. Other
// applications may share the same hardware output, never the processing node.
static bool stereo_path(struct item *items,size_t count,uint32_t source,uint32_t filter,uint32_t destination){
    if(source==filter||filter==destination||source==destination)return false;
    if(!local_device(items,count,find_item(items,count,destination)))return false;
    unsigned input=0,output=0;
    for(size_t i=0;i<count;i++){
        struct item *edge=&items[i];
        if(edge->kind!=EDGE)continue;
        bool before=edge->source==source || edge->dest==filter;
        bool after=edge->source==filter;
        if(!before&&!after)continue;
        if(before&&(edge->source!=source||edge->dest!=filter))return false;
        if(after&&edge->dest!=destination)return false;
        struct item *a=find_item(items,count,edge->first),*b=find_item(items,count,edge->last);
        if(!a||!b||a->kind!=PORT||b->kind!=PORT||(a->channel!='L'&&a->channel!='R')||a->channel!=b->channel)return false;
        if(!a->sending||b->sending||a->node!=edge->source||b->node!=edge->dest)return false;
        unsigned bit=a->channel=='L'?1u:2u;
        unsigned *mask=before?&input:&output;
        if(*mask&bit)return false;
        *mask|=bit;
    }
    return input==3&&output==3;
}
