// SPDX-License-Identifier: AGPL-3.0-only
#include "../../crates/audio-linux/src/topology.h"
#include <assert.h>
#include <stdio.h>
#define MATCH() stereo_path(items,20,1,2,3)

int main(void){
    struct item items[20]={
        {.kind=STREAM,.id=1},
        {.kind=SINK,.id=2},
        {.kind=SINK,.id=3,.node=4},
        {.kind=HARDWARE,.id=4}
    };
    for(unsigned i=0;i<4;i++){
        uint32_t src=1+i/2;
        uint32_t pin=5+i*2;
        char side=i%2?'R':'L';
        items[4+i*2]=(struct item){.kind=PORT,.id=pin,.node=src,.channel=side,.sending=true};
        items[5+i*2]=(struct item){.kind=PORT,.id=pin+1,.node=src+1,.channel=side};
        items[12+i]=(struct item){.kind=EDGE,.id=13+i,.source=src,.dest=src+1,.first=pin,.last=pin+1};
    }
    assert(MATCH());
    for(unsigned i=3;i<16;i++){
        enum item_kind original=items[i].kind;
        items[i].kind=EMPTY;
        assert(!MATCH());
        items[i].kind=original;
    }
    for(unsigned i=4;i<12;i++){
        items[i].sending=!items[i].sending;
        assert(!MATCH());
        items[i].sending=!items[i].sending;
        char side=items[i].channel;
        items[i].channel=side=='L'?'R':'L';
        assert(!MATCH());
        items[i].channel=side;
    }
    items[16]=items[14];
    assert(!MATCH());
    items[16].source=1; // Dry path plays alongside the processor.
    assert(!MATCH());
    items[16].source=500;
    assert(MATCH()); // Separate application on the physical output.
    items[16].dest=2; // Additional source entering processor.
    assert(!MATCH());
    items[16].source=2; items[16].dest=99;
    assert(!MATCH());
    items[16].kind=EMPTY;
    items[14].first=UINT32_MAX;
    assert(!MATCH());
    assert(!stereo_path(items,20,1,1,3));
    puts("PipeWire stereo topology checks passed.");
}
