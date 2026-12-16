import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AstroIcon, type AstroIconName } from '../components/AstroIcon';
import { CallControlDock } from '../components/CallControlDock';
import { DraggablePip } from '../components/DraggablePip';
import { RtcVideoView } from '../native/RtcVideoView';
import type { AudioRoute } from '../native/types';
import { useCallStore } from '../store/useCallStore';
import { Colors, Radii, Spacing } from '../theme/tokens';

const AUDIO_ROUTE_META: Record<
  AudioRoute,
  { label: string; subtitle: string; icon: AstroIconName }
> = {
  SPEAKER: {
    label: 'Speaker',
    subtitle: 'Built-in loudspeaker',
    icon: 'speaker',
  },
  EARPIECE: {
    label: 'Phone Earpiece',
    subtitle: 'Top call receiver',
    icon: 'earpiece',
  },
  BLUETOOTH: {
    label: 'Bluetooth Audio',
    subtitle: 'Paired headset or earbuds',
    icon: 'bluetooth',
  },
  WIRED: {
    label: 'Wired Headset',
    subtitle: '3.5mm or USB-C audio',
    icon: 'wired',
  },
};

function formatTimer(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface CallStatusLabelProps {
  peerName: string;
  isReconnecting: boolean;
  startedAtMs: number | null;
  reconnectDeadlineMs?: number;
}

const CallStatusLabel: React.FC<CallStatusLabelProps> = ({
  peerName,
  isReconnecting,
  startedAtMs,
  reconnectDeadlineMs,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [reconnectLeftSec, setReconnectLeftSec] = useState(25);

  useEffect(() => {
    if (isReconnecting || startedAtMs == null) {
      setElapsedSec(0);
      return;
    }
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [isReconnecting, startedAtMs]);

  useEffect(() => {
    if (!isReconnecting || !reconnectDeadlineMs) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((reconnectDeadlineMs - Date.now()) / 1000));
      setReconnectLeftSec(left);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [isReconnecting, reconnectDeadlineMs]);

  return (
    <Text style={styles.statusText}>
      {isReconnecting
        ? reconnectLeftSec > 0
          ? `Reconnecting (${reconnectLeftSec}s)`
          : 'Ending call...'
        : `${peerName || 'Peer'} · ${formatTimer(elapsedSec)}`}
    </Text>
  );
};

const ReconnectBanner: React.FC<{
  deadlineMs?: number;
  bottomOffset: number;
  reason?: string;
  onEndCall: () => void;
}> = ({ deadlineMs, bottomOffset, reason, onEndCall }) => {
  const [leftSec, setLeftSec] = useState(25);

  useEffect(() => {
    if (!deadlineMs) return;
    const tick = () => {
      setLeftSec(Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000)));
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [deadlineMs]);

  return (
    <View style={[styles.reconnectBanner, { bottom: bottomOffset }]}>
      <Text style={styles.reconnectText}>
        {leftSec > 0
          ? reason
            ? `${reason} (${leftSec}s)`
            : `Network interrupted — restoring local P2P link (${leftSec}s)...`
          : 'Reconnect timed out — tap End Call if not closed.'}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Stop reconnecting and end call"
        onPress={onEndCall}
        style={styles.reconnectEndPill}>
        <Text style={styles.reconnectEndText}>End Now</Text>
      </Pressable>
    </View>
  );
};

export const VideoCallScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const call = useCallStore(s => s.call);
  const remoteMedia = useCallStore(s => s.remoteMedia);
  const audio = useCallStore(s => s.audio);
  const lastError = useCallStore(s => s.lastError);
  const clearError = useCallStore(s => s.clearError);
  const callStartedAtMs = useCallStore(s => s.callStartedAtMs);
  const cancelOutgoingCall = useCallStore(s => s.cancelOutgoingCall);
  const endActiveCall = useCallStore(s => s.endActiveCall);
  const toggleMicrophone = useCallStore(s => s.toggleMicrophone);
  const toggleCamera = useCallStore(s => s.toggleCamera);
  const switchCamera = useCallStore(s => s.switchCamera);
  const setAudioRoute = useCallStore(s => s.setAudioRoute);

  const [swapped, setSwapped] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [hudInteractionTick, setHudInteractionTick] = useState(0);
  const [scaleType, setScaleType] = useState<'fill' | 'fit'>('fill');
  const [audioPickerVisible, setAudioPickerVisible] = useState(false);
  const [slowConnectHint, setSlowConnectHint] = useState(false);

  useEffect(() => {
    if (call.state !== 'CONNECTING_MEDIA') {
      setSlowConnectHint(false);
      return;
    }
    const timer = setTimeout(() => setSlowConnectHint(true), 6000);
    return () => clearTimeout(timer);
  }, [call.state]);

  // Auto-hide HUD after 4 seconds of inactivity during an active call
  useEffect(() => {
    if (call.state !== 'IN_CALL' || !hudVisible) return;
    const timer = setTimeout(() => setHudVisible(false), 4000);
    return () => clearTimeout(timer);
  }, [call.state, hudVisible, hudInteractionTick]);

  const bumpHud = useCallback(() => {
    setHudVisible(true);
    setHudInteractionTick(t => t + 1);
  }, []);

  const handleSwapPip = useCallback(() => {
    setSwapped(s => !s);
    bumpHud();
  }, [bumpHud]);

  const isRinging = call.state === 'OUTGOING_RINGING';
  const isConnecting = call.state === 'CONNECTING_MEDIA';
  const isReconnecting = call.state === 'RECONNECTING';
  const isIdleOrEnded = call.state === 'IDLE' || call.state === 'ENDED';

  const mainRole: 'local' | 'remote' =
    isRinging || isConnecting || isIdleOrEnded ? 'local' : swapped ? 'local' : 'remote';
  const pipRole: 'local' | 'remote' = swapped ? 'remote' : 'local';

  const mainCameraEnabled =
    mainRole === 'local' ? call.isCameraEnabled : remoteMedia.cameraEnabled;
  const pipCameraEnabled =
    pipRole === 'local' ? call.isCameraEnabled : remoteMedia.cameraEnabled;

  const mainMirror = mainRole === 'local' && call.cameraFacing === 'front';
  const pipMirror = pipRole === 'local' && call.cameraFacing === 'front';

  if (isRinging || isConnecting || isIdleOrEnded) {
    return (
      <View style={styles.root}>
        <RtcVideoView
          streamRole="local"
          mirror={call.cameraFacing === 'front'}
          scaleType="fill"
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            styles.ringOverlay,
            { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 48 },
          ]}>
          <View style={styles.ringCenter}>
            <View style={styles.ringAvatar}>
              <Text style={styles.ringAvatarText}>
                {call.peerName.slice(0, 1).toUpperCase() || 'H'}
              </Text>
            </View>
            <Text style={styles.ringTitle}>
              {isConnecting ? 'Connecting Media...' : `Calling ${call.peerName || 'Host'}...`}
            </Text>
            <Text style={styles.ringSub}>
              {isConnecting
                ? slowConnectHint
                  ? 'Taking longer than usual — make sure Wi-Fi does not isolate devices (or use Mobile Hotspot)'
                  : 'Exchanging local WebRTC streams'
                : 'Waiting for Host to accept'}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isRinging ? 'Cancel outgoing call' : 'End call'}
            onPress={isRinging ? cancelOutgoingCall : endActiveCall}
            style={styles.cancelCallBtn}>
            <Text style={styles.cancelCallText}>
              {isRinging ? 'Cancel Call' : 'End Call'}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Toggle call controls visibility"
        onPress={() => {
          setHudVisible(v => {
            const next = !v;
            if (next) setHudInteractionTick(t => t + 1);
            return next;
          });
        }}
        style={StyleSheet.absoluteFill}>
        {mainCameraEnabled ? (
          <RtcVideoView
            streamRole={mainRole}
            mirror={mainMirror}
            scaleType={scaleType}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <View style={styles.remoteOffStage}>
            <View style={styles.remoteOffAvatar}>
              <Text style={styles.remoteOffInitial}>
                {call.peerName.slice(0, 1).toUpperCase() || 'P'}
              </Text>
            </View>
            <Text style={styles.remoteOffText}>
              {mainRole === 'remote'
                ? `${call.peerName || 'Peer'} turned camera off`
                : 'Your camera is off'}
            </Text>
          </View>
        )}
      </Pressable>

      <DraggablePip
        streamRole={pipRole}
        mirror={pipMirror}
        cameraEnabled={pipCameraEnabled}
        label={pipRole === 'local' ? 'You' : call.peerName || 'Peer'}
        topInset={insets.top}
        bottomInset={insets.bottom}
        onSwapPress={handleSwapPip}
      />

      {hudVisible || isReconnecting ? (
        <View
          pointerEvents="box-none"
          style={[styles.topHud, { top: insets.top + 12 }]}>
          <View style={styles.topHudRow}>
            <View
              style={[
                styles.statusPill,
                isReconnecting && styles.statusPillWarn,
              ]}>
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: isReconnecting
                      ? Colors.warning
                      : Colors.success,
                  },
                ]}
              />
              <CallStatusLabel
                peerName={call.peerName}
                isReconnecting={isReconnecting}
                startedAtMs={callStartedAtMs}
                reconnectDeadlineMs={call.reconnectDeadlineMs}
              />
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Switch video scaling, currently ${scaleType}`}
              onPress={() => {
                setScaleType(s => (s === 'fill' ? 'fit' : 'fill'));
                bumpHud();
              }}
              style={styles.aspectBtn}>
              <Text style={styles.aspectText}>
                {scaleType === 'fill' ? 'Fill' : 'Fit'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.chipsRow}>
            {!remoteMedia.micEnabled ? (
              <View style={styles.chip}>
                <AstroIcon name="mic-off" size={14} color={Colors.textPrimary} />
                <Text style={styles.chipText}>Peer muted</Text>
              </View>
            ) : null}
            {!remoteMedia.cameraEnabled ? (
              <View style={styles.chip}>
                <AstroIcon name="cam-off" size={14} color={Colors.textPrimary} />
                <Text style={styles.chipText}>Peer camera off</Text>
              </View>
            ) : null}
            {audio.interruptedBySystem ? (
              <View style={[styles.chip, styles.chipWarn]}>
                <Text style={styles.chipText}>
                  Audio paused by another system/phone call
                </Text>
              </View>
            ) : null}
            {lastError ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Error: ${lastError.message}. Tap to dismiss`}
                onPress={clearError}
                style={[styles.chip, styles.chipError]}>
                <AstroIcon name="warning" size={14} color={Colors.danger} />
                <Text style={styles.chipText}>{lastError.message}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {isReconnecting ? (
        <ReconnectBanner
          deadlineMs={call.reconnectDeadlineMs}
          bottomOffset={insets.bottom + 102}
          reason={call.endReason}
          onEndCall={endActiveCall}
        />
      ) : null}

      {hudVisible || isReconnecting ? (
        <View
          style={[
            styles.bottomDockWrap,
            { paddingBottom: insets.bottom + 14 },
          ]}>
          <CallControlDock
            isMicEnabled={call.isMicEnabled}
            isCameraEnabled={call.isCameraEnabled}
            audioRoute={audio.currentRoute}
            onToggleMic={() => {
              bumpHud();
              toggleMicrophone();
            }}
            onToggleCamera={() => {
              bumpHud();
              toggleCamera();
            }}
            onSwitchCamera={() => {
              bumpHud();
              switchCamera();
            }}
            onCycleAudioRoute={() => {
              bumpHud();
              setAudioPickerVisible(true);
            }}
            onEndCall={endActiveCall}
          />
        </View>
      ) : null}

      <Modal
        visible={audioPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAudioPickerVisible(false)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close audio output picker"
          onPress={() => setAudioPickerVisible(false)}
          style={styles.pickerBackdrop}>
          <View
            style={[
              styles.pickerSheet,
              { paddingBottom: insets.bottom + Spacing.lg },
            ]}>
            <Text style={styles.pickerTitle}>Audio Output</Text>
            {audio.availableRoutes.map(route => {
              const meta = AUDIO_ROUTE_META[route];
              const selected = route === audio.currentRoute;
              return (
                <Pressable
                  key={route}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={meta.label}
                  onPress={() => {
                    setAudioRoute(route);
                    setAudioPickerVisible(false);
                    bumpHud();
                  }}
                  style={[
                    styles.pickerRow,
                    selected && styles.pickerRowSelected,
                  ]}>
                  <View style={styles.pickerIconWrap}>
                    <AstroIcon
                      name={meta.icon}
                      size={18}
                      color={selected ? Colors.primary : Colors.textPrimary}
                    />
                  </View>
                  <View style={styles.pickerTextWrap}>
                    <Text style={styles.pickerRowLabel}>{meta.label}</Text>
                    <Text style={styles.pickerRowSub}>{meta.subtitle}</Text>
                  </View>
                  {selected ? (
                    <Text style={styles.pickerCheck}>Active</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  ringOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Colors.overlay,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.xxl,
  },
  ringCenter: {
    alignItems: 'center',
    marginTop: 48,
  },
  ringAvatar: {
    width: 92,
    height: 92,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 2,
    borderColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  ringAvatarText: {
    color: Colors.textPrimary,
    fontSize: 34,
    fontWeight: '700',
  },
  ringTitle: {
    color: Colors.textPrimary,
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
  ringSub: {
    color: Colors.textSecondary,
    fontSize: 14,
    marginTop: Spacing.xs + 2,
  },
  cancelCallBtn: {
    backgroundColor: Colors.danger,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.xxxl,
    minHeight: 54,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelCallText: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  remoteOffStage: {
    flex: 1,
    backgroundColor: Colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.md,
  },
  remoteOffAvatar: {
    width: 88,
    height: 88,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  remoteOffInitial: {
    color: Colors.textPrimary,
    fontSize: 34,
    fontWeight: '700',
  },
  remoteOffText: {
    color: Colors.textSecondary,
    fontSize: 15,
    fontWeight: '600',
  },
  topHud: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    gap: Spacing.sm,
  },
  topHudRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.hudGlass,
    borderWidth: 1,
    borderColor: Colors.hudBorder,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
  },
  statusPillWarn: {
    borderColor: Colors.warning,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: Radii.pill,
  },
  statusText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  aspectBtn: {
    backgroundColor: Colors.hudGlass,
    borderWidth: 1,
    borderColor: Colors.hudBorder,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
  },
  aspectText: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs + 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.hudGlass,
    borderWidth: 1,
    borderColor: Colors.hudBorder,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
  },
  chipWarn: {
    borderColor: Colors.warning,
  },
  chipError: {
    borderColor: Colors.danger,
  },
  chipText: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  reconnectBanner: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    backgroundColor: 'rgba(245, 158, 11, 0.95)',
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  reconnectText: {
    flex: 1,
    color: Colors.bg,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  reconnectEndPill: {
    backgroundColor: Colors.danger,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.sm,
  },
  reconnectEndText: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '800',
  },
  bottomDockWrap: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    bottom: 0,
  },
  pickerBackdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderTopWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
    gap: Spacing.sm,
  },
  pickerTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: Spacing.xs,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    padding: Spacing.md,
  },
  pickerRowSelected: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySoft,
  },
  pickerIconWrap: {
    width: 36,
    height: 36,
    borderRadius: Radii.sm,
    backgroundColor: Colors.surfaceElevated,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickerTextWrap: {
    flex: 1,
  },
  pickerRowLabel: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  pickerRowSub: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  pickerCheck: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '800',
  },
});
