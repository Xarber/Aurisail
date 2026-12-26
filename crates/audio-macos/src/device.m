// SPDX-License-Identifier: AGPL-3.0-only
#import <Foundation/Foundation.h>
#import <CoreAudio/CoreAudio.h>
#import <CoreAudio/AudioHardwareTapping.h>
#import <CoreAudio/CATapDescription.h>
#include "aurisail.h"
#include <stdatomic.h>
#include <dispatch/dispatch.h>
#include <unistd.h>
#include <math.h>

typedef struct {
    AudioObjectID process, output, tap, aggregate, cable;
    pid_t pid;
    AudioDeviceIOProcID procedure;
    bool started;
    uint32_t rate;
    aur_process processBlock;
    void *owner;
    atomic_int fault;
    atomic_bool stopping;
    double expected;
    bool timing;
    float scratch[AUR_LIMIT * 2];
} AURRoute;

static AudioObjectPropertyAddress address(AudioObjectPropertySelector key, AudioObjectPropertyScope scope) {
    return (AudioObjectPropertyAddress){ key, scope, kAudioObjectPropertyElementMain };
}
static bool property(AudioObjectID object, AudioObjectPropertySelector key,
                     AudioObjectPropertyScope scope, void *target, UInt32 bytes) {
    AudioObjectPropertyAddress a = address(key, scope);
    UInt32 size = bytes;
    return AudioObjectGetPropertyData(object, &a, 0, NULL, &size, target) == noErr && size == bytes;
}

#define AUR_GET(object, key, value) property((object), (key), kAudioObjectPropertyScopeGlobal, &(value), sizeof(value))
static NSString *stringProperty(AudioObjectID object, AudioObjectPropertySelector key) {
    CFStringRef s = NULL;
    if (!AUR_GET(object, key, s) || !s) return nil;
    return CFBridgingRelease(s);
}

static uint32_t nominalRate(AudioObjectID device) {
    Float64 rate = 0;
    if (!AUR_GET(device, kAudioDevicePropertyNominalSampleRate, rate) ||
        !isfinite(rate) || rate < 8000 || rate > 192000 || rate != floor(rate)) return 0;
    return (uint32_t)rate;
}

static NSArray<NSNumber *> *objects(AudioObjectID owner, AudioObjectPropertySelector key, AudioObjectPropertyScope scope) {
    AudioObjectPropertyAddress a = address(key, scope);
    UInt32 size = 0;
    if (AudioObjectGetPropertyDataSize(owner, &a, 0, NULL, &size) != noErr ||
        size > 65536 || size % sizeof(AudioObjectID)) return nil;
    if (!size) return @[];
    NSMutableData *data = [NSMutableData dataWithLength:size];
    if (!data || AudioObjectGetPropertyData(owner, &a, 0, NULL, &size, data.mutableBytes) != noErr ||
        size > data.length || size % sizeof(AudioObjectID)) return nil;
    NSMutableArray *values = [NSMutableArray array];
    AudioObjectID *ids = data.mutableBytes;
    for (size_t i = 0; i < size / sizeof(AudioObjectID); i++) [values addObject:@(ids[i])];
    return values;
}

// Accept one native float stereo stream or a pair of mono streams. Check the
// actual virtual formats, then verify every delivered buffer again before use.
static bool stereo(AudioObjectID owner, bool input, uint32_t rate, bool allowExtra) {
    NSArray *streams = objects(owner, kAudioDevicePropertyStreams,
                               input ? kAudioDevicePropertyScopeInput : kAudioDevicePropertyScopeOutput);
    if (!streams.count) return false;
    UInt32 channels = 0;
    for (NSNumber *item in streams) {
        AudioStreamBasicDescription fmt = {0};
        if (!AUR_GET(item.unsignedIntValue, kAudioStreamPropertyVirtualFormat, fmt) ||
            fmt.mFormatID != kAudioFormatLinearPCM ||
            !(fmt.mFormatFlags & kAudioFormatFlagIsFloat) ||
            (fmt.mFormatFlags & kAudioFormatFlagIsBigEndian) ||
            fmt.mBitsPerChannel != 32 || fmt.mSampleRate != rate ||
            !fmt.mChannelsPerFrame || fmt.mChannelsPerFrame > 2 ||
            fmt.mBytesPerFrame != 4 * ((fmt.mFormatFlags & kAudioFormatFlagIsNonInterleaved) ? 1 : fmt.mChannelsPerFrame))
            return false;
        channels += fmt.mChannelsPerFrame;
        if (allowExtra && channels == 2) return true;
    }
    return channels == 2;
}

