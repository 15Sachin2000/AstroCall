import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

jest.mock('../src/native/AstroCallNative', () => ({
  AstroCallNative: {
    getNetworkStatus: jest.fn(async () => ({
      transport: 'WIFI',
      localIp: '192.168.1.42',
      subnetPrefix: '192.168.1.',
      isLocalReady: true,
      hasActiveVpn: false,
      allLocalIps: ['192.168.1.42'],
    })),
    getSystemSnapshot: jest.fn(async () => ({
      role: 'NONE',
      serverStatus: 'STOPPED',
      serverIp: '',
      serverPort: 8888,
      roomId: '',
      hostName: '',
      nsdRegistered: false,
      connectionStatus: 'DISCONNECTED',
      peerName: '',
      peerIp: '',
      callState: 'IDLE',
      callId: '',
      isMicEnabled: true,
      isCameraEnabled: true,
      cameraFacing: 'front',
      currentAudioRoute: 'SPEAKER',
      availableAudioRoutes: ['SPEAKER', 'EARPIECE'],
      remoteMicEnabled: true,
      remoteCameraEnabled: true,
      deviceModel: 'Test Phone',
    })),
    checkPermissions: jest.fn(async () => ({
      camera: 'GRANTED',
      microphone: 'GRANTED',
      notifications: 'GRANTED',
      bluetooth: 'GRANTED',
      allCoreGranted: true,
    })),
    onServerStateChanged: jest.fn(() => ({ remove: jest.fn() })),
    onHostDiscovered: jest.fn(() => ({ remove: jest.fn() })),
    onHostLost: jest.fn(() => ({ remove: jest.fn() })),
    onConnectionStateChanged: jest.fn(() => ({ remove: jest.fn() })),
    onIncomingCall: jest.fn(() => ({ remove: jest.fn() })),
    onCallStateChanged: jest.fn(() => ({ remove: jest.fn() })),
    onRemoteMediaStateChanged: jest.fn(() => ({ remove: jest.fn() })),
    onAudioRouteChanged: jest.fn(() => ({ remove: jest.fn() })),
    onNetworkStatusChanged: jest.fn(() => ({ remove: jest.fn() })),
    onCallError: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

jest.mock('../src/specs/RtcVideoViewNativeComponent', () => 'RtcVideoView');

jest.mock('react-native-safe-area-context', () => {
  const inset = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
    useSafeAreaInsets: () => inset,
  };
});

test('renders AstroCall home screen correctly', async () => {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  expect(tree?.toJSON()).toBeTruthy();
});
