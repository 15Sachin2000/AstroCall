import React from 'react';
import { StyleSheet, View } from 'react-native';

export type AstroIconName =
  | 'broadcast'
  | 'join'
  | 'phone'
  | 'mic'
  | 'mic-off'
  | 'cam'
  | 'cam-off'
  | 'flip'
  | 'speaker'
  | 'earpiece'
  | 'bluetooth'
  | 'wired'
  | 'hangup'
  | 'warning';

interface AstroIconProps {
  name: AstroIconName;
  size?: number;
  color?: string;
}

/**
 * Pure geometric vector-style UI icons rendered consistently across Android OEMs
 * without native font linking or emoji variance.
 */
export const AstroIcon: React.FC<AstroIconProps> = ({
  name,
  size = 20,
  color = '#F8FAFC',
}) => {
  const s = size;

  switch (name) {
    case 'broadcast':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={[
              styles.broadcastArc,
              {
                width: s * 0.9,
                height: s * 0.9,
                borderRadius: s * 0.45,
                borderColor: color,
                transform: [{ rotate: '-45deg' }],
              },
            ]}>
            <View
              style={[
                styles.broadcastArc,
                {
                  width: s * 0.52,
                  height: s * 0.52,
                  borderRadius: s * 0.26,
                  borderColor: color,
                },
              ]}>
              <View
                style={{
                  width: s * 0.2,
                  height: s * 0.2,
                  borderRadius: s * 0.1,
                  backgroundColor: color,
                }}
              />
            </View>
          </View>
        </View>
      );

    case 'warning':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={[
              styles.warnCircle,
              {
                width: s * 0.9,
                height: s * 0.9,
                borderRadius: s * 0.45,
                borderColor: color,
              },
            ]}>
            <View
              style={[
                styles.warnBar,
                {
                  height: s * 0.34,
                  backgroundColor: color,
                },
              ]}
            />
            <View
              style={{
                width: s * 0.12,
                height: s * 0.12,
                borderRadius: s * 0.06,
                backgroundColor: color,
                marginTop: s * 0.08,
              }}
            />
          </View>
        </View>
      );

    case 'join':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={[
              styles.joinFrame,
              {
                width: s * 0.68,
                height: s * 0.88,
                borderRadius: s * 0.14,
                borderColor: color,
              },
            ]}>
            <View
              style={{
                width: s * 0.28,
                height: s * 0.28,
                borderRadius: s * 0.14,
                backgroundColor: color,
              }}
            />
          </View>
        </View>
      );

    case 'phone':
    case 'hangup':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.85,
              height: s * 0.34,
              borderTopLeftRadius: s * 0.25,
              borderTopRightRadius: s * 0.25,
              borderBottomLeftRadius: s * 0.08,
              borderBottomRightRadius: s * 0.08,
              backgroundColor: color,
              transform: name === 'hangup' ? undefined : [{ rotate: '-28deg' }],
            }}
          />
        </View>
      );

    case 'mic':
    case 'mic-off':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.36,
              height: s * 0.52,
              borderRadius: s * 0.18,
              backgroundColor: color,
            }}
          />
          <View
            style={[
              styles.micCup,
              {
                width: s * 0.58,
                height: s * 0.28,
                borderBottomLeftRadius: s * 0.29,
                borderBottomRightRadius: s * 0.29,
                borderColor: color,
                marginTop: -s * 0.16,
              },
            ]}
          />
          <View style={[styles.micStem, { height: s * 0.16, backgroundColor: color }]} />
          {name === 'mic-off' ? <Slash color={color} size={s} /> : null}
        </View>
      );

    case 'cam':
    case 'cam-off':
      return (
        <View style={[styles.box, styles.row, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.62,
              height: s * 0.5,
              borderRadius: s * 0.12,
              backgroundColor: color,
            }}
          />
          <View
            style={[
              styles.triangle,
              {
                marginLeft: s * 0.06,
                borderTopWidth: s * 0.18,
                borderBottomWidth: s * 0.18,
                borderRightWidth: s * 0.24,
                borderRightColor: color,
              },
            ]}
          />
          {name === 'cam-off' ? <Slash color={color} size={s} /> : null}
        </View>
      );

    case 'flip':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={[
              styles.flipRing,
              {
                width: s * 0.78,
                height: s * 0.78,
                borderRadius: s * 0.39,
                borderColor: color,
              },
            ]}>
            <View
              style={[
                styles.flipDot,
                {
                  width: s * 0.24,
                  height: s * 0.24,
                  borderRadius: s * 0.12,
                  borderColor: color,
                },
              ]}
            />
          </View>
        </View>
      );

    case 'speaker':
      return (
        <View style={[styles.box, styles.row, { width: s, height: s }]}>
          <View
            style={[
              styles.speakerBox,
              {
                width: s * 0.26,
                height: s * 0.32,
                backgroundColor: color,
              },
            ]}
          />
          <View
            style={[
              styles.triangle,
              {
                borderTopWidth: s * 0.26,
                borderBottomWidth: s * 0.26,
                borderRightWidth: s * 0.24,
                borderRightColor: color,
                marginLeft: -s * 0.05,
              },
            ]}
          />
          <View
            style={[
              styles.speakerWave,
              {
                width: s * 0.24,
                height: s * 0.56,
                borderRadius: s * 0.24,
                borderColor: color,
                marginLeft: s * 0.06,
              },
            ]}
          />
        </View>
      );

    case 'earpiece':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={[
              styles.earpieceBody,
              {
                width: s * 0.58,
                height: s * 0.86,
                borderRadius: s * 0.14,
                borderColor: color,
                paddingTop: s * 0.1,
              },
            ]}>
            <View
              style={[
                styles.earpieceSlot,
                {
                  width: s * 0.24,
                  backgroundColor: color,
                },
              ]}
            />
          </View>
        </View>
      );

    case 'bluetooth':
    case 'wired':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={[
              styles.headsetBand,
              {
                width: s * 0.78,
                height: s * 0.55,
                borderTopLeftRadius: s * 0.39,
                borderTopRightRadius: s * 0.39,
                borderColor: color,
              },
            ]}
          />
          <View style={[styles.row, styles.headsetCups, { width: s * 0.82 }]}>
            <View
              style={{
                width: s * 0.2,
                height: s * 0.32,
                borderRadius: s * 0.08,
                backgroundColor: color,
              }}
            />
            <View
              style={{
                width: s * 0.2,
                height: s * 0.32,
                borderRadius: s * 0.08,
                backgroundColor: color,
              }}
            />
          </View>
        </View>
      );
  }
};

