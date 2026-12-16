import { useCallStore } from '../src/store/useCallStore';

jest.mock('../src/native/AstroCallNative', () => ({
  AstroCallNative: {
    startLocalServer: jest.fn(async (hostName: string, port: number) => ({
      ip: '192.168.1.42',
      port,
      roomId: 'AK-7K9M',
      hostName,
      nsdRegistered: true,
    })),
    stopLocalServer: jest.fn(async () => undefined),
    startDiscovery: jest.fn(async () => undefined),
    stopDiscovery: jest.fn(async () => undefined),
    connectToHost: jest.fn(async () => undefined),
    disconnectFromHost: jest.fn(async () => undefined),
    startVideoCall: jest.fn(async () => 'call-1'),
    acceptCall: jest.fn(async () => undefined),
    rejectCall: jest.fn(async () => undefined),
    cancelCall: jest.fn(async () => undefined),
    endCall: jest.fn(async () => undefined),
    switchCamera: jest.fn(async () => 'back'),
    toggleMicrophone: jest.fn(async () => false),
    toggleCamera: jest.fn(async () => false),
    setAudioRoute: jest.fn(async (r: string) => r),
    startLocalPreview: jest.fn(async () => undefined),
    stopLocalPreview: jest.fn(async () => undefined),
    getNetworkStatus: jest.fn(async () => ({
      transport: 'WIFI',
      localIp: '192.168.1.42',
      subnetPrefix: '192.168.1.',
      isLocalReady: true,
      hasActiveVpn: false,
      allLocalIps: ['192.168.1.42'],
    })),
    getSystemSnapshot: jest.fn(async () => ({})),
    checkPermissions: jest.fn(async () => ({
      camera: 'GRANTED',
      microphone: 'GRANTED',
      notifications: 'GRANTED',
      bluetooth: 'GRANTED',
      allCoreGranted: true,
    })),
    openAppSettings: jest.fn(async () => undefined),
    openWifiSettings: jest.fn(async () => undefined),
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

describe('useCallStore', () => {
  beforeEach(() => {
    useCallStore.setState({
      screen: 'HOME',
      selectedRole: 'NONE',
      discoveredHosts: [],
      recentHosts: [],
    });
  });

  test('enterHostMode transitions to HOST_LOBBY and starts local server', async () => {
    await useCallStore.getState().enterHostMode();
    const state = useCallStore.getState();
    expect(state.selectedRole).toBe('HOST');
    expect(state.screen).toBe('HOST_LOBBY');
    expect(state.server.status).toBe('LISTENING');
    expect(state.server.roomId).toBe('AK-7K9M');
  });

  test('connectToHost deduplicates recent hosts up to 3 items', async () => {
    const store = useCallStore.getState();
    await store.connectToHost('192.168.1.10', 8888, 'ak-1111', 'Phone 1');
    await store.connectToHost('192.168.1.11', 8888, 'ak-2222', 'Phone 2');
    await store.connectToHost('192.168.1.10', 8888, 'ak-1111', 'Phone 1');

    const recent = useCallStore.getState().recentHosts;
    expect(recent).toHaveLength(2);
    expect(recent[0].ip).toBe('192.168.1.10');
    expect(recent[0].roomId).toBe('AK-1111');
  });

  test('media toggles update call state accurately', async () => {
    await useCallStore.getState().toggleMicrophone();
    await useCallStore.getState().toggleCamera();
    await useCallStore.getState().switchCamera();

    const call = useCallStore.getState().call;
    expect(call.isMicEnabled).toBe(false);
    expect(call.isCameraEnabled).toBe(false);
    expect(call.cameraFacing).toBe('back');
  });
});
