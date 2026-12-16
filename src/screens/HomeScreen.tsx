import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AstroIcon } from '../components/AstroIcon';
import { NetworkBanner } from '../components/NetworkBanner';
import { usePermissions } from '../hooks/usePermissions';
import { useCallStore } from '../store/useCallStore';
import { Colors, Radii, Spacing } from '../theme/tokens';

export const HomeScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const deviceName = useCallStore(s => s.deviceName);
  const setDeviceName = useCallStore(s => s.setDeviceName);
  const network = useCallStore(s => s.network);
  const lastError = useCallStore(s => s.lastError);
  const clearError = useCallStore(s => s.clearError);
  const enterHostMode = useCallStore(s => s.enterHostMode);
  const enterClientMode = useCallStore(s => s.enterClientMode);
  const { permissions, requestCallPermissions } = usePermissions();

  const handleHostPress = async () => {
    clearError();
    const ok = await requestCallPermissions(
      'Grant Camera & Microphone access so you can answer incoming video calls.',
    );
    if (!ok) return;
    await enterHostMode();
  };

  const handleClientPress = async () => {
    clearError();
    const ok = await requestCallPermissions(
      'Grant Camera & Microphone access to preview your video and place local calls.',
    );
    if (!ok) return;
    await enterClientMode();
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 24 },
      ]}
      keyboardShouldPersistTaps="handled">
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.brand}>AstroCall</Text>
          <Text style={styles.tagline}>Local Peer-to-Peer Video Calling</Text>
        </View>
        <Pressable
          onPress={() =>
            requestCallPermissions(
              'Camera and microphone permissions enable two-way local video calls.',
            )
          }
          accessibilityRole="button"
          accessibilityLabel={
            permissions.allCoreGranted
              ? 'Camera and microphone permissions ready'
              : 'Grant camera and microphone permissions'
          }
          style={[
            styles.permPill,
            permissions.allCoreGranted ? styles.permOk : styles.permWarn,
          ]}>
          <Text
            style={[
              styles.permText,
              {
                color: permissions.allCoreGranted
                  ? Colors.success
                  : Colors.warning,
              },
            ]}>
            {permissions.allCoreGranted ? 'Cam & Mic Ready' : 'Permissions'}
          </Text>
        </Pressable>
      </View>

      <NetworkBanner network={network} />

      {lastError ? (
        <Pressable
          onPress={clearError}
          accessibilityRole="button"
          accessibilityLabel={`Error: ${lastError.message}. Tap to dismiss`}
          style={styles.errorBanner}>
          <Text style={styles.errorText}>{lastError.message}</Text>
          <Text style={styles.dismissText}>Dismiss</Text>
        </Pressable>
      ) : null}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Choose Device Mode</Text>
        <Text style={styles.sectionBody}>
          Use one Android phone as Host and the second phone as Client on the same
          Wi-Fi or mobile hotspot.
        </Text>
      </View>

      <Pressable
        onPress={handleHostPress}
        accessibilityRole="button"
        accessibilityLabel="Host a Room. Let another nearby phone call you"
        style={({ pressed }) => [
          styles.modeCard,
          styles.hostCard,
          pressed && styles.cardPressed,
        ]}>
        <View style={styles.modeTop}>
          <View style={[styles.modeIconWrap, { backgroundColor: Colors.primarySoft }]}>
            <AstroIcon name="broadcast" size={22} color={Colors.primary} />
          </View>
          <View style={styles.modeBadge}>
            <Text style={styles.modeBadgeText}>DEVICE A · SERVER</Text>
          </View>
        </View>
        <Text style={styles.modeTitle}>Host a Room</Text>
        <Text style={styles.modeDesc}>
          Open a local room on this phone so the other phone can find and call
          you over Wi-Fi.
        </Text>
        <Text style={styles.modeAction}>Start Host Studio →</Text>
      </Pressable>

      <Pressable
        onPress={handleClientPress}
        accessibilityRole="button"
        accessibilityLabel="Join a Room. Find and call a nearby Host phone"
        style={({ pressed }) => [
          styles.modeCard,
          pressed && styles.cardPressed,
        ]}>
        <View style={styles.modeTop}>
          <View style={[styles.modeIconWrap, { backgroundColor: Colors.successSoft }]}>
            <AstroIcon name="join" size={22} color={Colors.success} />
          </View>
          <View style={[styles.modeBadge, { backgroundColor: Colors.successSoft }]}>
            <Text style={[styles.modeBadgeText, { color: Colors.success }]}>
              DEVICE B · CALLER
            </Text>
          </View>
        </View>
        <Text style={styles.modeTitle}>Join a Room</Text>
        <Text style={styles.modeDesc}>
          Auto-discover nearby Hosts on your Wi-Fi or connect directly with IP
          address and Room Code.
        </Text>
        <Text style={[styles.modeAction, { color: Colors.success }]}>
          Find Nearby Host →
        </Text>
      </Pressable>

      <View style={styles.nameCard}>
        <Text style={styles.nameLabel}>YOUR DEVICE DISPLAY NAME</Text>
        <TextInput
          value={deviceName}
          onChangeText={setDeviceName}
          placeholder="e.g. Pixel 8 Pro"
          placeholderTextColor={Colors.textMuted}
          accessibilityLabel="Your device display name"
          maxLength={28}
          style={styles.nameInput}
        />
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brand: {
    color: Colors.textPrimary,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  tagline: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  permPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 3,
    borderRadius: Radii.pill,
    borderWidth: 1,
  },
  permOk: {
    backgroundColor: Colors.successSoft,
    borderColor: 'rgba(34, 197, 94, 0.35)',
  },
  permWarn: {
    backgroundColor: Colors.warningSoft,
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  permText: {
    fontSize: 12,
    fontWeight: '700',
  },
  errorBanner: {
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
    borderRadius: Radii.md,
    padding: Spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.md,
  },
  errorText: {
    color: Colors.textPrimary,
    fontSize: 13,
    flex: 1,
  },
  dismissText: {
    color: Colors.danger,
    fontSize: 12,
    fontWeight: '700',
  },
  sectionHeader: {
    marginTop: Spacing.xs,
  },
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  sectionBody: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  modeCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xl,
    gap: Spacing.sm,
  },
  hostCard: {
    borderColor: 'rgba(79, 140, 255, 0.38)',
  },
  cardPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  modeTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  modeIconWrap: {
    width: 44,
    height: 44,
    borderRadius: Radii.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modeBadge: {
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  modeBadgeText: {
    color: Colors.primary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  modeTitle: {
    color: Colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
  },
  modeDesc: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  modeAction: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  nameCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  nameLabel: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  nameInput: {
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
  },
});
