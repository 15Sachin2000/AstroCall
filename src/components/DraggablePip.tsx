import React, { useMemo, useRef } from 'react';
import {
  Animated,
  Dimensions,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { RtcVideoView } from '../native/RtcVideoView';
import { Colors, Radii } from '../theme/tokens';

interface DraggablePipProps {
  streamRole: 'local' | 'remote';
  mirror: boolean;
  cameraEnabled: boolean;
  label: string;
  topInset: number;
  bottomInset: number;
  onSwapPress: () => void;
}

const PIP_W = 112;
const PIP_H = 160;
const MARGIN = 16;

export const DraggablePip: React.FC<DraggablePipProps> = ({
  streamRole,
  mirror,
  cameraEnabled,
  label,
  topInset,
  bottomInset,
  onSwapPress,
}) => {
  const { width: screenW, height: screenH } = Dimensions.get('window');
  const minX = MARGIN;
  const maxX = Math.max(MARGIN, screenW - PIP_W - MARGIN);
  const minY = topInset + 72;
  const maxY = Math.max(minY, screenH - PIP_H - bottomInset - 112);

  const pos = useRef(new Animated.ValueXY({ x: maxX, y: minY })).current;
  const currentPos = useRef({ x: maxX, y: minY });
  const onSwapPressRef = useRef(onSwapPress);
  onSwapPressRef.current = onSwapPress;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          pos.setOffset({ x: currentPos.current.x, y: currentPos.current.y });
          pos.setValue({ x: 0, y: 0 });
        },
        onPanResponderMove: Animated.event([null, { dx: pos.x, dy: pos.y }], {
          useNativeDriver: false,
        }),
        onPanResponderRelease: (_, gesture) => {
          pos.flattenOffset();
          const movedDist = Math.hypot(gesture.dx, gesture.dy);
          if (movedDist < 8) {
            onSwapPressRef.current();
            return;
          }
          const rawX = currentPos.current.x + gesture.dx;
          const rawY = currentPos.current.y + gesture.dy;
          const snapX = rawX < (minX + maxX) / 2 ? minX : maxX;
          const snapY = rawY < (minY + maxY) / 2 ? minY : maxY;
          currentPos.current = { x: snapX, y: snapY };
          Animated.spring(pos, {
            toValue: { x: snapX, y: snapY },
            useNativeDriver: false,
            friction: 7,
          }).start();
        },
      }),
    [maxX, maxY, minX, minY, pos],
  );

  return (
    <Animated.View
      accessible
      accessibilityRole="button"
      accessibilityLabel={`Picture in picture ${label} video. Tap to swap views or drag to reposition.`}
      {...panResponder.panHandlers}
      style={[
        styles.pipContainer,
        { transform: [{ translateX: pos.x }, { translateY: pos.y }] },
      ]}>
      {cameraEnabled ? (
        <RtcVideoView
          streamRole={streamRole}
          mirror={mirror}
          scaleType="fill"
          zOrderMediaOverlay
          style={styles.video}
        />
      ) : (
        <View style={styles.offFallback}>
          <Text style={styles.offIcon}>📷</Text>
          <Text style={styles.offText}>Cam Off</Text>
        </View>
      )}
      <View style={styles.labelPill}>
        <Text style={styles.labelText} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  pipContainer: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: PIP_W,
    height: PIP_H,
    borderRadius: Radii.lg,
    overflow: 'hidden',
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1.5,
    borderColor: Colors.hudBorder,
    elevation: 10,
  },
  video: {
    flex: 1,
  },
  offFallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    gap: 4,
  },
  offIcon: {
    fontSize: 22,
  },
  offText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  labelPill: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    right: 6,
    backgroundColor: Colors.hudGlass,
    borderRadius: Radii.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
  },
  labelText: {
    color: Colors.textPrimary,
    fontSize: 10,
    fontWeight: '700',
  },
});
