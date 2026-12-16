import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePermissions } from '../hooks/usePermissions';
import { AstroCallNative } from '../native/AstroCallNative';
import { RtcVideoView } from '../native/RtcVideoView';
import { useCallStore } from '../store/useCallStore';
import { Colors, Radii, Spacing } from '../theme/tokens';

export const PreCallScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const connection = useCallStore(s => s.connection);
  const lastError = useCallStore(s => s.lastError);
  const clearError = useCallStore(s => s.clearError);
  const isBusy = useCallStore(s => s.isBusy);
  const startVideoCall = useCallStore(s => s.startVideoCall);
  const disconnectClient = useCallStore(s => s.disconnectClient);
  const { permissions, requestCallPermissions } = usePermissions();

  useEffect(() => {
    if (!permissions.allCoreGranted) return;
    AstroCallNative.startLocalPreview().catch(() => undefined);
    return () => {
      AstroCallNative.stopLocalPreview().catch(() => undefined);
    };
  }, [permissions.allCoreGranted]);

  const isReconnecting = connection.status === 'RECONNECTING';

  const handleStartCall = async () => {
    clearError();
    const ok = await requestCallPermissions(
      'Camera and microphone permissions are required to place a video call.',
    );
    if (!ok) return;
    await startVideoCall();
  };

  return (
    <View style={styles.root}>
      {permissions.allCoreGranted ? (
        <RtcVideoView
          streamRole="local"
          mirror
          scaleType="fill"
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View style={styles.noPermBg}>
          <Text style={styles.noPermTitle}>Camera Preview Unavailable</Text>
          <Pressable
            onPress={() =>
              requestCallPermissions(
                'Allow Camera & Microphone access to preview your video before calling.',
              )
            }
            style={styles.grantBtn}>
            <Text style={styles.grantBtnText}>Enable Camera Preview</Text>
          </Pressable>
        </View>
      )}

      <View
        style={[
          styles.overlay,
          { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 24 },
        ]}>
        <View style={styles.topRow}>
          <View
            style={[
              styles.connectedPill,
              isReconnecting && styles.reconnectingPill,
            ]}>
            <View
              style={[
                styles.greenDot,
                isReconnecting && { backgroundColor: Colors.warning },
              ]}
            />
            <Text style={styles.connectedText} numberOfLines={1}>
              {isReconnecting
                ? `Reconnecting to ${connection.peerName || 'Host'}...`
                : `Connected to ${connection.peerName || 'Host'} · ${connection.roomId}`}
            </Text>
          </View>
        </View>

        <View style={styles.bottomCard}>
          {lastError ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss error message"
              onPress={clearError}
              style={styles.errBox}>
              <Text style={styles.errText}>{lastError.message}</Text>
            </Pressable>
          ) : null}

          <Text style={styles.readyTitle}>
            {isReconnecting ? 'Connection Interrupted' : 'Ready for Video Call'}
          </Text>
          <Text style={styles.readySub}>
            {isReconnecting
              ? 'Waiting for local Wi-Fi link to recover...'
              : `Direct peer-to-peer WebRTC link over ${connection.peerIp || 'local Wi-Fi'}`}
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start video call"
            disabled={isBusy || isReconnecting}
            onPress={handleStartCall}
            style={[
              styles.callBtn,
              (isBusy || isReconnecting) && styles.callBtnDisabled,
            ]}>
            <Text style={styles.callBtnText}>
              {isReconnecting
                ? 'Reconnecting...'
                : isBusy
                ? 'Starting...'
                : 'Start Video Call'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Leave room"
            onPress={disconnectClient}
            style={styles.disconnectBtn}>
            <Text style={styles.disconnectText}>Leave Room</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  noPermBg: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xxl,
    gap: Spacing.md,
  },
  noPermTitle: {
    color: Colors.textSecondary,
    fontSize: 16,
    fontWeight: '600',
  },
  grantBtn: {
    backgroundColor: Colors.primary,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
  },
  grantBtnText: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  overlay: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
  },
  topRow: {
    alignItems: 'center',
  },
  connectedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.hudGlass,
    borderWidth: 1,
    borderColor: Colors.hudBorder,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm + 2,
  },
  reconnectingPill: {
    borderColor: Colors.warning,
  },
  greenDot: {
    width: 8,
    height: 8,
    borderRadius: Radii.pill,
    backgroundColor: Colors.success,
  },
  connectedText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  bottomCard: {
    backgroundColor: Colors.hudGlass,
    borderWidth: 1,
    borderColor: Colors.hudBorder,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    gap: Spacing.sm + 2,
  },
  errBox: {
    backgroundColor: Colors.dangerSoft,
    borderRadius: Radii.sm,
    padding: Spacing.sm + 2,
  },
  errText: {
    color: Colors.textPrimary,
    fontSize: 12,
  },
  readyTitle: {
    color: Colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
  },
  readySub: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  callBtn: {
    backgroundColor: Colors.success,
    borderRadius: Radii.md,
    minHeight: 54,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  callBtnDisabled: {
    opacity: 0.45,
  },
  callBtnText: {
    color: Colors.bg,
    fontSize: 16,
    fontWeight: '800',
  },
  disconnectBtn: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  disconnectText: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
});
