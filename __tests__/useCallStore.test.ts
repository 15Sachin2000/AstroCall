import { AstroCallNative } from '../src/native/AstroCallNative';
import type { CallSnapshot, ConnectionState } from '../src/native/types';
import { deriveScreenFromState, useCallStore } from '../src/store/useCallStore';

type CallbackMap = {
  connection?: (c: ConnectionState) => void;
  call?: (c: CallSnapshot) => void;
};

const nativeCallbacks: CallbackMap = {};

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
    getSystemSnapshot: jest.fn(async () => ({
      recentHostsJson: '[]',
    })),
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
    onConnectionStateChanged: jest.fn((cb: (c: ConnectionState) => void) => {
      nativeCallbacks.connection = cb;
      return { remove: jest.fn() };
    }),
    onIncomingCall: jest.fn(() => ({ remove: jest.fn() })),
    onCallStateChanged: jest.fn((cb: (c: CallSnapshot) => void) => {
      nativeCallbacks.call = cb;
      return { remove: jest.fn() };
    }),
    onRemoteMediaStateChanged: jest.fn(() => ({ remove: jest.fn() })),
    onAudioRouteChanged: jest.fn(() => ({ remove: jest.fn() })),
    onNetworkStatusChanged: jest.fn(() => ({ remove: jest.fn() })),
    onCallError: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

const baseCall: CallSnapshot = {
  state: 'IDLE',
  callId: '',
  peerName: '',
  isMicEnabled: true,
  isCameraEnabled: true,
  cameraFacing: 'front',
  endReason: '',
};

