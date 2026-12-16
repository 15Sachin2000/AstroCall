import { create } from 'zustand';
import { AstroCallNative } from '../native/AstroCallNative';
import {
  type DeepLinkInvite,
  parseJoinDeepLink,
} from '../utils/deepLink';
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
  pendingTargetHost: RecentHost | null;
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
  invitePrefill: Partial<DeepLinkInvite> | null;
  pendingInviteAfterPerm: DeepLinkInvite | null;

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
  handleIncomingDeepLink: (rawUrl: string) => Promise<void>;
  resumePendingInviteIfReady: () => Promise<void>;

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

export function deriveScreenFromState(
  role: Role,
  connectionStatus: ConnectionState['status'],
  callState: CallSnapshot['state'],
  currentScreen: ActiveScreen,
): ActiveScreen {
  if (
    callState === 'OUTGOING_RINGING' ||
    callState === 'CONNECTING_MEDIA' ||
    callState === 'IN_CALL' ||
    callState === 'RECONNECTING'
  ) {
    return 'VIDEO_CALL';
  }
  if (callState === 'ENDED') {
    return 'CALL_SUMMARY';
  }
  if (role === 'HOST') {
    return 'HOST_LOBBY';
  }
  if (role === 'CLIENT') {
    if (connectionStatus === 'ROOM_JOINED' || connectionStatus === 'RECONNECTING') {
      return 'PRE_CALL';
    }
    return 'CLIENT_CONNECT';
  }
  return currentScreen === 'HOME' ? 'HOME' : 'HOME';
}

