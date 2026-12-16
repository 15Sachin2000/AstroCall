import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AstroIcon } from '../components/AstroIcon';
import { AstroCallNative } from '../native/AstroCallNative';
import { useCallStore } from '../store/useCallStore';
import { Colors, Radii, Spacing } from '../theme/tokens';

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const CallSummaryScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const call = useCallStore(s => s.call);
  const selectedRole = useCallStore(s => s.selectedRole);
  const connection = useCallStore(s => s.connection);
  const lastCallDurationSec = useCallStore(s => s.lastCallDurationSec);
  const startVideoCall = useCallStore(s => s.startVideoCall);
  const dismissCallSummary = useCallStore(s => s.dismissCallSummary);

  const canCallAgain =
    selectedRole === 'CLIENT' && connection.status === 'ROOM_JOINED';
  const reasonLower = (call.endReason || '').toLowerCase();
  const isErrorEnd =
    reasonLower.includes('lost') ||
    reasonLower.includes('timed out') ||
    reasonLower.includes('blocked') ||
    reasonLower.includes('failed') ||
    reasonLower.includes('unable') ||
    reasonLower.includes('disconnected') ||
    reasonLower.includes('could not connect');

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32 },
      ]}>
      <View style={[styles.card, isErrorEnd && styles.cardError]}>
        <View style={[styles.iconCircle, isErrorEnd && styles.iconCircleWarn]}>
          <AstroIcon
            name={isErrorEnd ? 'warning' : 'phone'}
            size={28}
            color={isErrorEnd ? Colors.warning : Colors.textPrimary}
          />
        </View>
        <Text style={styles.title}>{call.endReason || 'Call Ended'}</Text>
        <Text style={styles.subtitle}>
          {lastCallDurationSec > 0
            ? `Duration ${formatDuration(lastCallDurationSec)}`
            : call.peerName
            ? `Local P2P session with ${call.peerName}`
            : 'Local P2P Session'}
        </Text>

        {isErrorEnd ? (
          <View style={styles.troubleshootBox}>
            <Text style={styles.troubleshootTitle}>Why did this happen?</Text>
            <Text style={styles.troubleshootText}>
              Many Wi-Fi routers enable AP/Client Isolation that blocks direct P2P
              video packets between phones. Turn on Mobile Hotspot on one phone
              and connect the other phone to it, then retry.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Wi-Fi settings"
              onPress={() => AstroCallNative.openWifiSettings().catch(() => undefined)}
              style={styles.wifiLinkBtn}>
              <Text style={styles.wifiLinkText}>Open Wi-Fi Settings</Text>
            </Pressable>
          </View>
        ) : null}

        {canCallAgain ? (
          <Pressable
            onPress={startVideoCall}
            accessibilityRole="button"
            accessibilityLabel="Call Again"
            style={styles.primaryBtn}>
            <Text style={styles.primaryText}>Call Again</Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={dismissCallSummary}
          accessibilityRole="button"
          accessibilityLabel={
            selectedRole === 'HOST'
              ? 'Return to Host Studio'
              : canCallAgain
              ? 'Back to Pre-Call'
              : 'Find Host'
          }
          style={styles.secondaryBtn}>
          <Text style={styles.secondaryText}>
            {selectedRole === 'HOST'
              ? 'Return to Host Studio'
              : canCallAgain
              ? 'Back to Pre-Call'
              : 'Find Host'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bg,
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xxl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  cardError: {
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  iconCircleWarn: {
    backgroundColor: Colors.warningSoft,
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  troubleshootBox: {
    width: '100%',
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: Spacing.xs + 2,
    marginBottom: Spacing.xs,
  },
  troubleshootTitle: {
    color: Colors.warning,
    fontSize: 12,
    fontWeight: '800',
  },
  troubleshootText: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  wifiLinkBtn: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    marginTop: 2,
  },
  wifiLinkText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    marginBottom: Spacing.sm,
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: Colors.success,
    borderRadius: Radii.md,
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryText: {
    color: Colors.bg,
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryBtn: {
    width: '100%',
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    minHeight: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryText: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
});
