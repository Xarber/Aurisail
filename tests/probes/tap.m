// SPDX-License-Identifier: AGPL-3.0-only
// Compile-only. Never start a tap or change device state in the SDK probe.
#import <Foundation/Foundation.h>
#import <CoreAudio/CoreAudio.h>
#import <CoreAudio/AudioHardwareTapping.h>
#import <CoreAudio/CATapDescription.h>

API_AVAILABLE(macos(14.2))
void typecheckSelectedRoute(AudioObjectID selected, AudioDeviceIOProc callback) {
    CATapDescription *tap = [[CATapDescription alloc] initStereoMixdownOfProcesses:@[@(selected)]];
    tap.privateTap = YES;
    tap.muteBehavior = CATapMutedWhenTapped;
    NSDictionary *entry = @{@kAudioSubTapUIDKey : tap.UUID.UUIDString};
    NSDictionary *config = @{@kAudioAggregateDeviceTapListKey : @[entry],
                             @kAudioAggregateDeviceIsPrivateKey : @YES};
    (void)config;
    (void)callback;
    (void)&AudioHardwareCreateProcessTap;
    (void)&AudioHardwareDestroyProcessTap;
    (void)&AudioHardwareCreateAggregateDevice;
    (void)&AudioHardwareDestroyAggregateDevice;
    (void)&AudioDeviceCreateIOProcID;
    (void)&AudioDeviceDestroyIOProcID;
}