export const useCallStore = create<CallStoreState>((set, get) => {
  const runSafeAction = async (
    code: string,
    fallbackMsg: string,
    fn: () => Promise<void>,
  ) => {
    try {
      await fn();
    } catch (e) {
      set({
        lastError: {
          code,
          message: e instanceof Error ? e.message : fallbackMsg,
          recoverable: true,
        },
      });
    }
  };

  return {
    screen: 'HOME',
    deviceName: 'Android Device',
    selectedRole: 'NONE',
    server: initialServer,
    discoveredHosts: [],
    isDiscovering: false,
    recentHosts: [],
    pendingTargetHost: null,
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
    invitePrefill: null,
    pendingInviteAfterPerm: null,

    setDeviceName: name => set({ deviceName: name }),
    setScreen: screen => set({ screen }),
    clearError: () => set({ lastError: null }),
    showPermissionSheet: reason =>
      set({ permissionSheetVisible: true, permissionSheetReason: reason }),
    hidePermissionSheet: () =>
      set({
        permissionSheetVisible: false,
        permissionSheetReason: '',
        pendingInviteAfterPerm: null,
      }),

    hydrateFromNative: async () => {
      await runSafeAction('E_HYDRATE', 'Failed initializing native state', async () => {
        const [snapshot, net, perms] = await Promise.all([
          AstroCallNative.getSystemSnapshot(),
          AstroCallNative.getNetworkStatus(),
          AstroCallNative.checkPermissions(),
        ]);

        const currentName = get().deviceName;
        const role = snapshot.role as Role;
        const connectionStatus = snapshot.connectionStatus as ConnectionState['status'];
        const callState = snapshot.callState as CallSnapshot['state'];
        let savedRecentHosts = get().recentHosts;
        if (snapshot.recentHostsJson) {
          try {
            const parsed = JSON.parse(snapshot.recentHostsJson);
            if (Array.isArray(parsed)) {
              savedRecentHosts = parsed.slice(0, 3);
            }
          } catch {
            // ignore malformed JSON
          }
        }
        const resolvedScreen = deriveScreenFromState(
          role,
          connectionStatus,
          callState,
          get().screen,
        );

        set({
          recentHosts: savedRecentHosts,
          deviceName:
            currentName === 'Android Device' && snapshot.deviceModel
              ? snapshot.deviceModel
              : currentName,
          selectedRole: role,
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
            role,
            status: connectionStatus,
            peerName: snapshot.peerName,
            peerIp: snapshot.peerIp,
            roomId: snapshot.roomId,
          },
          call: {
            state: callState,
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
      });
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
          let shouldResumeDiscovery = false;
          set(state => {
            let nextScreen = state.screen;
            let recentHosts = state.recentHosts;
            let pendingTargetHost = state.pendingTargetHost;
            let isDiscovering = state.isDiscovering;

            if (connection.role === 'CLIENT') {
              if (connection.status === 'ROOM_JOINED') {
                if (state.screen === 'CLIENT_CONNECT') {
                  nextScreen = 'PRE_CALL';
                }
                isDiscovering = false;
                if (pendingTargetHost) {
                  const committed: RecentHost = {
                    ...pendingTargetHost,
                    hostName: connection.peerName || pendingTargetHost.hostName,
                  };
                  const deduped = recentHosts.filter(
                    item => !(item.ip === committed.ip && item.port === committed.port),
                  );
                  recentHosts = [committed, ...deduped].slice(0, 3);
                  pendingTargetHost = null;
                }
              } else if (
                connection.status === 'DISCONNECTED' ||
                connection.status === 'FAILED'
              ) {
                pendingTargetHost = null;
                if (
                  state.screen === 'PRE_CALL' ||
                  (state.screen === 'CALL_SUMMARY' && connection.status === 'DISCONNECTED')
                ) {
                  nextScreen = 'CLIENT_CONNECT';
                  shouldResumeDiscovery = true;
                } else if (
                  state.screen === 'CLIENT_CONNECT' &&
                  connection.status === 'FAILED'
                ) {
                  shouldResumeDiscovery = true;
                }
              }
            }

            return {
              connection,
              screen: nextScreen,
              recentHosts,
              pendingTargetHost,
              isDiscovering,
            };
          });

          if (shouldResumeDiscovery) {
            set({ isDiscovering: true });
            AstroCallNative.startDiscovery().catch(() => {
              set({ isDiscovering: false });
            });
          }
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
                nextScreen = deriveScreenFromState(
                  state.selectedRole,
                  state.connection.status,
                  'IDLE',
                  state.screen,
                );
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
      await runSafeAction('E_HOST_STOP', 'Unable to stop Host server', async () => {
        await AstroCallNative.stopLocalServer();
        set({
          server: initialServer,
          connection: initialConnection,
          incomingCall: null,
        });
      });
    },

    leaveHostMode: async () => {
      await runSafeAction('E_HOST_LEAVE', 'Unable to leave Host Studio', async () => {
        await AstroCallNative.stopLocalServer();
        set({
          selectedRole: 'NONE',
          screen: 'HOME',
          server: initialServer,
          connection: initialConnection,
          incomingCall: null,
          lastError: null,
        });
      });
    },

    enterClientMode: async () => {
      set({
        selectedRole: 'CLIENT',
        screen: 'CLIENT_CONNECT',
        discoveredHosts: [],
        invitePrefill: null,
        pendingInviteAfterPerm: null,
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
      const cleanIp = ip.trim();
      const cleanRoom = roomId.trim().toUpperCase();
      set({
        isBusy: true,
        lastError: null,
        pendingTargetHost: {
          hostName: hostName || cleanIp,
          ip: cleanIp,
          port,
          roomId: cleanRoom,
        },
      });
      try {
        await AstroCallNative.connectToHost(
          cleanIp,
          port,
          cleanRoom,
          get().deviceName,
        );
        set({ isDiscovering: false });
      } catch (e) {
        set({
          pendingTargetHost: null,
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
      await runSafeAction('E_DISCONNECT', 'Unable to disconnect cleanly', async () => {
        await AstroCallNative.stopDiscovery();
        await AstroCallNative.disconnectFromHost();
        set({
          selectedRole: 'NONE',
          screen: 'HOME',
          isDiscovering: false,
          discoveredHosts: [],
          pendingTargetHost: null,
          invitePrefill: null,
          pendingInviteAfterPerm: null,
          connection: initialConnection,
          call: initialCall,
          lastError: null,
        });
      });
    },

    handleIncomingDeepLink: async (rawUrl: string) => {
      const parsed = parseJoinDeepLink(rawUrl);
      if (!parsed) return;

      const state = get();
      const inCallFlow =
        state.call.state === 'OUTGOING_RINGING' ||
        state.call.state === 'INCOMING_RINGING' ||
        state.call.state === 'CONNECTING_MEDIA' ||
        state.call.state === 'IN_CALL' ||
        state.call.state === 'RECONNECTING' ||
        state.incomingCall != null;
      if (inCallFlow) {
        set({
          lastError: {
            code: 'E_DEEP_LINK_BUSY',
            message: 'End the current call before opening another invite link.',
            recoverable: true,
          },
        });
        return;
      }

      if (!parsed.valid) {
        const hasActiveSession =
          state.selectedRole === 'HOST' ||
          state.server.status === 'LISTENING' ||
          state.connection.status !== 'DISCONNECTED';

        if (hasActiveSession) {
          set({
            lastError: {
              code: 'E_DEEP_LINK_INVALID',
              message: parsed.error,
              recoverable: true,
            },
          });
          return;
        }

        if (state.isDiscovering) {
          await AstroCallNative.stopDiscovery().catch(() => undefined);
        }
        set({
          selectedRole: 'CLIENT',
          screen: 'CLIENT_CONNECT',
          isDiscovering: false,
          call: state.call.state === 'ENDED' ? initialCall : state.call,
          lastCallDurationSec:
            state.call.state === 'ENDED' ? 0 : state.lastCallDurationSec,
          invitePrefill: parsed.partial,
          pendingInviteAfterPerm: null,
          lastError: {
            code: 'E_DEEP_LINK_INVALID',
            message: parsed.error,
            recoverable: true,
          },
        });
        return;
      }

      if (state.selectedRole === 'HOST' || state.server.status === 'LISTENING') {
        await AstroCallNative.stopLocalServer().catch(() => undefined);
        set({
          server: initialServer,
          incomingCall: null,
        });
      }

      const { invite } = parsed;
      const curConn = get().connection;
      if (
        curConn.status === 'ROOM_JOINED' &&
        curConn.peerIp === invite.ip &&
        curConn.roomId === invite.roomId
      ) {
        set(cur => ({
          selectedRole: 'CLIENT',
          screen: 'PRE_CALL',
          call: cur.call.state === 'ENDED' ? initialCall : cur.call,
          lastCallDurationSec:
            cur.call.state === 'ENDED' ? 0 : cur.lastCallDurationSec,
          invitePrefill: invite,
          pendingInviteAfterPerm: null,
          lastError: null,
        }));
        return;
      }

      if (curConn.status !== 'DISCONNECTED') {
        await AstroCallNative.disconnectFromHost().catch(() => undefined);
      }
      await AstroCallNative.stopDiscovery().catch(() => undefined);

      const perms = await AstroCallNative.checkPermissions().catch(() => get().permissions);
      set(cur => ({
        selectedRole: 'CLIENT',
        screen: 'CLIENT_CONNECT',
        isDiscovering: false,
        discoveredHosts: [],
        call: cur.call.state === 'ENDED' ? initialCall : cur.call,
        lastCallDurationSec:
          cur.call.state === 'ENDED' ? 0 : cur.lastCallDurationSec,
        invitePrefill: invite,
        permissions: perms,
        lastError: null,
      }));

      if (!perms.allCoreGranted) {
        set({
          pendingInviteAfterPerm: invite,
          permissionSheetVisible: true,
          permissionSheetReason:
            'Camera, microphone, and local Wi-Fi permissions are required to join this invite link.',
        });
        return;
      }

      set({ pendingInviteAfterPerm: null });
      await get().connectToHost(invite.ip, invite.port, invite.roomId, invite.hostName);
    },

    resumePendingInviteIfReady: async () => {
      const pending = get().pendingInviteAfterPerm;
      if (!pending) return;
      const perms = await AstroCallNative.checkPermissions().catch(() => get().permissions);
      set({ permissions: perms });
      if (!perms.allCoreGranted) return;
      set({
        pendingInviteAfterPerm: null,
        permissionSheetVisible: false,
        permissionSheetReason: '',
      });
      await get().connectToHost(pending.ip, pending.port, pending.roomId, pending.hostName);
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
      await runSafeAction('E_REJECT_CALL', 'Unable to decline call', async () => {
        await AstroCallNative.rejectCall('USER_DECLINED');
        set({ incomingCall: null });
      });
    },

    cancelOutgoingCall: async () => {
      await runSafeAction('E_CANCEL_CALL', 'Unable to cancel call', async () => {
        await AstroCallNative.cancelCall();
      });
    },

    endActiveCall: async () => {
      try {
        await AstroCallNative.endCall();
      } catch (e) {
        set({
          lastError: {
            code: 'E_END_CALL',
            message: e instanceof Error ? e.message : 'Unable to end call cleanly',
            recoverable: true,
          },
        });
      } finally {
        const cur = get();
        if (cur.screen === 'VIDEO_CALL' && cur.call.state !== 'ENDED') {
          set({
            screen: 'CALL_SUMMARY',
            callStartedAtMs: null,
            call: {
              ...cur.call,
              state: 'ENDED',
              endReason: cur.call.endReason || 'Call ended',
            },
          });
        }
      }
    },

    switchCamera: async () => {
      await runSafeAction('E_SWITCH_CAMERA', 'Unable to switch camera', async () => {
        const facing = await AstroCallNative.switchCamera();
        set(state => ({
          call: {
            ...state.call,
            cameraFacing: facing === 'back' ? 'back' : 'front',
          },
        }));
      });
    },

    toggleMicrophone: async () => {
      await runSafeAction('E_TOGGLE_MIC', 'Unable to toggle microphone', async () => {
        const enabled = await AstroCallNative.toggleMicrophone();
        set(state => ({ call: { ...state.call, isMicEnabled: enabled } }));
      });
    },

    toggleCamera: async () => {
      await runSafeAction('E_TOGGLE_CAM', 'Unable to toggle camera', async () => {
        const enabled = await AstroCallNative.toggleCamera();
        set(state => ({ call: { ...state.call, isCameraEnabled: enabled } }));
      });
    },

    cycleAudioRoute: async () => {
      const { currentRoute, availableRoutes } = get().audio;
      const routes =
        availableRoutes.length > 0
          ? availableRoutes
          : (['SPEAKER', 'EARPIECE'] as AudioRoute[]);
      const idx = routes.indexOf(currentRoute);
      const nextRoute = routes[(idx + 1) % routes.length];
      await get().setAudioRoute(nextRoute);
    },

    setAudioRoute: async route => {
      await runSafeAction('E_AUDIO_ROUTE', 'Unable to change audio route', async () => {
        await AstroCallNative.setAudioRoute(route);
      });
    },

    dismissCallSummary: () => {
      const { selectedRole, connection } = get();
      const nextScreen: ActiveScreen = deriveScreenFromState(
        selectedRole,
        connection.status,
        'IDLE',
        'HOME',
      );
      set({
        screen: nextScreen,
        call: initialCall,
        lastCallDurationSec: 0,
        lastError: null,
      });
    },
  };
});