static bool stereoOutput(AudioObjectID object, uint32_t rate) {
    // No input stream on the output endpoint. This prevents a second source
    // such as a microphone from entering the private aggregate accidentally.
    NSArray *inputs = objects(object, kAudioDevicePropertyStreams, kAudioDevicePropertyScopeInput);
    return inputs && !inputs.count && stereo(object, false, rate, false);
}

static bool blackHole(AudioObjectID object, NSString *uid, uint32_t rate) {
    return [uid isEqualToString:@"BlackHole2ch_UID"] &&
        [stringProperty(object, kAudioObjectPropertyName) isEqualToString:@"BlackHole 2ch"] &&
        stereo(object, true, rate, false);
}

static NSString *processKey(AudioObjectID object, pid_t *pid) API_AVAILABLE(macos(14.2)) {
    if (!AUR_GET(object, kAudioProcessPropertyPID, *pid) || *pid <= 0 || *pid == getpid()) return nil;
    return [NSString stringWithFormat:@"app:%u:%d", object, *pid];
}
static void emit(aur_visit visit, void *owner, int kind, NSString *key, NSString *name, uint32_t rate) {
    if (visit && key.length && name.length && key.UTF8String && name.UTF8String)
        visit(owner, kind, key.UTF8String, name.UTF8String, rate);
}
static int32_t scan(AURRoute *route, NSString *source, NSString *output, void *owner, aur_visit visit) {
    if (@available(macOS 14.2, *)) {
        for (NSNumber *item in objects(kAudioObjectSystemObject, kAudioHardwarePropertyProcessObjectList, kAudioObjectPropertyScopeGlobal)) {
            AudioObjectID object = item.unsignedIntValue;
            UInt32 playing = 0;
            pid_t pid = 0;
            NSString *key = processKey(object, &pid);
            if (!key || !AUR_GET(object, kAudioProcessPropertyIsRunningOutput, playing) || !playing) continue;
            NSString *bundle = stringProperty(object, kAudioProcessPropertyBundleID);
            NSString *name = [NSString stringWithFormat:@"%@ · %d", bundle.length ? bundle : @"App", pid];
            emit(visit, owner, AUR_APP, key, name, 0);
            if (route && [source isEqualToString:key]) { route->process = object; route->pid = pid; }
        }
    }
    NSArray *devices = objects(kAudioObjectSystemObject, kAudioHardwarePropertyDevices, kAudioObjectPropertyScopeGlobal);
    if (!devices) return AUR_DRIVER;
    for (NSNumber *item in devices) {
        AudioDeviceID d = item.unsignedIntValue;
        NSString *uid = stringProperty(d, kAudioDevicePropertyDeviceUID);
        NSString *title = stringProperty(d, kAudioObjectPropertyName);
        uint32_t rate = nominalRate(d);
        if (!uid.length || !title.length || !rate) continue;
        if (blackHole(d, uid, rate)) {
            NSString *key = [@"cable:" stringByAppendingString:uid];
            emit(visit, owner, AUR_CABLE, key, title, rate);
            if (route && route->rate == rate && [source isEqualToString:key]) route->cable = d;
        } else if (stereoOutput(d, rate)) {
            NSString *key = [@"out:" stringByAppendingString:uid];
            emit(visit, owner, AUR_OUTPUT, key, title, rate);
            if (route && route->rate == rate && [output isEqualToString:key]) route->output = d;
        }
    }
    return AUR_OK;
}
int32_t aur_list(void *context, aur_visit visit) {
    @autoreleasepool { return scan(NULL, nil, nil, context, visit); }
}

