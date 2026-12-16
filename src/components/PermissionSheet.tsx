import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePermissions } from '../hooks/usePermissions';
import { useCallStore } from '../store/useCallStore';
import { Colors, Radii, Spacing } from '../theme/tokens';

export const PermissionSheet: React.FC = () => {
  const visible = useCallStore(s => s.permissionSheetVisible);
  const reason = useCallStore(s => s.permissionSheetReason);
  const hidePermissionSheet = useCallStore(s => s.hidePermissionSheet);
  const { permissions, requestCallPermissions, openSettings } = usePermissions();

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={hidePermissionSheet}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.eyebrow}>DEVICE PERMISSIONS</Text>
          <Text style={styles.title}>Camera & Microphone Required</Text>
          <Text style={styles.body}>
            {reason ||
              'AstroCall streams audio and video directly between your two devices over local Wi-Fi. Grant access to place or answer calls.'}
          </Text>

          <View style={styles.statusList}>
            <View style={styles.statusRow}>
              <Text style={styles.statusLabel}>Camera</Text>
              <Text
                style={[
                  styles.statusBadge,
                  permissions.camera === 'GRANTED' ? styles.granted : styles.denied,
                ]}>
                {permissions.camera === 'GRANTED' ? 'Granted' : 'Denied'}
              </Text>
            </View>
            <View style={styles.statusRow}>
              <Text style={styles.statusLabel}>Microphone</Text>
              <Text
                style={[
                  styles.statusBadge,
                  permissions.microphone === 'GRANTED' ? styles.granted : styles.denied,
                ]}>
                {permissions.microphone === 'GRANTED' ? 'Granted' : 'Denied'}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={() => requestCallPermissions(reason)}
            accessibilityRole="button"
            accessibilityLabel="Allow Camera and Microphone"
            style={styles.primaryBtn}>
            <Text style={styles.primaryText}>Allow Camera & Microphone</Text>
          </Pressable>

          <Pressable
            onPress={openSettings}
            accessibilityRole="button"
            accessibilityLabel="Open App Settings"
            style={styles.secondaryBtn}>
            <Text style={styles.secondaryText}>Open App Settings</Text>
          </Pressable>

          <Pressable
            onPress={hidePermissionSheet}
            accessibilityRole="button"
            accessibilityLabel="Not now, close permissions prompt"
            style={styles.cancelBtn}>
            <Text style={styles.cancelText}>Not Now</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xxl,
  },
  eyebrow: {
    color: Colors.primary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    marginTop: Spacing.xs,
  },
  body: {
    color: Colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: Spacing.sm,
  },
  statusList: {
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    marginTop: Spacing.lg,
    gap: Spacing.sm,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusLabel: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  statusBadge: {
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    overflow: 'hidden',
  },
  granted: {
    color: Colors.success,
    backgroundColor: Colors.successSoft,
  },
  denied: {
    color: Colors.danger,
    backgroundColor: Colors.dangerSoft,
  },
  primaryBtn: {
    backgroundColor: Colors.primary,
    borderRadius: Radii.md,
    minHeight: 50,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.xl,
  },
  primaryText: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.sm + 2,
  },
  secondaryText: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  cancelBtn: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  cancelText: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
});
