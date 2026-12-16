import NativeAstroCall from '../specs/NativeAstroCall';
import type {
  IncomingCallEvent,
  ServerInfo,
  SystemSnapshot,
} from '../specs/NativeAstroCall';
import type {
  AudioRoute,
  AudioRouteState,
  CallError,
  CallSnapshot,
  ConnectionState,
  DiscoveredHost,
  NetworkStatus,
  PermissionState,
  RemoteMediaState,
  ServerState,
} from './types';

export const AstroCallNative = {
  startLocalServer: (hostName: string, preferredPort = 8888): Promise<ServerInfo> =>
    NativeAstroCall.startLocalServer(hostName, preferredPort),

  stopLocalServer: (): Promise<void> => NativeAstroCall.stopLocalServer(),

  startDiscovery: (): Promise<void> => NativeAstroCall.startDiscovery(),

  stopDiscovery: (): Promise<void> => NativeAstroCall.stopDiscovery(),

  connectToHost: (
    ip: string,
    port: number,
    roomId: string,
    clientName: string,
  ): Promise<void> => NativeAstroCall.connectToHost(ip, port, roomId, clientName),

  disconnectFromHost: (): Promise<void> => NativeAstroCall.disconnectFromHost(),

  startVideoCall: (): Promise<string> => NativeAstroCall.startVideoCall(),

  acceptCall: (): Promise<void> => NativeAstroCall.acceptCall(),

  rejectCall: (reason = 'USER_DECLINED'): Promise<void> =>
    NativeAstroCall.rejectCall(reason),

  cancelCall: (): Promise<void> => NativeAstroCall.cancelCall(),

  endCall: (): Promise<void> => NativeAstroCall.endCall(),

  switchCamera: (): Promise<string> => NativeAstroCall.switchCamera(),

  toggleMicrophone: (): Promise<boolean> => NativeAstroCall.toggleMicrophone(),

  toggleCamera: (): Promise<boolean> => NativeAstroCall.toggleCamera(),

  setAudioRoute: (route: AudioRoute): Promise<string> =>
    NativeAstroCall.setAudioRoute(route),

  startLocalPreview: (): Promise<void> => NativeAstroCall.startLocalPreview(),

  stopLocalPreview: (): Promise<void> => NativeAstroCall.stopLocalPreview(),

  getNetworkStatus: (): Promise<NetworkStatus> =>
    NativeAstroCall.getNetworkStatus() as Promise<NetworkStatus>,

  getSystemSnapshot: (): Promise<SystemSnapshot> => NativeAstroCall.getSystemSnapshot(),

  checkPermissions: (): Promise<PermissionState> =>
    NativeAstroCall.checkPermissions() as Promise<PermissionState>,

  openAppSettings: (): Promise<void> => NativeAstroCall.openAppSettings(),

  openWifiSettings: (): Promise<void> => NativeAstroCall.openWifiSettings(),

  // Typed TurboModule EventEmitter subscriptions
  onServerStateChanged: (cb: (event: ServerState) => void) =>
    NativeAstroCall.onServerStateChanged(cb as never),

  onHostDiscovered: (cb: (event: DiscoveredHost) => void) =>
    NativeAstroCall.onHostDiscovered(cb as never),

  onHostLost: (cb: (event: { serviceName: string }) => void) =>
    NativeAstroCall.onHostLost(cb as never),

  onConnectionStateChanged: (cb: (event: ConnectionState) => void) =>
    NativeAstroCall.onConnectionStateChanged(cb as never),

  onIncomingCall: (cb: (event: IncomingCallEvent) => void) =>
    NativeAstroCall.onIncomingCall(cb as never),

  onCallStateChanged: (cb: (event: CallSnapshot) => void) =>
    NativeAstroCall.onCallStateChanged(cb as never),

  onRemoteMediaStateChanged: (cb: (event: RemoteMediaState) => void) =>
    NativeAstroCall.onRemoteMediaStateChanged(cb as never),

  onAudioRouteChanged: (cb: (event: AudioRouteState) => void) =>
    NativeAstroCall.onAudioRouteChanged(cb as never),

  onNetworkStatusChanged: (cb: (event: NetworkStatus) => void) =>
    NativeAstroCall.onNetworkStatusChanged(cb as never),

  onCallError: (cb: (event: CallError) => void) =>
    NativeAstroCall.onCallError(cb as never),
};
