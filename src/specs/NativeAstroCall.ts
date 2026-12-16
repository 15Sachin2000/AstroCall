import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type ServerStateEvent = Readonly<{
  status: string;
  ip: string;
  port: number;
  roomId: string;
  hostName: string;
  nsdRegistered: boolean;
  error?: string;
}>;

export type DiscoveredHostEvent = Readonly<{
  serviceName: string;
  hostName: string;
  ip: string;
  port: number;
  roomId: string;
}>;

export type HostLostEvent = Readonly<{
  serviceName: string;
}>;

export type ConnectionStateEvent = Readonly<{
  role: string;
  status: string;
  peerName: string;
  peerIp: string;
  roomId: string;
  reason?: string;
}>;

export type IncomingCallEvent = Readonly<{
  callId: string;
  callerName: string;
  callerIp: string;
  roomId: string;
}>;

export type CallStateEvent = Readonly<{
  state: string;
  callId: string;
  peerName: string;
  isMicEnabled: boolean;
  isCameraEnabled: boolean;
  cameraFacing: string;
  endReason?: string;
  reconnectDeadlineMs?: number;
}>;

export type RemoteMediaStateEvent = Readonly<{
  micEnabled: boolean;
  cameraEnabled: boolean;
}>;

export type AudioRouteEvent = Readonly<{
  currentRoute: string;
  availableRoutes: ReadonlyArray<string>;
  interruptedBySystem: boolean;
}>;

export type NetworkStatusEvent = Readonly<{
  transport: string;
  localIp: string;
  subnetPrefix: string;
  isLocalReady: boolean;
  hasActiveVpn: boolean;
  allLocalIps: ReadonlyArray<string>;
}>;

export type CallErrorEvent = Readonly<{
  code: string;
  message: string;
  recoverable: boolean;
}>;

export type PermissionStatus = Readonly<{
  camera: string;
  microphone: string;
  notifications: string;
  bluetooth: string;
  allCoreGranted: boolean;
}>;

export type ServerInfo = Readonly<{
  ip: string;
  port: number;
  roomId: string;
  hostName: string;
  nsdRegistered: boolean;
}>;

export type SystemSnapshot = Readonly<{
  role: string;
  serverStatus: string;
  serverIp: string;
  serverPort: number;
  roomId: string;
  hostName: string;
  nsdRegistered: boolean;
  connectionStatus: string;
  peerName: string;
  peerIp: string;
  callState: string;
  callId: string;
  isMicEnabled: boolean;
  isCameraEnabled: boolean;
  cameraFacing: string;
  currentAudioRoute: string;
  availableAudioRoutes: ReadonlyArray<string>;
  remoteMicEnabled: boolean;
  remoteCameraEnabled: boolean;
  deviceModel: string;
  recentHostsJson: string;
}>;

export interface Spec extends TurboModule {
  // Host local signaling server
  startLocalServer(hostName: string, preferredPort: number): Promise<ServerInfo>;
  stopLocalServer(): Promise<void>;

  // Client local NSD discovery
  startDiscovery(): Promise<void>;
  stopDiscovery(): Promise<void>;

  // Client connection to Host
  connectToHost(
    ip: string,
    port: number,
    roomId: string,
    clientName: string,
  ): Promise<void>;
  disconnectFromHost(): Promise<void>;

  // Video calling lifecycle
  startVideoCall(): Promise<string>;
  acceptCall(): Promise<void>;
  rejectCall(reason: string): Promise<void>;
  cancelCall(): Promise<void>;
  endCall(): Promise<void>;

  // Media, camera & audio controls
  switchCamera(): Promise<string>;
  toggleMicrophone(): Promise<boolean>;
  toggleCamera(): Promise<boolean>;
  setAudioRoute(route: string): Promise<string>;
  startLocalPreview(): Promise<void>;
  stopLocalPreview(): Promise<void>;

  // Diagnostics, state sync & permissions
  getNetworkStatus(): Promise<NetworkStatusEvent>;
  getSystemSnapshot(): Promise<SystemSnapshot>;
  checkPermissions(): Promise<PermissionStatus>;
  openAppSettings(): Promise<void>;
  openWifiSettings(): Promise<void>;

  // Typed New Architecture TurboModule EventEmitters
  readonly onServerStateChanged: CodegenTypes.EventEmitter<ServerStateEvent>;
  readonly onHostDiscovered: CodegenTypes.EventEmitter<DiscoveredHostEvent>;
  readonly onHostLost: CodegenTypes.EventEmitter<HostLostEvent>;
  readonly onConnectionStateChanged: CodegenTypes.EventEmitter<ConnectionStateEvent>;
  readonly onIncomingCall: CodegenTypes.EventEmitter<IncomingCallEvent>;
  readonly onCallStateChanged: CodegenTypes.EventEmitter<CallStateEvent>;
  readonly onRemoteMediaStateChanged: CodegenTypes.EventEmitter<RemoteMediaStateEvent>;
  readonly onAudioRouteChanged: CodegenTypes.EventEmitter<AudioRouteEvent>;
  readonly onNetworkStatusChanged: CodegenTypes.EventEmitter<NetworkStatusEvent>;
  readonly onCallError: CodegenTypes.EventEmitter<CallErrorEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('AstroCallModule');
