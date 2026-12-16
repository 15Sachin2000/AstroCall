import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NetworkBanner } from '../components/NetworkBanner';
import { useKeyboardInset } from '../hooks/useKeyboardInset';
import { useCallStore } from '../store/useCallStore';
import { Colors, Radii, Spacing } from '../theme/tokens';

export const ClientConnectScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const network = useCallStore(s => s.network);
  const discoveredHosts = useCallStore(s => s.discoveredHosts);
  const isDiscovering = useCallStore(s => s.isDiscovering);
  const recentHosts = useCallStore(s => s.recentHosts);
  const connection = useCallStore(s => s.connection);
  const invitePrefill = useCallStore(s => s.invitePrefill);
  const lastError = useCallStore(s => s.lastError);
  const clearError = useCallStore(s => s.clearError);
  const isBusy = useCallStore(s => s.isBusy);
  const rescanHosts = useCallStore(s => s.rescanHosts);
  const connectToHost = useCallStore(s => s.connectToHost);
  const disconnectClient = useCallStore(s => s.disconnectClient);

  const [manualIp, setManualIp] = useState(network.subnetPrefix || '');
  const [manualPort, setManualPort] = useState('8888');
  const [manualRoomId, setManualRoomId] = useState('');
  const didPrefillIp = useRef(Boolean(network.subnetPrefix));
  const keyboardHeight = useKeyboardInset();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [inputFocused, setInputFocused] = useState(false);

  useEffect(() => {
    if (keyboardHeight > 0 && inputFocused) {
      const id = setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 60);
      return () => clearTimeout(id);
    }
  }, [keyboardHeight, inputFocused]);

  useEffect(() => {
    if (!didPrefillIp.current && network.subnetPrefix) {
      didPrefillIp.current = true;
      setManualIp(network.subnetPrefix);
    }
  }, [network.subnetPrefix]);

  useEffect(() => {
    if (!invitePrefill) return;
    if (invitePrefill.ip) {
      didPrefillIp.current = true;
      setManualIp(invitePrefill.ip);
    }
    if (invitePrefill.port) {
      setManualPort(String(invitePrefill.port));
    }
    if (invitePrefill.roomId) {
      setManualRoomId(invitePrefill.roomId);
    }
  }, [invitePrefill]);

  const isConnecting = connection.status === 'CONNECTING' || isBusy;

  const handleManualConnect = () => {
    Keyboard.dismiss();
    const trimmedPort = manualPort.trim();
    if (trimmedPort && !/^\d+$/.test(trimmedPort)) {
      connectToHost(manualIp, -1, manualRoomId);
      return;
    }
    const portNum = trimmedPort ? Number.parseInt(trimmedPort, 10) : 8888;
    connectToHost(manualIp, portNum, manualRoomId);
  };

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 28 + keyboardHeight,
        },
      ]}
      keyboardShouldPersistTaps="handled">
        <View style={styles.topBar}>
          <Pressable
            onPress={disconnectClient}
            accessibilityRole="button"
            accessibilityLabel="Back to home screen"
            style={styles.backBtn}>
            <Text style={styles.backText}>← Back</Text>
          </Pressable>
          <Text style={styles.screenTitle}>Join a Room</Text>
          <Pressable
            onPress={rescanHosts}
            accessibilityRole="button"
            accessibilityLabel="Rescan local network for Host devices"
            style={styles.rescanBtn}>
            <Text style={styles.rescanText}>↻ Rescan</Text>
          </Pressable>
        </View>

        <NetworkBanner network={network} />

        {lastError || connection.status === 'FAILED' ? (
          <View style={styles.errorCard}>
            <View style={styles.errorHeader}>
              <Text style={styles.errorTitle}>Connection Failed</Text>
              <Pressable
                onPress={clearError}
                accessibilityRole="button"
                accessibilityLabel="Dismiss connection error">
                <Text style={styles.errorDismiss}>Dismiss</Text>
              </Pressable>
            </View>
            <Text style={styles.errorText}>
              {lastError?.message ||
                connection.reason ||
                'Unable to connect to Host.'}
            </Text>
          </View>
        ) : null}

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.eyebrow}>NEARBY PHONES ON WI-FI</Text>
            {isDiscovering ? (
              <ActivityIndicator size="small" color={Colors.primary} />
            ) : null}
          </View>

          {discoveredHosts.length > 0 ? (
            <View style={styles.hostList}>
              {discoveredHosts.map(host => (
                <View key={host.serviceName} style={styles.hostItem}>
                  <View style={styles.hostMeta}>
                    <Text style={styles.hostName}>{host.hostName}</Text>
                    <Text style={styles.hostSub}>
                      Room {host.roomId} · {host.ip}:{host.port}
                    </Text>
                  </View>
                  <Pressable
                    disabled={isConnecting}
                    onPress={() =>
                      connectToHost(
                        host.ip,
                        host.port,
                        host.roomId,
                        host.hostName,
                      )
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`Join ${host.hostName} room ${host.roomId}`}
                    accessibilityState={{ disabled: isConnecting }}
                    style={styles.connectPill}>
                    <Text style={styles.connectPillText}>
                      {isConnecting ? '...' : 'Join'}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.emptyDiscovery}>
              <Text style={styles.emptyTitle}>
                {isDiscovering
                  ? 'Looking for nearby rooms on your Wi-Fi...'
                  : 'Search paused — tap Rescan or enter details below'}
              </Text>
              <Text style={styles.emptyHint}>
                Or enter the Wi-Fi Address and Room Code shown on the other
                phone below.
              </Text>
            </View>
          )}
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.eyebrow}>ENTER ROOM DETAILS</Text>

          {recentHosts.length > 0 ? (
            <View style={styles.recentRow}>
              {recentHosts.map(item => (
                <Pressable
                  key={`${item.ip}:${item.port}`}
                  onPress={() => {
                    setManualIp(item.ip);
                    setManualPort(String(item.port));
                    setManualRoomId(item.roomId);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Fill recent room ${item.hostName || item.ip}, code ${item.roomId}`}
                  style={styles.recentChip}>
                  <Text style={styles.recentChipText}>
                    {item.hostName ? `${item.hostName} · ${item.roomId}` : `${item.ip} · ${item.roomId}`}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.inputRow}>
            <View style={styles.ipWrap}>
              <Text style={styles.inputLabel}>Wi-Fi Address (IP)</Text>
              <View style={styles.inputWithClear}>
                <TextInput
                  value={manualIp}
                  onChangeText={setManualIp}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  placeholder="192.168.1.42"
                  placeholderTextColor={Colors.textMuted}
                  keyboardType="numeric"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.inputInner}
                />
                {manualIp.length > 0 ? (
                  <Pressable
                    onPress={() => setManualIp('')}
                    accessibilityRole="button"
                    accessibilityLabel="Clear IP address"
                    style={styles.clearBtn}>
                    <Text style={styles.clearBtnText}>✕</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
            <View style={styles.portWrap}>
              <Text style={styles.inputLabel}>Port</Text>
              <TextInput
                value={manualPort}
                onChangeText={setManualPort}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                placeholder="8888"
                placeholderTextColor={Colors.textMuted}
                keyboardType="number-pad"
                maxLength={5}
                style={styles.input}
              />
            </View>
          </View>

          <View>
            <Text style={styles.inputLabel}>Room Code</Text>
            <TextInput
              value={manualRoomId}
              onChangeText={text => setManualRoomId(text.toUpperCase())}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              placeholder="AK-7K9M"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={handleManualConnect}
              style={styles.input}
            />
          </View>

          <Pressable
            disabled={isConnecting}
            onPress={handleManualConnect}
            accessibilityRole="button"
            accessibilityLabel="Join Room"
            accessibilityState={{ disabled: isConnecting }}
            style={[
              styles.primaryBtn,
              isConnecting && styles.primaryBtnDisabled,
            ]}>
            {isConnecting ? (
              <ActivityIndicator color={Colors.textPrimary} />
            ) : (
              <Text style={styles.primaryBtnText}>Join Room</Text>
            )}
          </Pressable>
        </View>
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
  rescanBtn: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  rescanText: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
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
  sectionCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  sectionHeader: {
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
  hostList: {
    gap: Spacing.sm + 2,
  },
  hostItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  hostMeta: {
    flex: 1,
  },
  hostName: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  hostSub: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  connectPill: {
    backgroundColor: Colors.primary,
    borderRadius: Radii.sm,
    paddingHorizontal: Spacing.lg,
    minHeight: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  connectPillText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  emptyDiscovery: {
    paddingVertical: Spacing.sm,
    gap: 6,
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  emptyHint: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  recentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  recentChip: {
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  recentChipText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  inputRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  ipWrap: {
    flex: 2,
  },
  portWrap: {
    flex: 1,
  },
  inputLabel: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    fontVariant: ['tabular-nums'],
  },
  inputWithClear: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
  },
  inputInner: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    fontVariant: ['tabular-nums'],
  },
  clearBtn: {
    paddingHorizontal: Spacing.md,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  clearBtnText: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  primaryBtn: {
    backgroundColor: Colors.primary,
    borderRadius: Radii.md,
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  primaryBtnDisabled: {
    opacity: 0.7,
  },
  primaryBtnText: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
});
