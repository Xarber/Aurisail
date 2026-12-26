// SPDX-License-Identifier: AGPL-3.0-only
// Compile the actual callback into this isolated test. No system devices opened.
#include <assert.h>
#include "../../crates/audio-macos/src/device.m"
typedef struct { UInt32 count; AudioBuffer buffers[3]; } Three;
typedef struct { bool gap; int status; int count; } Fixture;
static int32_t modify(void *user, float *s, uint32_t n, uint32_t flags) {
    Fixture *f = user;
    assert(n == 4);
    f->gap = (flags & AUR_GAP) != 0;
    f->count++;
    for (uint32_t i = 0; i < n; i++) {
        assert(s[2*i] == i && s[2*i+1] == -(float)i);
        s[2*i] *= 0.125f;
        s[2*i+1] *= 0.25f;
    }
    return f->status;
}
int main(void) {
    assert(!criticalConditions(NSProcessInfoThermalStateFair,DISPATCH_MEMORYPRESSURE_NORMAL));
    assert(!criticalConditions(NSProcessInfoThermalStateSerious,DISPATCH_MEMORYPRESSURE_WARN));
    assert(criticalConditions(NSProcessInfoThermalStateCritical,DISPATCH_MEMORYPRESSURE_NORMAL));
    assert(criticalConditions(NSProcessInfoThermalStateNominal,DISPATCH_MEMORYPRESSURE_CRITICAL));
    Fixture fixture = {0};
    AURRoute r = {.owner=&fixture,.processBlock=modify};
    atomic_init(&r.stopping, false);
    atomic_init(&r.fault, 0);
    float v[] = {0,0,1,-1,2,-2,3,-3}, w[8]={0};
    float l[] = {0,1,2,3}, h[] = {0,-1,-2,-3}, a[4]={0}, b[4]={0}, loop[8]={1};
    AudioBufferList in = {1,{{2,sizeof(v),v}}}, out = {1,{{2,sizeof(w),w}}};
    Three separated = {2, {{1,sizeof(l),l},{1,sizeof(h),h}}};
    Three separatedOut = {3, {{1,sizeof(a),a},{1,sizeof(b),b},{2,sizeof(loop),loop}}};
    AudioTimeStamp time = {.mSampleTime=32.,.mFlags=kAudioTimeStampSampleTimeValid};
    render(0,NULL,&in,&time,&out,NULL,&r);
    assert(!fixture.gap && fixture.count == 1 && w[4] == 0.25f && w[7] == -0.75f);
    r.cable = 5;
    time.mSampleTime += 4;
    render(0,NULL,(AudioBufferList*)&separated,&time,(AudioBufferList*)&separatedOut,NULL,&r);
    assert(!fixture.gap && fixture.count == 2 && a[3] == 0.375f && b[3] == -0.75f && !loop[0]);
    time.mSampleTime += 8;
    render(0,NULL,&in,&time,(AudioBufferList*)&separatedOut,NULL,&r);
    assert(fixture.gap && fixture.count == 3 && a[2] == 0.25f && b[1] == -0.25f);
    assert(!r.scratch[3]);
    fixture.status=1;
    render(0,NULL,&in,&time,&out,NULL,&r);
    assert(r.fault == AUR_CALLBACK && !w[2] && !w[7]);
    fixture.status=0;
    render(0,NULL,&in,&time,&out,NULL,&r);
    assert(fixture.count == 4);
    r.fault=0;
    r.cable=0;
    render(0,NULL,&in,&time,(AudioBufferList*)&separatedOut,NULL,&r);
    assert(r.fault == AUR_FORMAT && !a[3] && !b[2]);
    for (int i=0;i<5;i++){
        r.fault=0;
        Three bad=separated;
        if(!i)bad.count=0;
        if(i==1)bad.buffers[1].mData=NULL;
        if(i==2)bad.buffers[0].mDataByteSize=13;
        if(i==3)bad.buffers[0].mNumberChannels=3;
        if(i==4)bad.buffers[1].mDataByteSize=40;
        w[3]=1;
        render(0,NULL,(AudioBufferList*)&bad,NULL,&out,NULL,&r);
        assert(r.fault == AUR_FORMAT && !w[3]);
    }
    r.fault=0; r.stopping=true;
    render(0,NULL,&in,&time,&out,NULL,&r);
    assert(!w[7] && fixture.count == 4 && !r.fault);
    assert(aur_stop(NULL)==AUR_OK && aur_status(NULL)==AUR_LOST);
    puts("HAL fixtures passed (no devices opened)");
}