// HAL callbacks must stay in C or Rust. No Objective-C messaging, heap use,
// endpoint queries, logging, locks or waits are allowed on this path.
static void silence(AudioBufferList *out) {
    if (!out) return;
    for (UInt32 i = 0; i < out->mNumberBuffers; i++) {
        AudioBuffer b = out->mBuffers[i];
        if (b.mData && b.mDataByteSize) memset(b.mData, 0, b.mDataByteSize);
    }
}
static uint32_t count(const AudioBufferList *list, bool allowExtra) {
    if (!list || !list->mNumberBuffers) return 0;
    const AudioBuffer *a = &list->mBuffers[0];
    if (!a->mData || !a->mNumberChannels || a->mNumberChannels > 2 ||
        a->mDataByteSize % (sizeof(float) * a->mNumberChannels)) return 0;
    UInt32 required = a->mNumberChannels == 1 ? 2 : 1;
    if (list->mNumberBuffers < required || (!allowExtra && list->mNumberBuffers != required)) return 0;
    if (required == 2) {
        const AudioBuffer *b = &list->mBuffers[1];
        if (!b->mData || b->mNumberChannels != 1 || b->mDataByteSize != a->mDataByteSize) return 0;
    }
    return a->mDataByteSize / (sizeof(float) * a->mNumberChannels);
}
static OSStatus render(AudioDeviceID device, const AudioTimeStamp *now,
                       const AudioBufferList *in, const AudioTimeStamp *time,
                       AudioBufferList *out, const AudioTimeStamp *when, void *owner) {
    (void)device; (void)now; (void)when;
    AURRoute *r = owner;
    if (atomic_load_explicit(&r->stopping, memory_order_acquire) || atomic_load(&r->fault)) {
        silence(out); return noErr;
    }
    uint32_t n = count(in, false);
    if (!n || n > AUR_LIMIT || count(out, r->cable != 0) != n) {
        silence(out);
        atomic_store(&r->fault, AUR_FORMAT);
        return noErr;
    }
    if (in->mBuffers[0].mNumberChannels == 2) {
        memcpy(r->scratch, in->mBuffers[0].mData, n * sizeof(float) * 2);
    } else {
        const float *left = in->mBuffers[0].mData, *right = in->mBuffers[1].mData;
        for (size_t i = 0; i < n; i++) {r->scratch[2*i] = left[i];r->scratch[2*i+1] = right[i];}
    }
    uint32_t flags = 0;
    if (time && (time->mFlags & kAudioTimeStampSampleTimeValid)) {
        if (r->timing && fabs(r->expected - time->mSampleTime) >= 1.) flags |= AUR_GAP;
        r->expected = time->mSampleTime + n;
        r->timing = true;
    } else r->timing = false;
    silence(out);
    if (r->processBlock(r->owner, r->scratch, n, flags)) {
        atomic_store(&r->fault, AUR_CALLBACK);
    } else if (!atomic_load_explicit(&r->stopping, memory_order_acquire)) {
        if (out->mBuffers[0].mNumberChannels == 2)
            memcpy(out->mBuffers[0].mData, r->scratch, n * sizeof(float) * 2);
        else {
            float *left = out->mBuffers[0].mData, *right = out->mBuffers[1].mData;
            for (size_t i = 0; i < n; i++) {left[i] = r->scratch[2*i];right[i] = r->scratch[2*i+1];}
        }
    }
    memset(r->scratch, 0, n * sizeof(float) * 2);
    return noErr;
}

