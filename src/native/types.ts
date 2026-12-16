export type Role = 'NONE' | 'HOST' | 'CLIENT';

export type ServerStatus = 'STOPPED' | 'STARTING' | 'LISTENING' | 'ERROR';

export type ConnectionStatus =
  | 'DISCONNECTED'
  | 'CONNECTING'
  | 'ROOM_JOINED'
  | 'RECONNECTING'
  | 'FAILED';

export type CallState =
  | 'IDLE'
  | 'OUTGOING_RINGING'
  | 'INCOMING_RINGING'
  | 'CONNECTING_MEDIA'
  | 'IN_CALL'
  | 'RECONNECTING'
  | 'ENDED';

export type AudioRoute = 'SPEAKER' | 'EARPIECE' | 'BLUETOOTH' | 'WIRED';

export type NetworkTransport = 'WIFI' | 'HOTSPOT' | 'ETHERNET' | 'CELLULAR' | 'NONE';

export interface ServerState {
  status: ServerStatus;
  ip: string;
  port: number;
  roomId: string;
  hostName: string;
  nsdRegistered: boolean;
  error?: string;
}

export interface DiscoveredHost {
  serviceName: string;
  hostName: string;
  ip: string;
  port: number;
  roomId: string;
}

export interface ConnectionState {
  role: Role;
  status: ConnectionStatus;
  peerName: string;
  peerIp: string;
  roomId: string;
  reason?: string;
}

export interface IncomingCallInfo {
  callId: string;
  callerName: string;
  callerIp: string;
  roomId: string;
}

export interface CallSnapshot {
  state: CallState;
  callId: string;
  peerName: string;
  isMicEnabled: boolean;
  isCameraEnabled: boolean;
  cameraFacing: 'front' | 'back';
  endReason?: string;
  reconnectDeadlineMs?: number;
}

export interface RemoteMediaState {
  micEnabled: boolean;
  cameraEnabled: boolean;
}

export interface AudioRouteState {
  currentRoute: AudioRoute;
  availableRoutes: AudioRoute[];
  interruptedBySystem: boolean;
}

export interface NetworkStatus {
  transport: NetworkTransport;
  localIp: string;
  subnetPrefix: string;
  isLocalReady: boolean;
  hasActiveVpn: boolean;
  allLocalIps: string[];
}

export interface PermissionState {
  camera: 'GRANTED' | 'DENIED';
  microphone: 'GRANTED' | 'DENIED';
  notifications: 'GRANTED' | 'DENIED';
  bluetooth: 'GRANTED' | 'DENIED';
  allCoreGranted: boolean;
}

export interface CallError {
  code: string;
  message: string;
  recoverable: boolean;
}

export interface RecentHost {
  hostName: string;
  ip: string;
  port: number;
  roomId: string;
}
