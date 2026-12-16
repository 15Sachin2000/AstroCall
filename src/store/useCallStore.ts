import { create } from 'zustand';
import { AstroCallNative } from '../native/AstroCallNative';
import type {
  AudioRoute,
  AudioRouteState,
  CallError,
  CallSnapshot,
  ConnectionState,
  DiscoveredHost,
  IncomingCallInfo,
  NetworkStatus,
  PermissionState,
  RecentHost,
  RemoteMediaState,
  Role,
  ServerState,
} from '../native/types';

export type ActiveScreen =
  | 'HOME'
  | 'HOST_LOBBY'
  | 'CLIENT_CONNECT'
  | 'PRE_CALL'
  | 'VIDEO_CALL'
  | 'CALL_SUMMARY';

interface CallStoreState {
  screen: ActiveScreen;
  deviceName: string;
  selectedRole: Role;
  server: ServerState;
  discoveredHosts: DiscoveredHost[];
  isDiscovering: boolean;
  recentHosts: RecentHost[];
  connection: ConnectionState;
  incomingCall: IncomingCallInfo | null;
  call: CallSnapshot;
  remoteMedia: RemoteMediaState;
  audio: AudioRouteState;
  network: NetworkStatus;
  permissions: PermissionState;
  lastError: CallError | null;
  callStartedAtMs: number | null;
  lastCallDurationSec: number;
  permissionSheetVisible: boolean;
  permissionSheetReason: string;
  isBusy: boolean;

  setDeviceName: (name: string) => void;
  setScreen: (screen: ActiveScreen) => void;
  clearError: () => void;
  showPermissionSheet: (reason: string) => void;
  hidePermissionSheet: () => void;

  hydrateFromNative: () => Promise<void>;
  refreshPermissions: () => Promise<PermissionState>;
  refreshNetwork: () => Promise<NetworkStatus>;
  attachNativeListeners: () => () => void;

  enterHostMode: () => Promise<void>;
  startHosting: () => Promise<void>;
  stopHosting: () => Promise<void>;
  leaveHostMode: () => Promise<void>;

  enterClientMode: () => Promise<void>;
  rescanHosts: () => Promise<void>;
  connectToHost: (ip: string, port: number, roomId: string, hostName?: string) => Promise<void>;
  disconnectClient: () => Promise<void>;

  startVideoCall: () => Promise<void>;
  acceptIncomingCall: () => Promise<void>;
  rejectIncomingCall: () => Promise<void>;
  cancelOutgoingCall: () => Promise<void>;
  endActiveCall: () => Promise<void>;
  switchCamera: () => Promise<void>;
  toggleMicrophone: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  cycleAudioRoute: () => Promise<void>;
  setAudioRoute: (route: AudioRoute) => Promise<void>;
  dismissCallSummary: () => void;
}

const initialServer: ServerState = {
  status: 'STOPPED',
  ip: '',
  port: 8888,
  roomId: '',
  hostName: '',
  nsdRegistered: false,
};

const initialConnection: ConnectionState = {
  role: 'NONE',
  status: 'DISCONNECTED',
  peerName: '',
  peerIp: '',
  roomId: '',
};

const initialCall: CallSnapshot = {
  state: 'IDLE',
  callId: '',
  peerName: '',
  isMicEnabled: true,
  isCameraEnabled: true,
  cameraFacing: 'front',
};

const initialNetwork: NetworkStatus = {
  transport: 'NONE',
  localIp: '',
  subnetPrefix: '',
  isLocalReady: false,
  hasActiveVpn: false,
  allLocalIps: [],
};

const initialPermissions: PermissionState = {
  camera: 'DENIED',
  microphone: 'DENIED',
  notifications: 'DENIED',
  bluetooth: 'DENIED',
  allCoreGranted: false,
};

const initialAudio: AudioRouteState = {
  currentRoute: 'SPEAKER',
  availableRoutes: ['SPEAKER', 'EARPIECE'],
  interruptedBySystem: false,
};

