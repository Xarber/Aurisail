// SPDX-License-Identifier: AGPL-3.0-only
#import <AppKit/AppKit.h>
#import <CoreMotion/CoreMotion.h>
#import <MediaPlayer/MediaPlayer.h>
#import <IOKit/pwr_mgt/IOPMLib.h>
#include <stdatomic.h>
#include <math.h>

extern void aur_transport(uint32_t,uint32_t,uint32_t);
static atomic_uint activeEpoch;
static NSMutableArray<NSArray *> *bindings;
static IOPMAssertionID displayLease = kIOPMNullAssertionID;
static NSObject *motion;

static void bindControl(MPRemoteCommand *command, uint32_t kind) {
    id target = [command addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        uint32_t epoch = atomic_load(&activeEpoch);
        if (!epoch) return MPRemoteCommandHandlerStatusNoActionableNowPlayingItem;
        uint32_t value = 0;
        if (kind == 6) {
            if (![event isKindOfClass:MPChangePlaybackPositionCommandEvent.class])
                return MPRemoteCommandHandlerStatusCommandFailed;
            double seconds = ((MPChangePlaybackPositionCommandEvent *)event).positionTime;
            if (!isfinite(seconds) || seconds < 0 || seconds > 604800.)
                return MPRemoteCommandHandlerStatusCommandFailed;
            value = (uint32_t)llround(seconds * 1000.);
        }
        aur_transport(epoch,kind,value);
        return MPRemoteCommandHandlerStatusSuccess;
    }];
    if (target) [bindings addObject:@[command,target,@(command.enabled)]];
}

int32_t aur_media(intptr_t window,uint32_t epoch,const char *title,const char *artist,
                  const char *album,uint32_t duration,uint32_t position,double rate,uint32_t flags) {
    (void)window;
    if (!NSThread.isMainThread || !epoch) return 1;
    MPRemoteCommandCenter *center = MPRemoteCommandCenter.sharedCommandCenter;
    if (!bindings) {
        bindings = [NSMutableArray arrayWithCapacity:6];
        bindControl(center.playCommand,1);
        bindControl(center.pauseCommand,2);
        bindControl(center.togglePlayPauseCommand,3);
        bindControl(center.previousTrackCommand,4);
        bindControl(center.nextTrackCommand,5);
        bindControl(center.changePlaybackPositionCommand,6);
    }
    BOOL playing = (flags & 1) != 0;
    atomic_store(&activeEpoch,epoch);
    center.playCommand.enabled = (flags & 2) && !playing;
    center.pauseCommand.enabled = (flags & 2) && playing;
    center.togglePlayPauseCommand.enabled = (flags & 2) != 0;
    center.previousTrackCommand.enabled = (flags & 4) != 0;
    center.nextTrackCommand.enabled = (flags & 8) != 0;
    center.changePlaybackPositionCommand.enabled = (flags & 16) != 0;
    MPNowPlayingInfoCenter *display = MPNowPlayingInfoCenter.defaultCenter;
    display.nowPlayingInfo = @{
        MPMediaItemPropertyTitle:@(title),
        MPMediaItemPropertyArtist:@(artist),
        MPMediaItemPropertyAlbumTitle:@(album),
        MPMediaItemPropertyPlaybackDuration:@(duration / 1000.),
        MPNowPlayingInfoPropertyElapsedPlaybackTime:@(position / 1000.),
        MPNowPlayingInfoPropertyPlaybackRate:@(playing ? rate : 0.)
    };
    display.playbackState = playing ? MPNowPlayingPlaybackStatePlaying : MPNowPlayingPlaybackStatePaused;
    return bindings.count == 6 ? 0 : 1;
}
void aur_withdraw(void) {
    atomic_store(&activeEpoch,0);
    if (!bindings) return;
    for (NSArray *pair in bindings) {
        MPRemoteCommand *command = pair[0];
        [command removeTarget:pair[1]];
        command.enabled = [pair[2] boolValue];
    }
    bindings = nil;
    MPNowPlayingInfoCenter.defaultCenter.playbackState = MPNowPlayingPlaybackStateStopped;
    MPNowPlayingInfoCenter.defaultCenter.nowPlayingInfo = nil;
}
int32_t aur_wake(int32_t on) {
    if (on && displayLease == kIOPMNullAssertionID)
        return IOPMAssertionCreateWithName(kIOPMAssertionTypePreventUserIdleDisplaySleep,
            kIOPMAssertionLevelOn,CFSTR("Aurisail lyrics display"),&displayLease) != kIOReturnSuccess;
    if (!on && displayLease != kIOPMNullAssertionID) {
        if (IOPMAssertionRelease(displayLease) != kIOReturnSuccess) return 1;
        displayLease = kIOPMNullAssertionID;
    }
    return 0;
}
int32_t aur_pulse(int32_t strong) {
    if (!NSThread.isMainThread) return 1;
    [NSHapticFeedbackManager.defaultPerformer performFeedbackPattern:
        (strong ? NSHapticFeedbackPatternGeneric : NSHapticFeedbackPatternAlignment)
        performanceTime:NSHapticFeedbackPerformanceTimeNow];
    return 0;
}
void aur_motion_stop(void) {
    if (@available(macOS 14.0,*)) {
        [(CMHeadphoneMotionManager *)motion stopDeviceMotionUpdates];
        motion = nil;
    }
}
int32_t aur_motion_start(void) {
    if (!NSThread.isMainThread) return 1;
    if (@available(macOS 14.0,*)) {
        aur_motion_stop();
        CMHeadphoneMotionManager *reader = [CMHeadphoneMotionManager new];
        CMAuthorizationStatus permission = CMHeadphoneMotionManager.authorizationStatus;
        if (!reader.deviceMotionAvailable || permission == CMAuthorizationStatusDenied ||
            permission == CMAuthorizationStatusRestricted) return 1;
        motion = reader;
        [reader startDeviceMotionUpdates];
        return 0;
    }
    return 1;
}
int32_t aur_motion_next(double *out) {
    if (!out || !motion || !NSThread.isMainThread) return 2;
    if (@available(macOS 14.0,*)) {
        CMHeadphoneMotionManager *reader = (CMHeadphoneMotionManager *)motion;
        CMAuthorizationStatus permission = CMHeadphoneMotionManager.authorizationStatus;
        if (!reader.deviceMotionAvailable || permission == CMAuthorizationStatusDenied ||
            permission == CMAuthorizationStatusRestricted) return 2;
        CMDeviceMotion *data = reader.deviceMotion;
        if (!data) return 1;
        out[0] = data.timestamp;
        out[1] = data.attitude.pitch;
        out[2] = data.attitude.yaw;
        return 0;
    }
    return 2;
}
