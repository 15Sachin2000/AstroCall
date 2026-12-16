import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AudioRoute } from '../native/types';
import { Colors, Radii, Spacing } from '../theme/tokens';

interface CallControlDockProps {
  isMicEnabled: boolean;
  isCameraEnabled: boolean;
  audioRoute: AudioRoute;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onCycleAudioRoute: () => void;
  onEndCall: () => void;
}

const ROUTE_SHORT: Record<AudioRoute, string> = {
  SPEAKER: 'Speaker',
  EARPIECE: 'Earpiece',
  BLUETOOTH: 'Bluetooth',
  WIRED: 'Headset',
};

export const CallControlDock: React.FC<CallControlDockProps> = ({
  isMicEnabled,
  isCameraEnabled,
  audioRoute,
  onToggleMic,
  onToggleCamera,
  onSwitchCamera,
  onCycleAudioRoute,
  onEndCall,
}) => {
  return (
    <View style={styles.dock}>
      <ControlBtn
        icon={isMicEnabled ? '🎤' : '🔇'}
        label={isMicEnabled ? 'Mute' : 'Unmute'}
        accessibilityLabel={isMicEnabled ? 'Mute microphone' : 'Unmute microphone'}
        active={!isMicEnabled}
        onPress={onToggleMic}
      />
      <ControlBtn
        icon={isCameraEnabled ? '📹' : '🚫'}
        label={isCameraEnabled ? 'Stop Cam' : 'Start Cam'}
        accessibilityLabel={isCameraEnabled ? 'Turn camera off' : 'Turn camera on'}
        active={!isCameraEnabled}
        onPress={onToggleCamera}
      />
      <ControlBtn
        icon="🔄"
        label="Flip"
        accessibilityLabel="Switch front or rear camera"
        disabled={!isCameraEnabled}
        onPress={onSwitchCamera}
      />
      <ControlBtn
        icon={audioRoute === 'SPEAKER' ? '🔊' : audioRoute === 'BLUETOOTH' ? '🎧' : '📱'}
        label={ROUTE_SHORT[audioRoute] || 'Audio'}
        accessibilityLabel={`Switch audio route, currently ${ROUTE_SHORT[audioRoute] || audioRoute}`}
        onPress={onCycleAudioRoute}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="End video call"
        onPress={onEndCall}
        style={styles.endBtn}>
        <Text style={styles.endIcon}>📞</Text>
        <Text style={styles.endLabel}>End</Text>
      </Pressable>
    </View>
  );
};

interface ControlBtnProps {
  icon: string;
  label: string;
  accessibilityLabel: string;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

const ControlBtn: React.FC<ControlBtnProps> = ({
  icon,
  label,
  accessibilityLabel,
  active = false,
  disabled = false,
  onPress,
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled, selected: active }}
    disabled={disabled}
    onPress={onPress}
    style={[
      styles.ctrlBtn,
      active && styles.ctrlBtnActive,
      disabled && styles.ctrlBtnDisabled,
    ]}>
    <Text style={styles.ctrlIcon}>{icon}</Text>
    <Text style={[styles.ctrlLabel, active && styles.ctrlLabelActive]} numberOfLines={1}>
      {label}
    </Text>
  </Pressable>
);

const styles = StyleSheet.create({
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.hudGlass,
    borderWidth: 1,
    borderColor: Colors.hudBorder,
    borderRadius: Radii.xl,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    gap: Spacing.xs + 2,
  },
  ctrlBtn: {
    flex: 1,
    minHeight: 54,
    borderRadius: Radii.md,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 4,
  },
  ctrlBtnActive: {
    backgroundColor: Colors.textPrimary,
  },
  ctrlBtnDisabled: {
    opacity: 0.35,
  },
  ctrlIcon: {
    fontSize: 18,
  },
  ctrlLabel: {
    color: Colors.textPrimary,
    fontSize: 10,
    fontWeight: '700',
    marginTop: 3,
  },
  ctrlLabelActive: {
    color: Colors.bg,
  },
  endBtn: {
    flex: 1.15,
    minHeight: 54,
    borderRadius: Radii.md,
    backgroundColor: Colors.danger,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  endIcon: {
    fontSize: 18,
  },
  endLabel: {
    color: Colors.textPrimary,
    fontSize: 11,
    fontWeight: '800',
    marginTop: 2,
  },
});
