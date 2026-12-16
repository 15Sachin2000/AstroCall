import React, { useEffect, useRef } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePermissions } from '../hooks/usePermissions';
import { useCallStore } from '../store/useCallStore';
import { Colors, Radii, Spacing } from '../theme/tokens';

export const IncomingCallModal: React.FC = () => {
  const incomingCall = useCallStore(s => s.incomingCall);
  const acceptIncomingCall = useCallStore(s => s.acceptIncomingCall);
  const rejectIncomingCall = useCallStore(s => s.rejectIncomingCall);
  const { requestCallPermissions } = usePermissions();

  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!incomingCall) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.15, duration: 750, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [incomingCall, pulse]);

  if (!incomingCall) return null;

  const handleAccept = async () => {
    const ok = await requestCallPermissions(
      'Grant Camera & Microphone access to answer the incoming video call.',
    );
    if (!ok) return;
    await acceptIncomingCall();
  };

  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent>
      <View style={styles.container}>
        <View style={styles.topInfo}>
          <View style={styles.roomPill}>
            <Text style={styles.roomPillText}>ROOM {incomingCall.roomId}</Text>
          </View>
          <Text style={styles.eyebrow}>INCOMING LOCAL VIDEO CALL</Text>
        </View>

        <View style={styles.center}>
          <Animated.View style={[styles.pulseRing, { transform: [{ scale: pulse }] }]}>
            <View style={styles.avatar}>
              <Text style={styles.avatarInitial}>
                {incomingCall.callerName.slice(0, 1).toUpperCase() || 'C'}
              </Text>
            </View>
          </Animated.View>

          <Text style={styles.callerName}>{incomingCall.callerName}</Text>
          <Text style={styles.callerIp}>
            {incomingCall.callerIp ? `Local Peer · ${incomingCall.callerIp}` : 'Local Wi-Fi Peer'}
          </Text>
        </View>

        <View style={styles.actionsRow}>
          <View style={styles.actionItem}>
            <Pressable
              onPress={rejectIncomingCall}
              accessibilityRole="button"
              accessibilityLabel="Decline incoming call"
              style={[styles.circleBtn, styles.declineBtn]}>
              <Text style={styles.btnIcon}>✕</Text>
            </Pressable>
            <Text style={styles.actionLabel}>Decline</Text>
          </View>

          <View style={styles.actionItem}>
            <Pressable
              onPress={handleAccept}
              accessibilityRole="button"
              accessibilityLabel="Accept incoming call"
              style={[styles.circleBtn, styles.acceptBtn]}>
              <Text style={styles.btnIcon}>✓</Text>
            </Pressable>
            <Text style={styles.actionLabel}>Accept</Text>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
    justifyContent: 'space-between',
    paddingVertical: 64,
    paddingHorizontal: Spacing.xxl,
  },
  topInfo: {
    alignItems: 'center',
    gap: Spacing.md,
  },
  roomPill: {
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.borderActive,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radii.pill,
  },
  roomPillText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    fontVariant: ['tabular-nums'],
  },
  eyebrow: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  center: {
    alignItems: 'center',
  },
  pulseRing: {
    width: 136,
    height: 136,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(79, 140, 255, 0.16)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.xxl,
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 2,
    borderColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: {
    color: Colors.textPrimary,
    fontSize: 40,
    fontWeight: '700',
  },
  callerName: {
    color: Colors.textPrimary,
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
  },
  callerIp: {
    color: Colors.textSecondary,
    fontSize: 14,
    marginTop: Spacing.xs + 2,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: Spacing.xl,
  },
  actionItem: {
    alignItems: 'center',
    gap: Spacing.sm,
  },
  circleBtn: {
    width: 72,
    height: 72,
    borderRadius: Radii.pill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  declineBtn: {
    backgroundColor: Colors.danger,
  },
  acceptBtn: {
    backgroundColor: Colors.success,
  },
  btnIcon: {
    color: Colors.textPrimary,
    fontSize: 28,
    fontWeight: '700',
  },
  actionLabel: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
});
