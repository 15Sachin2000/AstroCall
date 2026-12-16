import React from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NetworkBanner } from '../components/NetworkBanner';
import { useCallStore } from '../store/useCallStore';
import { Colors, Radii, Spacing } from '../theme/tokens';
import { buildShareInviteMessage } from '../utils/deepLink';

export const HostLobbyScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const server = useCallStore(s => s.server);
  const connection = useCallStore(s => s.connection);
  const network = useCallStore(s => s.network);
  const lastError = useCallStore(s => s.lastError);
  const clearError = useCallStore(s => s.clearError);
  const isBusy = useCallStore(s => s.isBusy);
  const startHosting = useCallStore(s => s.startHosting);
  const stopHosting = useCallStore(s => s.stopHosting);
  const leaveHostMode = useCallStore(s => s.leaveHostMode);

  const isListening = server.status === 'LISTENING';
  const hasClient = connection.status === 'ROOM_JOINED';

  const handleBack = () => {
    if (isListening || hasClient) {
      Alert.alert(
        'Close This Room?',
        'Leaving will close your room and disconnect the other phone.',
        [
          { text: 'Stay', style: 'cancel' },
          {
            text: 'Close & Leave',
            style: 'destructive',
            onPress: () => leaveHostMode(),
          },
        ],
      );
    } else {
      leaveHostMode();
    }
  };

  const handleShareDetails = () => {
    if (!isListening) return;
    Share.share({
      message: buildShareInviteMessage({
        ip: server.ip,
        port: server.port,
        roomId: server.roomId,
        hostName: server.hostName,
      }),
    }).catch(() => undefined);
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28 },
      ]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel="Back to home screen"
          style={styles.backBtn}>
          <Text style={styles.backText}>← Back</Text>
        </Pressable>
        <Text style={styles.screenTitle}>Your Room</Text>
        <View
          style={[
            styles.statusPill,
            isListening ? styles.pillOn : styles.pillOff,
          ]}>
          <View
            style={[
              styles.dot,
              { backgroundColor: isListening ? Colors.success : Colors.textMuted },
            ]}
          />
          <Text style={styles.pillText}>
            {isListening ? 'ROOM OPEN' : 'CLOSED'}
          </Text>
        </View>
      </View>

      <NetworkBanner network={network} />

      {lastError ? (
        <View style={styles.errorCard}>
          <View style={styles.errorHeader}>
            <Text style={styles.errorTitle}>Room Notice</Text>
            <Pressable
              onPress={clearError}
              accessibilityRole="button"
              accessibilityLabel="Dismiss room error">
              <Text style={styles.errorDismiss}>Dismiss</Text>
            </Pressable>
          </View>
          <Text style={styles.errorText}>{lastError.message}</Text>
        </View>
      ) : null}

      <View style={styles.connectionCard}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.eyebrow}>ROOM CODE</Text>
          {isListening ? (
            <Pressable
              onPress={handleShareDetails}
              accessibilityRole="button"
              accessibilityLabel="Share room IP, port, and code"
              style={styles.shareBtn}>
              <Text style={styles.shareText}>Share Details</Text>
            </Pressable>
          ) : null}
        </View>

        <Text style={styles.roomCode}>
          {isListening ? server.roomId : '— — — —'}
        </Text>

        <View style={styles.detailsGrid}>
          <View style={styles.detailCell}>
            <Text style={styles.detailLabel}>WI-FI ADDRESS (IP)</Text>
            <Text style={styles.detailValue}>
              {isListening ? server.ip : 'Closed'}
            </Text>
          </View>
          <View style={styles.detailCell}>
            <Text style={styles.detailLabel}>PORT</Text>
            <Text style={styles.detailValue}>
              {isListening ? String(server.port) : '—'}
            </Text>
          </View>
        </View>

        <View style={styles.nsdRow}>
          <View
            style={[
              styles.dot,
              {
                backgroundColor:
                  isListening && server.nsdRegistered
                    ? Colors.primary
                    : Colors.textMuted,
              },
            ]}
          />
          <Text style={styles.nsdText}>
            {isListening
              ? server.nsdRegistered
                ? 'Visible to nearby phones on this Wi-Fi'
                : 'If not found automatically, enter the IP & Room Code on the other phone'
              : 'Open the room so the other phone can connect'}
          </Text>
        </View>
      </View>

      <View style={styles.peerCard}>
        <Text style={styles.eyebrow}>CONNECTED PERSON</Text>
        {hasClient ? (
          <View style={styles.peerConnectedWrap}>
            <View style={styles.peerBadge}>
              <Text style={styles.peerInitial}>
                {connection.peerName.slice(0, 1).toUpperCase() || 'C'}
              </Text>
            </View>
            <View style={styles.peerTextWrap}>
              <Text style={styles.peerName}>{connection.peerName}</Text>
              <Text style={styles.peerSub}>
                Joined Room {server.roomId}
              </Text>
            </View>
            <View style={styles.readyTag}>
              <Text style={styles.readyTagText}>Ready</Text>
            </View>
          </View>
        ) : (
          <View style={styles.waitingWrap}>
            <Text style={styles.waitingTitle}>
              {isListening
                ? 'Waiting for someone to join...'
                : 'Your room is currently closed'}
            </Text>
            <Text style={styles.waitingSub}>
              {isListening
                ? 'Have the other person open Join a Room on the same Wi-Fi or Hotspot. Incoming calls will ring here.'
                : 'Tap Open Room below to let someone connect.'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.tipBox}>
        <Text style={styles.tipTitle}>Not showing up automatically?</Text>
        <Text style={styles.tipText}>
          Some mobile hotspots don’t support auto-search. Just enter the Wi-Fi
          address, port, and Room Code shown above on the other phone.
        </Text>
      </View>

      <Pressable
        disabled={isBusy}
        onPress={isListening ? stopHosting : startHosting}
        accessibilityRole="button"
        accessibilityLabel={
          isListening ? 'Close room' : 'Open room'
        }
        accessibilityState={{ disabled: isBusy }}
        style={[
          styles.toggleBtn,
          isListening ? styles.stopBtn : styles.startBtn,
        ]}>
        <Text style={styles.toggleBtnText}>
          {isBusy
            ? 'Working...'
            : isListening
            ? 'Close Room'
            : 'Open Room'}
        </Text>
      </Pressable>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  content: {
    paddingHorizontal: Spacing.xl,
    gap: Spacing.lg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingRight: Spacing.md,
  },
  backText: {
    color: Colors.primary,
    fontSize: 15,
    fontWeight: '700',
  },
  screenTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  pillOn: {
    backgroundColor: Colors.successSoft,
    borderColor: 'rgba(34, 197, 94, 0.4)',
  },
  pillOff: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: Radii.pill,
  },
  pillText: {
    color: Colors.textPrimary,
    fontSize: 11,
    fontWeight: '800',
  },
  errorCard: {
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
    borderRadius: Radii.md,
    padding: Spacing.md,
    gap: 4,
  },
  errorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorTitle: {
    color: Colors.danger,
    fontSize: 12,
    fontWeight: '800',
  },
  errorDismiss: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  errorText: {
    color: Colors.textPrimary,
    fontSize: 13,
  },
  connectionCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(79, 140, 255, 0.35)',
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eyebrow: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  shareBtn: {
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  shareText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  roomCode: {
    color: Colors.textPrimary,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 3,
    fontVariant: ['tabular-nums'],
  },
  detailsGrid: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  detailCell: {
    flex: 1,
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
  },
  detailLabel: {
    color: Colors.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  detailValue: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  nsdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: 2,
  },
  nsdText: {
    color: Colors.textSecondary,
    fontSize: 12,
    flex: 1,
  },
  peerCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  peerConnectedWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  peerBadge: {
    width: 44,
    height: 44,
    borderRadius: Radii.pill,
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  peerInitial: {
    color: Colors.primary,
    fontSize: 18,
    fontWeight: '800',
  },
  peerTextWrap: {
    flex: 1,
  },
  peerName: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  peerSub: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  readyTag: {
    backgroundColor: Colors.successSoft,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  readyTagText: {
    color: Colors.success,
    fontSize: 12,
    fontWeight: '700',
  },
  waitingWrap: {
    gap: 4,
  },
  waitingTitle: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  waitingSub: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  tipBox: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: 4,
  },
  tipTitle: {
    color: Colors.warning,
    fontSize: 12,
    fontWeight: '800',
  },
  tipText: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  toggleBtn: {
    minHeight: 54,
    borderRadius: Radii.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  startBtn: {
    backgroundColor: Colors.primary,
  },
  stopBtn: {
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
  },
  toggleBtnText: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
});
