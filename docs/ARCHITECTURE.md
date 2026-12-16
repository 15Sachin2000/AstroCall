# AstroCall — Architecture, Signaling & Lifecycle Management

## 1. System Overview

AstroCall is a pure local peer-to-peer (P2P) Android video calling application built with **React Native (TypeScript, New Architecture / Fabric + TurboModules)** and **Native Android (Kotlin + WebRTC + Android NSD + Embedded WebSocket)**.

Zero cloud services, external signaling servers, Firebase/Supabase backends, or STUN/TURN servers are used. All device discovery, WebRTC signaling, and media transport happen directly between the Host and Client devices over the same local Wi-Fi network or Mobile Hotspot.

```mermaid
flowchart LR
    subgraph RN["React Native UI Layer (TypeScript)"]
        Screens["Home / HostLobby / ClientConnect / PreCall / VideoCall"]
        Store["useCallStore (Zustand)"]
        BridgeTS["AstroCallNative + RtcVideoView"]
        Screens --> Store --> BridgeTS
    end

    subgraph Bridge["New Architecture Bridge (Codegen)"]
        TM["AstroCallModule (NativeAstroCallSpec TurboModule)"]
        VM["RtcVideoViewManager (Fabric ViewManager)"]
    end

    subgraph Kotlin["Native Android Engine (Kotlin)"]
        Coord["CallCoordinator (Thread-Safe State Machine)"]
        WS_S["LocalSignalingServer (Java-WebSocket)"]
        WS_C["LocalSignalingClient (OkHttp WebSocket)"]
        NSD["NsdDiscoveryManager (NsdManager + MulticastLock)"]
        RTC["WebRtcEngine (PeerConnection + Camera2 + JavaAudioDeviceModule)"]
        Reg["SurfaceRendererRegistry (Shared EglBase)"]
        Audio["CallAudioManager (AudioFocus + Routing)"]
        Svc["CallForegroundService (camera|microphone|connectedDevice)"]

        Coord --> WS_S
        Coord --> WS_C
        Coord --> NSD
        Coord --> RTC
        Coord --> Audio
        Coord --> Svc
        RTC --> Reg
    end

    BridgeTS --> TM --> Coord
    BridgeTS --> VM --> Reg
```

---

## 2. Signaling & WebRTC Call Flow

```mermaid
sequenceDiagram
    autonumber
    participant H as Device A (Host)
    participant N as Local Wi-Fi / Hotspot
    participant C as Device B (Client)

    H->>H: NetworkUtils picks local IPv4 (wlan0/ap0)
    H->>H: LocalSignalingServer binds 0.0.0.0:8888, generates AK-XXXX
    H->>N: NsdManager.registerService(_astrocall._tcp., TXT{ip, roomId, hostName})

    C->>N: Acquire MulticastLock + NsdManager.discoverServices
    N-->>C: ServiceFound -> Serialized resolveService()
    C->>H: WS Connect + JOIN_ROOM(roomId, clientId, deviceName)
    H-->>C: JOIN_ACCEPTED(hostName, roomId)

    C->>H: CALL_REQUEST(callId, callerName)
    H-->>H: Show Incoming Call Overlay + Ringtone/Haptic
    H-->>C: CALL_ACCEPT(callId)

    Note over H,C: PeerConnection initialized with iceServers = [] (Local Host ICE only)
    C->>H: SDP_OFFER(callId, sdp)
    H-->>C: SDP_ANSWER(callId, sdp)

    par Host ICE Candidates
        C->>H: ICE_CANDIDATE
        H-->>C: ICE_CANDIDATE
    end

    C-->>H: Direct Two-Way SRTP Audio & Video Streams
    H-->>C: Direct Two-Way SRTP Audio & Video Streams

    opt Mid-Call Mic/Cam Toggle
        C->>H: MEDIA_STATE_UPDATE(micEnabled, cameraEnabled)
    end

    H->>C: CALL_END(callId, reason)
    Note over H,C: Deterministic cleanup (Capturer -> Tracks -> PC -> Audio -> Service)
```

---

## 3. Native State Machines (`CallCoordinator`)

`CallCoordinator` maintains three orthogonal state enums that drive both native side effects and the React Native store (`deriveScreenFromState`):
- **`ServerStatus`** (Host): `STOPPED` | `LISTENING`
- **`ConnectionStatus`**: `DISCONNECTED` | `CONNECTING` | `ROOM_JOINED` | `RECONNECTING` | `FAILED`
- **`CallState`**: `IDLE` | `OUTGOING_RINGING` | `INCOMING_RINGING` | `CONNECTING_MEDIA` | `IN_CALL` | `RECONNECTING` | `ENDED`

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> OUTGOING_RINGING: Client startVideoCall (ROOM_JOINED)
    IDLE --> INCOMING_RINGING: Host receives CALL_REQUEST

    OUTGOING_RINGING --> CONNECTING_MEDIA: Host CALL_ACCEPT
    OUTGOING_RINGING --> IDLE: CALL_REJECT or CALL_CANCEL or 35s Timeout

    INCOMING_RINGING --> CONNECTING_MEDIA: Host acceptCall
    INCOMING_RINGING --> IDLE: Host rejectCall or CALL_CANCEL

    CONNECTING_MEDIA --> IN_CALL: ICE CONNECTED
    CONNECTING_MEDIA --> IDLE: Camera/Setup Failed -> cleanupCallInternal
    CONNECTING_MEDIA --> RECONNECTING: WS Drop or ICE DISCONNECTED

    IN_CALL --> RECONNECTING: WS Drop or ICE DISCONNECTED
    RECONNECTING --> IN_CALL: Socket Open & ICE Restart CONNECTED (timer cancelled)
    RECONNECTING --> ENDED: 25s Grace Timeout Expired or CALL_END

    IN_CALL --> ENDED: endCall or CALL_END
    ENDED --> IDLE: Dismiss Summary or New Call
