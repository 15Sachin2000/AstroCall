import { AstroCallNative } from '../src/native/AstroCallNative';
import { useCallStore } from '../src/store/useCallStore';
import {
  LATEST_APK_DOWNLOAD_URL,
  PUBLIC_INVITE_BASE_URL,
  buildJoinDeepLink,
  buildShareInviteMessage,
  buildShareInviteUrl,
  parseJoinDeepLink,
} from '../src/utils/deepLink';

jest.mock('../src/native/AstroCallNative', () => ({
  AstroCallNative: {
    startLocalServer: jest.fn(async () => ({
      ip: '192.168.1.42',
      port: 8888,
      roomId: 'AK-7K9M',
      hostName: 'Pixel 7',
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
      localIp: '192.168.1.10',
      subnetPrefix: '192.168.1.',
      isLocalReady: true,
      hasActiveVpn: false,
      allLocalIps: ['192.168.1.10'],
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
    onConnectionStateChanged: jest.fn(() => ({ remove: jest.fn() })),
    onIncomingCall: jest.fn(() => ({ remove: jest.fn() })),
    onCallStateChanged: jest.fn(() => ({ remove: jest.fn() })),
    onRemoteMediaStateChanged: jest.fn(() => ({ remove: jest.fn() })),
    onAudioRouteChanged: jest.fn(() => ({ remove: jest.fn() })),
    onNetworkStatusChanged: jest.fn(() => ({ remove: jest.fn() })),
    onCallError: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

describe('deepLink utils & store flow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (AstroCallNative.checkPermissions as jest.Mock).mockResolvedValue({
      camera: 'GRANTED',
      microphone: 'GRANTED',
      notifications: 'GRANTED',
      bluetooth: 'GRANTED',
      allCoreGranted: true,
    });
    useCallStore.setState({
      screen: 'HOME',
      selectedRole: 'NONE',
      deviceName: 'Android Device',
      server: {
        status: 'STOPPED',
        ip: '',
        port: 8888,
        roomId: '',
        hostName: '',
        nsdRegistered: false,
      },
      connection: {
        role: 'NONE',
        status: 'DISCONNECTED',
        peerName: '',
        peerIp: '',
        roomId: '',
        reason: '',
      },
      call: {
        state: 'IDLE',
        callId: '',
        peerName: '',
        isMicEnabled: true,
        isCameraEnabled: true,
        cameraFacing: 'front',
        endReason: '',
      },
      incomingCall: null,
      invitePrefill: null,
      pendingInviteAfterPerm: null,
      permissionSheetVisible: false,
      permissionSheetReason: '',
      lastError: null,
      isBusy: false,
    });
  });

  test('buildJoinDeepLink & buildShareInviteMessage produce clickable HTTPS link and manual fallback', () => {
    const invite = {
      ip: '192.168.1.42',
      port: 8888,
      roomId: 'ak-7k9m',
      hostName: 'Pixel 7',
    };
    const deepLink = buildJoinDeepLink(invite);
    expect(deepLink).toBe(
      'astrocall://join?ip=192.168.1.42&port=8888&room=AK-7K9M&host=Pixel%207',
    );

    const shareUrl = buildShareInviteUrl(invite);
    expect(shareUrl).toBe(
      `${PUBLIC_INVITE_BASE_URL}?ip=192.168.1.42&port=8888&room=AK-7K9M&host=Pixel%207`,
    );
    expect(shareUrl.startsWith('https://')).toBe(true);

    const message = buildShareInviteMessage({
      ...invite,
      roomId: 'AK-7K9M',
    });
    expect(message).toContain(shareUrl);
    expect(message).not.toContain('astrocall://');
    expect(message).toContain('Wi-Fi Address: 192.168.1.42');
    expect(message).toContain('Port: 8888');
    expect(message).toContain('Room Code: AK-7K9M');
    expect(LATEST_APK_DOWNLOAD_URL).toContain('/releases/latest');
  });

  test('parseJoinDeepLink handles valid, partial, and non-invite URLs', () => {
    expect(
      parseJoinDeepLink(
        'astrocall://join?ip=192.168.1.42&port=8888&room=ak-7k9m&host=Pixel%207',
      ),
    ).toEqual({
      valid: true,
      invite: {
        ip: '192.168.1.42',
        port: 8888,
        roomId: 'AK-7K9M',
        hostName: 'Pixel 7',
      },
    });

    expect(
      parseJoinDeepLink(
        `${PUBLIC_INVITE_BASE_URL}?ip=192.168.1.42&port=8888&room=AK-7K9M&host=Pixel%207`,
      ),
    ).toEqual({
      valid: true,
      invite: {
        ip: '192.168.1.42',
        port: 8888,
        roomId: 'AK-7K9M',
        hostName: 'Pixel 7',
      },
    });

    expect(
      parseJoinDeepLink(
        'https://example.com/astrocall/join?ip=192.168.43.1&port=9001&room=AB12',
      ),
    ).toEqual({
      valid: true,
      invite: {
        ip: '192.168.43.1',
        port: 9001,
        roomId: 'AB12',
        hostName: '192.168.43.1',
      },
    });

    expect(parseJoinDeepLink('astrocall://join?ip=bad-ip&room=AB12')).toEqual({
      valid: false,
      partial: {
        ip: '',
        port: 8888,
        roomId: 'AB12',
        hostName: '',
      },
      error:
        'Invite link must use a local Wi-Fi or Hotspot IP address (e.g., 192.168.x.x).',
    });

    expect(parseJoinDeepLink('astrocall://join?ip=127.0.0.1&room=AB12')).toMatchObject({
      valid: false,
      partial: { ip: '', roomId: 'AB12' },
    });

    expect(parseJoinDeepLink('astrocall://join?ip=8.8.8.8&room=AB12')).toMatchObject({
      valid: false,
      partial: { ip: '', roomId: 'AB12' },
    });

    expect(parseJoinDeepLink('astrocall://join?ip=255.255.255.255&room=AB12')).toMatchObject({
      valid: false,
      partial: { ip: '', roomId: 'AB12' },
    });

    expect(
      parseJoinDeepLink('astrocall://join?ip=192.168.1.42&port=80&room=AB12'),
    ).toEqual({
      valid: false,
      partial: {
        ip: '192.168.1.42',
        port: 8888,
        roomId: 'AB12',
        hostName: '',
      },
      error:
        'Invite link has an invalid port (must be between 1024 and 65535).',
    });

    expect(parseJoinDeepLink('https://example.com/other')).toBeNull();
  });

  test('handleIncomingDeepLink auto-connects when permissions are granted', async () => {
    await useCallStore
      .getState()
      .handleIncomingDeepLink(
        'astrocall://join?ip=192.168.1.42&port=8888&room=AK-7K9M&host=Pixel%207',
      );

    expect(useCallStore.getState().selectedRole).toBe('CLIENT');
    expect(useCallStore.getState().screen).toBe('CLIENT_CONNECT');
    expect(useCallStore.getState().invitePrefill).toEqual({
      ip: '192.168.1.42',
      port: 8888,
      roomId: 'AK-7K9M',
      hostName: 'Pixel 7',
    });
    expect(AstroCallNative.connectToHost).toHaveBeenCalledWith(
      '192.168.1.42',
      8888,
      'AK-7K9M',
      'Android Device',
    );
  });

  test('handleIncomingDeepLink defers join until permissions are granted', async () => {
    (AstroCallNative.checkPermissions as jest.Mock).mockResolvedValueOnce({
      camera: 'DENIED',
      microphone: 'DENIED',
      notifications: 'GRANTED',
      bluetooth: 'GRANTED',
      allCoreGranted: false,
    });

    await useCallStore
      .getState()
      .handleIncomingDeepLink(
        'astrocall://join?ip=192.168.1.42&port=8888&room=AK-7K9M&host=Pixel%207',
      );

    expect(AstroCallNative.connectToHost).not.toHaveBeenCalled();
    expect(useCallStore.getState().permissionSheetVisible).toBe(true);
    expect(useCallStore.getState().pendingInviteAfterPerm).toEqual({
      ip: '192.168.1.42',
      port: 8888,
      roomId: 'AK-7K9M',
      hostName: 'Pixel 7',
    });

    (AstroCallNative.checkPermissions as jest.Mock).mockResolvedValueOnce({
      camera: 'GRANTED',
      microphone: 'GRANTED',
      notifications: 'GRANTED',
      bluetooth: 'GRANTED',
      allCoreGranted: true,
    });

    await useCallStore.getState().resumePendingInviteIfReady();

    expect(useCallStore.getState().permissionSheetVisible).toBe(false);
    expect(useCallStore.getState().pendingInviteAfterPerm).toBeNull();
    expect(AstroCallNative.connectToHost).toHaveBeenCalledWith(
      '192.168.1.42',
      8888,
      'AK-7K9M',
      'Android Device',
    );
  });

  test('handleIncomingDeepLink does not interrupt active call and leaves Host cleanly', async () => {
    useCallStore.setState({
      screen: 'VIDEO_CALL',
      call: {
        state: 'IN_CALL',
        callId: 'c1',
        peerName: 'Pixel 7',
        isMicEnabled: true,
        isCameraEnabled: true,
        cameraFacing: 'front',
        endReason: '',
      },
    });

    await useCallStore
      .getState()
      .handleIncomingDeepLink(
        'astrocall://join?ip=192.168.1.42&port=8888&room=AK-7K9M',
      );

    expect(AstroCallNative.connectToHost).not.toHaveBeenCalled();
    expect(useCallStore.getState().lastError?.code).toBe('E_DEEP_LINK_BUSY');

    // Now simulate HOST waiting in lobby opening an invite link
    useCallStore.setState({
      screen: 'HOST_LOBBY',
      selectedRole: 'HOST',
      server: {
        status: 'LISTENING',
        ip: '192.168.1.10',
        port: 8888,
        roomId: 'AK-1111',
        hostName: 'Host Phone',
        nsdRegistered: true,
      },
      call: {
        state: 'IDLE',
        callId: '',
        peerName: '',
        isMicEnabled: true,
        isCameraEnabled: true,
        cameraFacing: 'front',
        endReason: '',
      },
      lastError: null,
    });

    await useCallStore
      .getState()
      .handleIncomingDeepLink(
        'astrocall://join?ip=192.168.1.42&port=8888&room=AK-7K9M',
      );

    expect(AstroCallNative.stopLocalServer).toHaveBeenCalled();
    expect(AstroCallNative.connectToHost).toHaveBeenCalledWith(
      '192.168.1.42',
      8888,
      'AK-7K9M',
      'Android Device',
    );
  });

  test('malformed invite preserves active Host or joined Client session without tearing down', async () => {
    // Active Host lobby
    useCallStore.setState({
      screen: 'HOST_LOBBY',
      selectedRole: 'HOST',
      server: {
        status: 'LISTENING',
        ip: '192.168.1.10',
        port: 8888,
        roomId: 'AK-1111',
        hostName: 'Host Phone',
        nsdRegistered: true,
      },
      lastError: null,
    });

    await useCallStore
      .getState()
      .handleIncomingDeepLink('astrocall://join?ip=8.8.8.8&room=BAD');

    expect(AstroCallNative.stopLocalServer).not.toHaveBeenCalled();
    expect(useCallStore.getState().screen).toBe('HOST_LOBBY');
    expect(useCallStore.getState().server.status).toBe('LISTENING');
    expect(useCallStore.getState().lastError?.code).toBe('E_DEEP_LINK_INVALID');

    // Active joined Client on PRE_CALL
    useCallStore.setState({
      screen: 'PRE_CALL',
      selectedRole: 'CLIENT',
      server: {
        status: 'STOPPED',
        ip: '',
        port: 8888,
        roomId: '',
        hostName: '',
        nsdRegistered: false,
      },
      connection: {
        role: 'CLIENT',
        status: 'ROOM_JOINED',
        peerName: 'Pixel 7',
        peerIp: '192.168.1.42',
        roomId: 'AK-7K9M',
        reason: '',
      },
      lastError: null,
    });

    await useCallStore
      .getState()
      .handleIncomingDeepLink('astrocall://join?ip=192.168.1.42');

    expect(AstroCallNative.disconnectFromHost).not.toHaveBeenCalled();
    expect(useCallStore.getState().screen).toBe('PRE_CALL');
    expect(useCallStore.getState().connection.status).toBe('ROOM_JOINED');
    expect(useCallStore.getState().lastError?.code).toBe('E_DEEP_LINK_INVALID');
  });
});
