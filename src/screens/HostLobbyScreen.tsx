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
        'Stop Host Server?',
        'Leaving Host Studio will stop your local signaling server and disconnect any joined Client.',
        [
          { text: 'Stay', style: 'cancel' },
          {
            text: 'Stop & Leave',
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
      message: `Join my AstroCall room\nIP: ${server.ip}\nPort: ${server.port}\nRoom Code: ${server.roomId}`,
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
        <Text style={styles.screenTitle}>Host Studio</Text>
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
            {isListening ? 'SERVER ON' : server.status}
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
            <Text style={styles.detailLabel}>HOST IP ADDRESS</Text>
            <Text style={styles.detailValue}>
              {isListening ? server.ip : 'Not running'}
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
                ? 'Discoverable on nearby Wi-Fi (Android NSD)'
                : 'Auto-discovery unavailable — Client can connect via IP & Room Code'
              : 'Start the room so another phone can connect'}
          </Text>
        </View>
      </View>

      <View style={styles.peerCard}>
        <Text style={styles.eyebrow}>CONNECTED PEER</Text>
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
                {connection.peerIp || 'Local LAN'} · Joined room {server.roomId}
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
                ? 'Waiting for Client device to join...'
                : 'Server is currently stopped'}
            </Text>
            <Text style={styles.waitingSub}>
              {isListening
                ? 'Open Join a Room on the second Android phone. Incoming calls will ring automatically here.'
                : 'Tap Start Local Server below to listen for connections.'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.tipBox}>
        <Text style={styles.tipTitle}>Hotspot Tip</Text>
        <Text style={styles.tipText}>
          Some mobile hotspots block mDNS discovery packets. If the Client
          device does not see this room automatically, enter the IP address,
          port, and Room Code manually.
        </Text>
      </View>

      <Pressable
        disabled={isBusy}
        onPress={isListening ? stopHosting : startHosting}
        accessibilityRole="button"
        accessibilityLabel={
          isListening ? 'Stop local server' : 'Start local server'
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
            ? 'Stop Local Server'
            : 'Start Local Server'}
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