```

> Signaling room membership runs independently via `ServerStatus` (`STOPPED` <-> `LISTENING`) and `ConnectionStatus` (`DISCONNECTED` -> `CONNECTING` -> `ROOM_JOINED` <-> `RECONNECTING` -> `FAILED`/`DISCONNECTED`), supporting automatic idle-room reconnects outside calls as well as clean Host-stop disconnect detection.

---

## 4. Connection Handling & Reconnection Strategy

1. **Multi-Interface IPv4 Discovery (`NetworkUtils`)**:
   - `WifiManager.connectionInfo.ipAddress` fails (`0`) when a device acts as a Mobile Hotspot. `NetworkUtils` instead enumerates `NetworkInterface.getNetworkInterfaces()`, ignores loopback, link-local (`169.254.x.x`), cellular (`rmnet*`), and VPN (`tun*`) interfaces, and scores Hotspot (`ap*`, `swlan*`) and Wi-Fi (`wlan*`) IPv4 interfaces accurately.
2. **Android NSD Reliability (`NsdDiscoveryManager`)**:
   - Holds `WifiManager.MulticastLock` during active discovery and releases it on stop.
   - Serializes `resolveService()` calls via a Kotlin `Channel` coroutine worker so simultaneous host discoveries never trigger Android's `FAILURE_ALREADY_ACTIVE` concurrency error.
   - Embeds `ip`, `roomId`, and `hostName` inside DNS-SD TXT attributes for instant resolution, paired with a Manual IP + Room Code fallback for hotspots that filter multicast mDNS.
3. **Heartbeat Watchdog & Zombie-Socket Replacement**:
   - Client sends JSON `PING` frames every 3 seconds; if no `PONG` arrives within 10 seconds, the stale socket is cancelled immediately instead of hanging on Android TCP timeouts.
   - Client identifies itself with a persistent session `clientId` UUID so if Wi-Fi drops briefly and reconnects while the Host still holds an unclosed socket, the Host cleanly replaces the stale socket rather than rejecting the peer as `ROOM_BUSY`.
4. **Idle-Room & Mid-Call Network Drop + ICE Restart**:
   - Dropping Wi-Fi while idle on the Pre-Call screen transitions `ConnectionStatus` to `RECONNECTING` and triggers Client exponential-backoff reconnects (`250ms` -> `4s`), restoring `ROOM_JOINED` if the room returns within the 25-second window or failing back cleanly to Client Connect.
   - Dropping Wi-Fi mid-call transitions `CallState` into `RECONNECTING` with a **25-second grace window** instead of immediately tearing down `PeerConnection`.
   - `NetworkMonitor` (`ConnectivityManager.NetworkCallback`) triggers WebSocket reconnects (`250ms` -> `4s`) only if the signaling socket is not already open, followed by a WebRTC **ICE Restart** offer (`IceRestart = true`). The 25-second deadline timer stays active after signaling rejoins and is cancelled only when WebRTC ICE reaches `CONNECTED`/`COMPLETED`, at which point both `CallState.IN_CALL` and `ConnectionStatus.ROOM_JOINED` are restored.
   - If the Host explicitly stops the server (`stopLocalServer`), closing the Client socket (even with close code `1000`) is treated as an unrequested Host-side disconnect on Client so the Client never remains stuck showing Connected.

---

## 5. Lifecycle, Audio & Resource Management

1. **Foreground Service (`CallForegroundService`)**:
   - Runs in three modes: `MODE_HOST_IDLE` (`foregroundServiceType="connectedDevice"`) while hosting so a backgrounded Host remains reachable and receives high-priority full-screen incoming call notifications (`MODE_INCOMING` with Answer/Decline actions), and `MODE_CALL` (`camera | microphone | connectedDevice`) during active calls with `PARTIAL_WAKE_LOCK` and `WIFI_MODE_FULL_LOW_LATENCY`.
   - `onTaskRemoved()` emits `CALL_END` and performs full resource teardown if the user swipes the app from Recents.
2. **Audio Focus & Routing (`CallAudioManager`)**:
   - Configures `AudioManager.MODE_IN_COMMUNICATION` and WebRTC `JavaAudioDeviceModule` with hardware AEC/NS when supported.
   - Requests `AUDIOFOCUS_GAIN_TRANSIENT`; on `AUDIOFOCUS_LOSS_TRANSIENT` (e.g., incoming cellular GSM call), outgoing microphone audio pauses automatically and restores on `AUDIOFOCUS_GAIN`.
   - Supports dynamic switching across Speaker, Earpiece, Wired Headset, and Bluetooth SCO/BLE (`setCommunicationDevice` on API 31+ with legacy fallback on API 24–30).
3. **Zero-Leak Video Rendering (`SurfaceRendererRegistry`)**:
   - Shares a single `EglBase` across local and remote `SurfaceViewRenderer` instances.
   - Swapping full-screen and PiP feeds swaps sink bindings inside Kotlin without unmounting views or flickering, while PiP uses `setZOrderMediaOverlay(true)` so React Native HUD controls remain layered cleanly on top.
4. **Deterministic Teardown Sequence**:
   - Guarded by `AtomicBoolean`, cleanup always runs in reverse dependency order: stop timers -> detach sinks & `clearImage()` -> `stopCapture()` & dispose capturer -> dispose `SurfaceTextureHelper` -> dispose tracks/sources -> close/dispose `PeerConnection` -> release `JavaAudioDeviceModule` & `PeerConnectionFactory` -> restore `AudioManager` & release `AudioFocus` -> stop `CallForegroundService`.