describe('useCallStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    nativeCallbacks.connection = undefined;
    nativeCallbacks.call = undefined;
    useCallStore.setState({
      screen: 'HOME',
      selectedRole: 'NONE',
      discoveredHosts: [],
      isDiscovering: false,
      recentHosts: [],
      pendingTargetHost: null,
      incomingCall: null,
      callStartedAtMs: null,
      lastCallDurationSec: 0,
      lastError: null,
      connection: {
        role: 'NONE',
        status: 'DISCONNECTED',
        peerName: '',
        peerIp: '',
        roomId: '',
      },
      call: baseCall,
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

  test('D11: recentHosts saves and deduplicates only after ROOM_JOINED, never on FAILED', async () => {
    const detach = useCallStore.getState().attachNativeListeners();
    await useCallStore.getState().enterClientMode();

    await useCallStore.getState().connectToHost('192.168.1.99', 8888, 'ak-0000', 'Bad Host');
    expect(useCallStore.getState().recentHosts).toHaveLength(0);

    nativeCallbacks.connection?.({
      role: 'CLIENT',
      status: 'FAILED',
      peerName: '',
      peerIp: '192.168.1.99',
      roomId: 'AK-0000',
      reason: 'Wrong Room Code',
    });
    expect(useCallStore.getState().recentHosts).toHaveLength(0);
    expect(AstroCallNative.startDiscovery).toHaveBeenCalledTimes(2);
    expect(useCallStore.getState().isDiscovering).toBe(true);

    await useCallStore.getState().connectToHost('192.168.1.10', 8888, 'ak-1111', 'Phone 1');
    nativeCallbacks.connection?.({
      role: 'CLIENT',
      status: 'ROOM_JOINED',
      peerName: 'Phone 1 Real',
      peerIp: '192.168.1.10',
      roomId: 'AK-1111',
    });
    expect(useCallStore.getState().screen).toBe('PRE_CALL');
    expect(useCallStore.getState().recentHosts).toHaveLength(1);
    expect(useCallStore.getState().recentHosts[0].hostName).toBe('Phone 1 Real');

    await useCallStore.getState().connectToHost('192.168.1.11', 8888, 'ak-2222', 'Phone 2');
    nativeCallbacks.connection?.({
      role: 'CLIENT',
      status: 'ROOM_JOINED',
      peerName: 'Phone 2',
      peerIp: '192.168.1.11',
      roomId: 'AK-2222',
    });
    await useCallStore.getState().connectToHost('192.168.1.10', 8888, 'ak-1111', 'Phone 1');
    nativeCallbacks.connection?.({
      role: 'CLIENT',
      status: 'ROOM_JOINED',
      peerName: 'Phone 1 Updated',
      peerIp: '192.168.1.10',
      roomId: 'AK-1111',
    });

    const recent = useCallStore.getState().recentHosts;
    expect(recent).toHaveLength(2);
    expect(recent[0].ip).toBe('192.168.1.10');
    expect(recent[0].roomId).toBe('AK-1111');
    detach();
  });

  test('D3: leaving PRE_CALL on FAILED or DISCONNECTED returns to CLIENT_CONNECT and resumes discovery', async () => {
    const detach = useCallStore.getState().attachNativeListeners();
    useCallStore.setState({
      selectedRole: 'CLIENT',
      screen: 'PRE_CALL',
      isDiscovering: false,
    });

    nativeCallbacks.connection?.({
      role: 'CLIENT',
      status: 'FAILED',
      peerName: '',
      peerIp: '192.168.1.10',
      roomId: 'AK-1111',
      reason: 'Host stopped local server',
    });

    expect(useCallStore.getState().screen).toBe('CLIENT_CONNECT');
    expect(useCallStore.getState().isDiscovering).toBe(true);
    expect(AstroCallNative.startDiscovery).toHaveBeenCalledTimes(1);
    detach();
  });

  test('call lifecycle transitions drive VIDEO_CALL -> CALL_SUMMARY cleanly', () => {
    const detach = useCallStore.getState().attachNativeListeners();
    useCallStore.setState({
      selectedRole: 'CLIENT',
      screen: 'PRE_CALL',
    });

    nativeCallbacks.call?.({ ...baseCall, state: 'OUTGOING_RINGING', callId: 'c1' });
    expect(useCallStore.getState().screen).toBe('VIDEO_CALL');

    nativeCallbacks.call?.({ ...baseCall, state: 'IN_CALL', callId: 'c1' });
    expect(useCallStore.getState().screen).toBe('VIDEO_CALL');
    expect(useCallStore.getState().callStartedAtMs).not.toBeNull();

    nativeCallbacks.call?.({
      ...baseCall,
      state: 'ENDED',
      callId: 'c1',
      endReason: 'Call ended',
    });
    expect(useCallStore.getState().screen).toBe('CALL_SUMMARY');
    detach();
  });

  test('deriveScreenFromState maps snapshots deterministically', () => {
    expect(deriveScreenFromState('NONE', 'DISCONNECTED', 'IDLE', 'HOME')).toBe('HOME');
    expect(deriveScreenFromState('HOST', 'DISCONNECTED', 'IDLE', 'HOME')).toBe('HOST_LOBBY');
    expect(deriveScreenFromState('CLIENT', 'ROOM_JOINED', 'IDLE', 'CLIENT_CONNECT')).toBe('PRE_CALL');
    expect(deriveScreenFromState('CLIENT', 'RECONNECTING', 'IDLE', 'PRE_CALL')).toBe('PRE_CALL');
    expect(deriveScreenFromState('CLIENT', 'FAILED', 'IDLE', 'PRE_CALL')).toBe('CLIENT_CONNECT');
    expect(deriveScreenFromState('HOST', 'ROOM_JOINED', 'IN_CALL', 'HOST_LOBBY')).toBe('VIDEO_CALL');
    expect(deriveScreenFromState('CLIENT', 'ROOM_JOINED', 'ENDED', 'VIDEO_CALL')).toBe('CALL_SUMMARY');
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

  test('hydrateFromNative restores persisted recentHostsJson', async () => {
    (AstroCallNative.getSystemSnapshot as jest.Mock).mockResolvedValueOnce({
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
      deviceModel: 'Pixel 8',
      recentHostsJson: JSON.stringify([
        {
          hostName: 'Living Room Pixel',
          ip: '192.168.1.42',
          port: 8888,
          roomId: 'AK-7K9M',
          lastConnectedAt: 1700000000000,
        },
      ]),
    });

    await useCallStore.getState().hydrateFromNative();
    const state = useCallStore.getState();
    expect(state.recentHosts).toHaveLength(1);
    expect(state.recentHosts[0].hostName).toBe('Living Room Pixel');
    expect(state.recentHosts[0].roomId).toBe('AK-7K9M');
  });

  test('Host closing room while Client is on CALL_SUMMARY exits to CLIENT_CONNECT', () => {
    const detach = useCallStore.getState().attachNativeListeners();
    useCallStore.setState({
      selectedRole: 'CLIENT',
      screen: 'CALL_SUMMARY',
      connection: {
        role: 'CLIENT',
        status: 'ROOM_JOINED',
        peerName: 'Pixel 7',
        peerIp: '192.168.1.6',
        roomId: 'AK-7K9M',
      },
      call: { ...baseCall, state: 'ENDED', callId: 'c1', endReason: 'Call ended' },
    });

    nativeCallbacks.connection?.({
      role: 'CLIENT',
      status: 'DISCONNECTED',
      peerName: '',
      peerIp: '',
      roomId: '',
      reason: 'The host closed the room.',
    });

    expect(useCallStore.getState().screen).toBe('CLIENT_CONNECT');
    expect(useCallStore.getState().connection.status).toBe('DISCONNECTED');
    expect(useCallStore.getState().isDiscovering).toBe(true);
    detach();
  });
});