static int32_t attach(AURRoute *r, NSMutableDictionary *definition) API_AVAILABLE(macos(14.2)) {
    CATapDescription *tap = [[CATapDescription alloc] initStereoMixdownOfProcesses:@[@(r->process)]];
    tap.name = @"Aurisail · selected application";
    tap.privateTap = YES;
    tap.muteBehavior = CATapMutedWhenTapped;
    AudioObjectID idTap = kAudioObjectUnknown;
    if (AudioHardwareCreateProcessTap(tap, &idTap) != noErr || !idTap) return AUR_ACCESS;
    r->tap = idTap;
    NSString *uid = stringProperty(r->tap, kAudioTapPropertyUID);
    if (!uid.length) return AUR_TARGET;
    definition[@kAudioAggregateDeviceTapListKey] = @[
        @{@kAudioSubTapUIDKey: uid, @kAudioSubTapDriftCompensationKey: @YES}
    ];
    return AUR_OK;
}
static bool ordered(AURRoute *r) {
    // All output buffers after the dedicated first endpoint stay silent.
    // Reject topology changes instead of risking feedback into a virtual cable.
    NSArray<NSNumber *> *parts = objects(r->aggregate,kAudioAggregateDevicePropertyActiveSubDeviceList,kAudioObjectPropertyScopeGlobal);
    return parts.count == (r->cable ? 2 : 1) &&
        parts.firstObject.unsignedIntValue == r->output && (!r->cable || parts.lastObject.unsignedIntValue == r->cable);
}
static int32_t activate(AURRoute *r) {
    if (!r->output || (!r->process && !r->cable) || r->output == r->cable) return AUR_TARGET;
    NSString *output = stringProperty(r->output, kAudioDevicePropertyDeviceUID);
    if (!output.length) return AUR_TARGET;
    NSMutableDictionary *definition = [@{
        @kAudioAggregateDeviceIsPrivateKey: @YES,
        @kAudioAggregateDeviceNameKey: @"Aurisail · private stereo",
        @kAudioAggregateDeviceUIDKey: NSUUID.UUID.UUIDString,
        @kAudioAggregateDeviceMainSubDeviceKey: output,
        @kAudioAggregateDeviceIsStackedKey: @NO
    } mutableCopy];
    NSDictionary *main = @{@kAudioSubDeviceUIDKey: output};
    if (r->cable) {
        NSString *cable = stringProperty(r->cable, kAudioDevicePropertyDeviceUID);
        if (!cable.length) return AUR_TARGET;
        // Never tap the system default cable or feed processed output back into it.
        AudioObjectID current = 0;
        if (!AUR_GET(kAudioObjectSystemObject,kAudioHardwarePropertyDefaultOutputDevice,current) || r->cable == current)
            return AUR_TARGET;
        definition[@kAudioAggregateDeviceSubDeviceListKey] = @[
            main, @{@kAudioSubDeviceUIDKey: cable, @kAudioSubDeviceDriftCompensationKey: @YES}
        ];
    } else if (@available(macOS 14.2, *)) {
        definition[@kAudioAggregateDeviceSubDeviceListKey] = @[main];
        int32_t error = attach(r, definition);
        if (error) return error;
    } else return AUR_PLATFORM;
    AudioObjectID aggregate = kAudioObjectUnknown;
    if (AudioHardwareCreateAggregateDevice((__bridge CFDictionaryRef)definition, &aggregate) != noErr || !aggregate)
        return AUR_DRIVER;
    r->aggregate = aggregate;
    // Enumeration may lag private aggregate creation. Never wait on the render thread.
    bool ready = false;
    for (int i = 0; i < 50 && !ready; i++) {
        ready = ordered(r) && nominalRate(r->aggregate) == r->rate && stereo(r->aggregate, true, r->rate, false)
            && stereo(r->aggregate, false, r->rate, r->cable != 0);
        if (!ready) usleep(10000);
    }
    if (!ready) return AUR_FORMAT;
    AudioDeviceIOProcID procedure = NULL;
    if (AudioDeviceCreateIOProcID(r->aggregate, render, r, &procedure) != noErr || !procedure) return AUR_DRIVER;
    r->procedure = procedure;
    if (AudioDeviceStart(r->aggregate, r->procedure) != noErr) return AUR_ACCESS;
    r->started = true;
    return AUR_OK;
}
// Control side only. A single process-lifetime monitor has no reference to
// routes, so queued notifications cannot race teardown of an individual tap.
static atomic_bool criticalMemory;
static dispatch_source_t pressure;
static bool criticalConditions(NSProcessInfoThermalState thermal, unsigned long memory) {
    return thermal >= NSProcessInfoThermalStateCritical ||
           (memory & DISPATCH_MEMORYPRESSURE_CRITICAL) != 0;
}
static bool underPressure(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        pressure = dispatch_source_create(DISPATCH_SOURCE_TYPE_MEMORYPRESSURE, 0,
            DISPATCH_MEMORYPRESSURE_NORMAL | DISPATCH_MEMORYPRESSURE_WARN |
            DISPATCH_MEMORYPRESSURE_CRITICAL, dispatch_get_global_queue(QOS_CLASS_UTILITY,0));
        if (pressure) {
            dispatch_source_set_event_handler(pressure, ^{
                unsigned long flags = dispatch_source_get_data(pressure);
                atomic_store(&criticalMemory, (flags & DISPATCH_MEMORYPRESSURE_CRITICAL) != 0);
            });
            dispatch_activate(pressure);
        }
    });
    return criticalConditions(NSProcessInfo.processInfo.thermalState,
        atomic_load(&criticalMemory) ? DISPATCH_MEMORYPRESSURE_CRITICAL : 0);
}
int32_t aur_start(const char *source, const char *output, uint32_t rate,
                  void *owner, aur_process process, void **handle) {
    if (!handle || !source || !output || !owner || !process) return AUR_TARGET;
    *handle = NULL;
    @autoreleasepool {
        if (underPressure()) return AUR_PRESSURE;
        AURRoute *r = calloc(1,sizeof(AURRoute));
        if (!r) return AUR_DRIVER;
        atomic_init(&r->fault,0);
        atomic_init(&r->stopping,false);
        r->owner = owner; r->processBlock = process; r->rate = rate;
        int32_t error = scan(r, @(source), @(output), NULL, NULL);
        if (!error) error = activate(r);
        if (!error || aur_stop(r) != AUR_OK) *handle = r;
        return error;
    }
}
int32_t aur_status(void *handle) {
    AURRoute *r = handle;
    if (!r || !r->started || atomic_load(&r->stopping)) return AUR_LOST;
    if (atomic_load(&r->fault)) return atomic_load(&r->fault);
    @autoreleasepool {
        if (underPressure()) return AUR_PRESSURE;
        if (!ordered(r) || nominalRate(r->output) != r->rate || nominalRate(r->aggregate) != r->rate ||
            !stereoOutput(r->output,r->rate)) return AUR_LOST;
    }
    UInt32 alive = 0;
    if (!AUR_GET(r->output, kAudioDevicePropertyDeviceIsAlive, alive) || !alive) return AUR_LOST;
    if (r->cable) {
        AudioObjectID current = 0;
        if (!AUR_GET(kAudioObjectSystemObject,kAudioHardwarePropertyDefaultOutputDevice,current) ||
            current == r->cable || nominalRate(r->cable) != r->rate) return AUR_LOST;
    } else if (@available(macOS 14.2, *)) {
        pid_t pid = 0;
        if (!AUR_GET(r->process, kAudioProcessPropertyPID, pid) || pid != r->pid) return AUR_LOST;
    }
    return AUR_OK;
}
int32_t aur_stop(void *handle) {
    AURRoute *r = handle;
    if (!r) return AUR_OK;
    atomic_store_explicit(&r->stopping, true, memory_order_release);
    if (r->started && AudioDeviceStop(r->aggregate, r->procedure) == noErr) r->started = false;
    if (r->procedure) {
        if (AudioDeviceDestroyIOProcID(r->aggregate, r->procedure) != noErr) return AUR_DRIVER;
        r->procedure = NULL;
        r->started = false;
    }
    if (r->aggregate) {
        if (AudioHardwareDestroyAggregateDevice(r->aggregate) != noErr) return AUR_DRIVER;
        r->aggregate = 0;
    }
    if (r->tap) {
        if (@available(macOS 14.2, *)) {
            if (AudioHardwareDestroyProcessTap(r->tap) != noErr) return AUR_DRIVER;
        }
    }
    free(r);
    return AUR_OK;
}
