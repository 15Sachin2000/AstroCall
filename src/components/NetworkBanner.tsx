import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AstroCallNative } from '../native/AstroCallNative';
import type { NetworkStatus } from '../native/types';
import { Colors, Radii, Spacing } from '../theme/tokens';

interface NetworkBannerProps {
  network: NetworkStatus;
}

export const NetworkBanner: React.FC<NetworkBannerProps> = ({ network }) => {
  const getBadgeMeta = () => {
    if (!network.isLocalReady) {
      return {
        dotColor: Colors.danger,
        bgColor: Colors.dangerSoft,
        borderColor: 'rgba(239, 68, 68, 0.38)',
        title:
          network.transport === 'CELLULAR'
            ? 'Cellular only — no local Wi-Fi or Hotspot'
            : 'No local network detected',
        subtitle: 'Connect both devices to the same Wi-Fi or Mobile Hotspot.',
        showWifiBtn: true,
      };
    }

    if (network.hasActiveVpn) {
      return {
        dotColor: Colors.warning,
        bgColor: Colors.warningSoft,
        borderColor: 'rgba(245, 158, 11, 0.42)',
        title: `${network.transport === 'HOTSPOT' ? 'Hotspot' : 'Wi-Fi'} · ${network.localIp} (VPN Active)`,
        subtitle: 'Active VPN may block local LAN discovery & P2P audio/video.',
        showWifiBtn: false,
      };
    }

    return {
      dotColor: Colors.success,
      bgColor: Colors.successSoft,
      borderColor: 'rgba(34, 197, 94, 0.32)',
      title:
        network.transport === 'HOTSPOT'
          ? `Mobile Hotspot Ready · ${network.localIp}`
          : `Wi-Fi Ready · ${network.localIp}`,
      subtitle: 'Local P2P ready · Zero cloud servers',
      showWifiBtn: false,
    };
  };

  const meta = getBadgeMeta();

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: meta.bgColor, borderColor: meta.borderColor },
      ]}>
      <View style={styles.row}>
        <View style={[styles.dot, { backgroundColor: meta.dotColor }]} />
        <View style={styles.textWrap}>
          <Text style={styles.title} numberOfLines={1}>
            {meta.title}
          </Text>
          <Text style={styles.subtitle}>{meta.subtitle}</Text>
        </View>
        {meta.showWifiBtn ? (
          <Pressable
            onPress={() => AstroCallNative.openWifiSettings().catch(() => undefined)}
            accessibilityRole="button"
            accessibilityLabel="Open Wi-Fi settings"
            style={styles.wifiBtn}>
            <Text style={styles.wifiBtnText}>Wi-Fi</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 2,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: Radii.pill,
  },
  textWrap: {
    flex: 1,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  wifiBtn: {
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radii.sm,
  },
  wifiBtnText: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
});
