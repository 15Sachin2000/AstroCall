import type { CodegenTypes, HostComponent, ViewProps } from 'react-native';
import { codegenNativeComponent } from 'react-native';

export interface NativeProps extends ViewProps {
  streamRole?: CodegenTypes.WithDefault<'local' | 'remote', 'remote'>;
  mirror?: boolean;
  scaleType?: CodegenTypes.WithDefault<'fill' | 'fit', 'fill'>;
  zOrderMediaOverlay?: boolean;
  active?: boolean;
}

export default codegenNativeComponent<NativeProps>(
  'RtcVideoView',
) as HostComponent<NativeProps>;