const Slash: React.FC<{ color: string; size: number }> = ({ color, size }) => (
  <View
    pointerEvents="none"
    style={[
      styles.slash,
      {
        width: size * 1.05,
        backgroundColor: color,
        transform: [{ rotate: '-45deg' }],
      },
    ]}
  />
);

const styles = StyleSheet.create({
  box: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  row: {
    flexDirection: 'row',
  },
  broadcastArc: {
    borderWidth: 2,
    borderBottomColor: 'transparent',
    borderLeftColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
  },
  joinFrame: {
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  micCup: {
    borderWidth: 2,
    borderTopWidth: 0,
  },
  micStem: {
    width: 2,
  },
  triangle: {
    width: 0,
    height: 0,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  flipRing: {
    borderWidth: 2.2,
    borderRightColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
  },
  flipDot: {
    borderWidth: 2,
  },
  speakerBox: {
    borderRadius: 2,
  },
  speakerWave: {
    borderWidth: 2,
    borderLeftWidth: 0,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  earpieceBody: {
    borderWidth: 2,
    alignItems: 'center',
  },
  earpieceSlot: {
    height: 2,
    borderRadius: 1,
  },
  headsetBand: {
    borderWidth: 2.2,
    borderBottomWidth: 0,
  },
  headsetCups: {
    justifyContent: 'space-between',
    marginTop: -2,
  },
  slash: {
    position: 'absolute',
    height: 2.2,
    borderRadius: 2,
  },
  warnCircle: {
    borderWidth: 2.2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  warnBar: {
    width: 2.4,
    borderRadius: 1.5,
  },
});
