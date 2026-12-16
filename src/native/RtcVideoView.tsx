import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import RtcVideoViewNativeComponent from '../specs/RtcVideoViewNativeComponent';

interface RtcVideoViewProps {
  streamRole: 'local' | 'remote';
  mirror?: boolean;
  scaleType?: 'fill' | 'fit';
  zOrderMediaOverlay?: boolean;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const RtcVideoView: React.FC<RtcVideoViewProps> = ({
  streamRole,
  mirror = false,
  scaleType = 'fill',
  zOrderMediaOverlay = false,
  active = true,
  style,
}) => {
  return (
    <RtcVideoViewNativeComponent
      streamRole={streamRole}
      mirror={mirror}
      scaleType={scaleType}
      zOrderMediaOverlay={zOrderMediaOverlay}
      active={active}
      style={style}
    />
  );
};