export const useCallStore = create<CallStoreState>((set, get) => ({
  screen: 'HOME',
  deviceName: 'Android Device',
  selectedRole: 'NONE',
  server: initialServer,
  discoveredHosts: [],
  isDiscovering: false,
  recentHosts: [],
  connection: initialConnection,
  incomingCall: null,
  call: initialCall,
  remoteMedia: { micEnabled: true, cameraEnabled: true },
  audio: initialAudio,
  network: initialNetwork,
  permissions: initialPermissions,
  lastError: null,
  callStartedAtMs: null,
  lastCallDurationSec: 0,
  permissionSheetVisible: false,
  permissionSheetReason: '',
  isBusy: false,

  setDeviceName: name => set({ deviceName: name }),
  setScreen: screen => set({ screen }),
  clearError: () => set({ lastError: null }),
  showPermissionSheet: reason =>
    set({ permissionSheetVisible: true, permissionSheetReason: reason }),
  hidePermissionSheet: () =>
    set({ permissionSheetVisible: false, permissionSheetReason: '' }),

  hydrateFromNative: async () => {
    try {
      const [snapshot, net, perms] = await Promise.all([
        AstroCallNative.getSystemSnapshot(),
        AstroCallNative.getNetworkStatus(),
        AstroCallNative.checkPermissions(),
      ]);

      const currentName = get().deviceName;
      const resolvedScreen: ActiveScreen = (() => {
        if (
          snapshot.callState === 'OUTGOING_RINGING' ||
          snapshot.callState === 'CONNECTING_MEDIA' ||
          snapshot.callState === 'IN_CALL' ||
          snapshot.callState === 'RECONNECTING'
        ) {
          return 'VIDEO_CALL';
        }
        if (snapshot.role === 'HOST') return 'HOST_LOBBY';
        if (snapshot.role === 'CLIENT' && snapshot.connectionStatus === 'ROOM_JOINED') {
          return 'PRE_CALL';
        }
        if (snapshot.role === 'CLIENT') return 'CLIENT_CONNECT';
        return 'HOME';
      })();

      set({
        deviceName:
          currentName === 'Android Device' && snapshot.deviceModel
            ? snapshot.deviceModel
            : currentName,
        selectedRole: snapshot.role as Role,
        screen: resolvedScreen,
        server: {
          status: snapshot.serverStatus as ServerState['status'],
          ip: snapshot.serverIp,
          port: snapshot.serverPort,
          roomId: snapshot.roomId,
          hostName: snapshot.hostName,
          nsdRegistered: snapshot.nsdRegistered,
        },
        connection: {
          role: snapshot.role as Role,
          status: snapshot.connectionStatus as ConnectionState['status'],
          peerName: snapshot.peerName,
          peerIp: snapshot.peerIp,
          roomId: snapshot.roomId,
        },
        call: {
          state: snapshot.callState as CallSnapshot['state'],
          callId: snapshot.callId,
          peerName: snapshot.peerName,
          isMicEnabled: snapshot.isMicEnabled,
          isCameraEnabled: snapshot.isCameraEnabled,
          cameraFacing: (snapshot.cameraFacing as 'front' | 'back') || 'front',
        },
        remoteMedia: {
          micEnabled: snapshot.remoteMicEnabled,
          cameraEnabled: snapshot.remoteCameraEnabled,
        },
        audio: {
          currentRoute: snapshot.currentAudioRoute as AudioRoute,
          availableRoutes: snapshot.availableAudioRoutes as AudioRoute[],
          interruptedBySystem: false,
        },
        network: net,
        permissions: perms,
      });
    } catch (e) {
      set({
        lastError: {
          code: 'E_HYDRATE',
          message: e instanceof Error ? e.message : 'Failed initializing native state',
          recoverable: true,
        },
      });
    }
  },

  refreshPermissions: async () => {
    const perms = await AstroCallNative.checkPermissions();
    set({ permissions: perms });
    return perms;
  },

  refreshNetwork: async () => {
    const network = await AstroCallNative.getNetworkStatus();
    set({ network });
    return network;
  },

  attachNativeListeners: () => {
    const subs = [
      AstroCallNative.onServerStateChanged(server => {
        set({ server });
      }),
      AstroCallNative.onHostDiscovered(host => {
        set(state => {
          const filtered = state.discoveredHosts.filter(
            h => h.serviceName !== host.serviceName && h.ip !== host.ip,
          );
          return { discoveredHosts: [host, ...filtered] };
        });
      }),
      AstroCallNative.onHostLost(({ serviceName }) => {
        set(state => ({
          discoveredHosts: state.discoveredHosts.filter(
            h => h.serviceName !== serviceName,
          ),
        }));
      }),
      AstroCallNative.onConnectionStateChanged(connection => {
        set(state => {
          let nextScreen = state.screen;
          if (
            connection.role === 'CLIENT' &&
            connection.status === 'ROOM_JOINED' &&
            state.screen === 'CLIENT_CONNECT'
          ) {
            nextScreen = 'PRE_CALL';
          }
          if (
            connection.role === 'CLIENT' &&
            connection.status === 'DISCONNECTED' &&
            state.screen === 'PRE_CALL'
          ) {
            nextScreen = 'CLIENT_CONNECT';
          }
          return { connection, screen: nextScreen };
        });
      }),
      AstroCallNative.onIncomingCall(incomingCall => {
        set({ incomingCall, lastError: null });
      }),
      AstroCallNative.onCallStateChanged(call => {
        set(state => {
          let nextScreen = state.screen;
          let incomingCall = state.incomingCall;
          let callStartedAtMs = state.callStartedAtMs;
          let lastCallDurationSec = state.lastCallDurationSec;

          if (call.state === 'IN_CALL' && callStartedAtMs == null) {
            callStartedAtMs = Date.now();
          }

          if (
            call.state === 'OUTGOING_RINGING' ||
            call.state === 'CONNECTING_MEDIA' ||
            call.state === 'IN_CALL' ||
            call.state === 'RECONNECTING'
          ) {
            nextScreen = 'VIDEO_CALL';
            incomingCall = null;
          } else if (call.state === 'ENDED') {
            incomingCall = null;
            if (callStartedAtMs != null) {
              lastCallDurationSec = Math.max(
                0,
                Math.floor((Date.now() - callStartedAtMs) / 1000),
              );
            } else {
              lastCallDurationSec = 0;
            }
            callStartedAtMs = null;
            nextScreen = 'CALL_SUMMARY';
          } else if (call.state === 'IDLE') {
            incomingCall = null;
            callStartedAtMs = null;
            if (state.screen === 'VIDEO_CALL') {
              nextScreen =
                state.selectedRole === 'HOST'
                  ? 'HOST_LOBBY'
                  : state.connection.status === 'ROOM_JOINED'
                  ? 'PRE_CALL'
                  : 'CLIENT_CONNECT';
            }
          }

          return {
            call,
            incomingCall,
            screen: nextScreen,
            callStartedAtMs,
            lastCallDurationSec,
          };
        });
      }),
      AstroCallNative.onRemoteMediaStateChanged(remoteMedia => {
        set({ remoteMedia });
      }),
      AstroCallNative.onAudioRouteChanged(audio => {
        set({ audio });
      }),
      AstroCallNative.onNetworkStatusChanged(network => {
        set({ network });
      }),
      AstroCallNative.onCallError(lastError => {
        set({ lastError });
      }),
    ];

    return () => {
      subs.forEach(s => s.remove());
    };
  },

  enterHostMode: async () => {
    set({ selectedRole: 'HOST', screen: 'HOST_LOBBY', lastError: null });
    await get().startHosting();
  },

  startHosting: async () => {
    const { deviceName, isBusy } = get();
    if (isBusy) return;
    set({ isBusy: true, lastError: null });
    try {
      const info = await AstroCallNative.startLocalServer(deviceName, 8888);
      set({
        server: {
          status: 'LISTENING',
          ip: info.ip,
          port: info.port,
          roomId: info.roomId,
          hostName: info.hostName,
          nsdRegistered: info.nsdRegistered,
        },
      });
    } catch (e) {
      set({
        lastError: {
          code: 'E_HOST_START',
          message: e instanceof Error ? e.message : 'Unable to start Host server',
          recoverable: true,
        },
      });
    } finally {
      set({ isBusy: false });
    }
  },

  stopHosting: async () => {
    await AstroCallNative.stopLocalServer();
    set({
      server: initialServer,
      connection: initialConnection,
      incomingCall: null,
    });
  },

  leaveHostMode: async () => {
    await AstroCallNative.stopLocalServer();
    set({
      selectedRole: 'NONE',
      screen: 'HOME',
      server: initialServer,
      connection: initialConnection,
      incomingCall: null,
      lastError: null,
    });
  },

  enterClientMode: async () => {
    set({
      selectedRole: 'CLIENT',
      screen: 'CLIENT_CONNECT',
      discoveredHosts: [],
      lastError: null,
    });
    await get().rescanHosts();
  },

  rescanHosts: async () => {
    set({ discoveredHosts: [], isDiscovering: true, lastError: null });
    try {
      await AstroCallNative.startDiscovery();
    } catch (e) {
      set({
        isDiscovering: false,
        lastError: {
          code: 'E_DISCOVERY',
          message: e instanceof Error ? e.message : 'Could not start discovery',
          recoverable: true,
        },
      });
    }
  },

  connectToHost: async (ip, port, roomId, hostName) => {
    if (get().isBusy) return;
    set({ isBusy: true, lastError: null });
    try {
      const cleanIp = ip.trim();
      const cleanRoom = roomId.trim().toUpperCase();
      await AstroCallNative.connectToHost(
        cleanIp,
        port,
        cleanRoom,
        get().deviceName,
      );
      set(state => {
        const nextEntry: RecentHost = {
          hostName: hostName || cleanIp,
          ip: cleanIp,
          port,
          roomId: cleanRoom,
        };
        const deduped = state.recentHosts.filter(
          item => !(item.ip === cleanIp && item.port === port),
        );
        return {
          isDiscovering: false,
          recentHosts: [nextEntry, ...deduped].slice(0, 3),
        };
      });
    } catch (e) {
      set({
        lastError: {
          code: 'E_CONNECT',
          message: e instanceof Error ? e.message : 'Unable to connect to Host',
          recoverable: true,
        },
      });
    } finally {
      set({ isBusy: false });
    }
  },

  disconnectClient: async () => {
    await AstroCallNative.stopDiscovery();
    await AstroCallNative.disconnectFromHost();
    set({
      selectedRole: 'NONE',
      screen: 'HOME',
      isDiscovering: false,
      discoveredHosts: [],
      connection: initialConnection,
      call: initialCall,
      lastError: null,
    });
  },

  startVideoCall: async () => {
    if (get().isBusy) return;
    set({ isBusy: true, lastError: null });
    try {
      await AstroCallNative.startVideoCall();
    } catch (e) {
      set({
        lastError: {
          code: 'E_START_CALL',
          message: e instanceof Error ? e.message : 'Unable to start video call',
          recoverable: true,
        },
      });
    } finally {
      set({ isBusy: false });
    }
  },

  acceptIncomingCall: async () => {
    if (get().isBusy) return;
    set({ isBusy: true, lastError: null });
    try {
      await AstroCallNative.acceptCall();
    } catch (e) {
      set({
        lastError: {
          code: 'E_ACCEPT_CALL',
          message: e instanceof Error ? e.message : 'Unable to accept call',
          recoverable: true,
        },
      });
    } finally {
      set({ isBusy: false });
    }
  },

  rejectIncomingCall: async () => {
    await AstroCallNative.rejectCall('USER_DECLINED');
    set({ incomingCall: null });
  },

  cancelOutgoingCall: async () => {
    await AstroCallNative.cancelCall();
  },

  endActiveCall: async () => {
    await AstroCallNative.endCall();
  },

  switchCamera: async () => {
    try {
      const facing = await AstroCallNative.switchCamera();
      set(state => ({
        call: {
          ...state.call,
          cameraFacing: facing === 'back' ? 'back' : 'front',
        },
      }));
    } catch (e) {
      set({
        lastError: {
          code: 'E_SWITCH_CAMERA',
          message: e instanceof Error ? e.message : 'Unable to switch camera',
          recoverable: true,
        },
      });
    }
  },

  toggleMicrophone: async () => {
    const enabled = await AstroCallNative.toggleMicrophone();
    set(state => ({ call: { ...state.call, isMicEnabled: enabled } }));
  },

  toggleCamera: async () => {
    const enabled = await AstroCallNative.toggleCamera();
    set(state => ({ call: { ...state.call, isCameraEnabled: enabled } }));
  },

  cycleAudioRoute: async () => {
    const { currentRoute, availableRoutes } = get().audio;
    const routes = availableRoutes.length > 0 ? availableRoutes : (['SPEAKER', 'EARPIECE'] as AudioRoute[]);
    const idx = routes.indexOf(currentRoute);
    const nextRoute = routes[(idx + 1) % routes.length];
    await get().setAudioRoute(nextRoute);
  },

  setAudioRoute: async route => {
    await AstroCallNative.setAudioRoute(route);
  },

  dismissCallSummary: () => {
    const { selectedRole, connection } = get();
    const nextScreen: ActiveScreen =
      selectedRole === 'HOST'
        ? 'HOST_LOBBY'
        : connection.status === 'ROOM_JOINED'
        ? 'PRE_CALL'
        : 'CLIENT_CONNECT';
    set({
      screen: nextScreen,
      call: initialCall,
      lastCallDurationSec: 0,
      lastError: null,
    });
  },
}));
