# AstroCall — Local Peer-to-Peer Video Calling App (Android)

A real-time, two-way peer-to-peer (P2P) Android video calling application built with **React Native (TypeScript, New Architecture Fabric & TurboModules)** and **Native Android (Kotlin, WebRTC, Android NSD, Embedded WebSocket)**.

Both devices discover, signal, and stream audio/video directly over the **same local Wi-Fi network or Mobile Hotspot** — with **zero cloud backends, Firebase/Supabase, external signaling servers, STUN, or TURN**.

---

## Downloads, Live Demo & Deliverables (`v1.0.8`)

| Artifact / Resource | Link | Details |
| :--- | :--- | :--- |
| **Android Release APK** | [Download `AstroCall-release.apk` (`v1.0.8`)](https://github.com/15Sachin2000/AstroCall/releases/download/v1.0.8/AstroCall-release.apk) | `arm64-v8a` release build (`targetSdkVersion` 36, `compileSdk` 37, debug-signed for evaluation) |
| **Two-Device Demo Video** | [Watch / Download `AstroCall-two-device-demo.mp4`](https://github.com/15Sachin2000/AstroCall/releases/download/v1.0.8/AstroCall-two-device-demo.mp4) | Synchronized side-by-side recording on **Google Pixel 7 (Host)** + **Realme RMX3851 (Client)** with voiceover (`1920x1080`, `3:10`) |
| **GitHub Release Page** | [`v1.0.8` Release Notes & Assets](https://github.com/15Sachin2000/AstroCall/releases/tag/v1.0.8) | Latest release tag with APK + demo video |
| **Invite Link Handoff Page** | [Clickable HTTPS Invite Page (`docs/join`)](https://15sachin2000.github.io/AstroCall/join/) | Opens installed AstroCall via Android Intent/App Link or falls back to APK download |
| **Architecture & Flows** | [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | System diagram, WebSocket signaling frames, state machine, lifecycle & cleanup |
| **Known Limitations** | [`docs/LIMITATIONS.md`](./docs/LIMITATIONS.md) | LAN/Hotspot constraints, Android 17 LAN permission notes, cleartext trade-offs |

---

## Live Preview & Screenshots (Pixel 7 + RMX3851)

> Captured from a real two-device session over local Wi-Fi (`Google Pixel 7` as Host at `192.168.1.6` and `Realme RMX3851` as Client at `192.168.1.5`). See the full narrated video: [`AstroCall-two-device-demo.mp4`](https://github.com/15Sachin2000/AstroCall/releases/download/v1.0.8/AstroCall-two-device-demo.mp4).

| 1. Home & Network Readiness | 2. Host Room Open & NSD Auto-Discovery |
| :---: | :---: |
| ![Home and Roles](./docs/screenshots/01-home-and-roles.jpg) | ![Room Lobby and Discovery](./docs/screenshots/02-room-lobby-and-discovery.jpg) |
| **3. Live Two-Way WebRTC Video & Draggable PiP** | **4. 25s Network Reconnect, Peer Mute & Cam-Off Sync** |
| ![Live Two-Way Call](./docs/screenshots/03-live-two-way-call.jpg) | ![Reconnect and Controls](./docs/screenshots/04-reconnect-and-media-controls.jpg) |
| **5. Clean Call End Summary & Pre-Call Return** | |
| ![Call Summary and Pre-Call](./docs/screenshots/05-call-summary-and-precall.jpg) | |

---

## Key Features

### 1. Local Discovery, Manual Join & Shareable Deep Links
- **Create a Room (Host)**: Binds an embedded Kotlin WebSocket server (`0.0.0.0:8888`, ephemeral port fallback if busy), generates an unambiguous `AK-XXXX` Room Code, displays LAN/Hotspot IPv4, and registers Android NSD (`_astrocall._tcp.`).
- **Join a Room (Client)**: Discovers nearby Host phones via Android NSD (using `WifiManager.MulticastLock` + serialized resolve queue), tracks recent rooms, and provides manual Wi-Fi IP/Port/Room entry with keyboard-aware scrolling.
- **Clickable HTTPS Share Invites & Deep Links**:
  - **Share Details** sends a clickable `https://15sachin2000.github.io/AstroCall/join/?ip=...&port=...&room=...&host=...` invite link plus manual fallback text (so WhatsApp, SMS/Messages, and Telegram autolink it cleanly).
  - Recipients with AstroCall installed launch straight into the room (supporting both `https://15sachin2000.github.io/AstroCall/join` App Links and `astrocall://join` custom URIs across cold and warm starts); recipients without the app land on the GitHub Pages page with a one-tap **Download AstroCall APK** button.
  - Strict local-network validation (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `169.254.0.0/16` and ports `1024..65535`), permission deferral/auto-resume, and guardrails so malformed links never disrupt an active Host room or joined Client session.

### 2. Native New Architecture Integration & Two-Way WebRTC Media
- **Typed Codegen Native Bridge**: `NativeAstroCallModule` TurboModule (`src/specs/NativeAstroCallModule.ts`) + Fabric `RtcVideoView` (`src/specs/RtcVideoViewNativeComponent.ts`) backed by Kotlin `CallCoordinator`, `WebRtcEngine`, `CallAudioManager`, `NsdDiscoveryManager`, and `CallForegroundService`.
- **Direct Local WebRTC (`io.github.webrtc-sdk:android`)**:
  - Configured with `iceServers = emptyList()` (host candidates only).
  - Native `Camera2Capturer` (`Camera1` fallback) with `switchCamera()` front/rear toggle, `toggleCamera()`, and `toggleMicrophone()` synced to the remote peer (`Peer muted` / `Peer camera off`).
  - Hardware Acoustic Echo Cancellation (AEC) & Noise Suppression (NS) via `JavaAudioDeviceModule`, plus live audio route picker (`Speaker`, `Phone Earpiece`, `Bluetooth Audio`, `Wired Headset`).
  - Full-bleed remote stream + draggable 4-corner-snapping PiP local stream (tap to swap feeds without surface flicker) and auto-hiding HUD (kept visible on warnings/reconnecting/errors).

### 3. Lifecycle, Backgrounding & Error Recovery
- **Foreground Service & Background Ringing**: `CallForegroundService` (`camera|microphone|connectedDevice`) starts during outgoing ringing, incoming background calls (with high-priority call notification), and active calls — transitioning unconditionally on `CALL_ACCEPT` even if the Client was backgrounded while ringing.
- **Bounded Mid-Call Reconnection**: On mid-call Wi-Fi drop, peers enter a 25-second `RECONNECTING` state with an **`End Now`** escape hatch, exponential-backoff WebSocket recovery, and WebRTC ICE restart when the socket reconnects.
- **Clean Error & Teardown Paths**: Fatal SDP setup/apply/send errors clean up call state cleanly; `RoomClosed` / unrequested closes immediately notify the Client instead of leaving a stale connected screen; hardware back button prompts before ending active calls or closing Host rooms; deterministic reverse-order cleanup releases Camera2, `AudioFocus`, `PeerConnection`, and listeners without leaks.
- **Android 17 LAN Compatibility & Launcher Icon**: Sets `targetSdkVersion = 36` (`compileSdk = 37`) so Android 17 devices permit local Wi-Fi TCP/UDP signaling and ICE without blocked LAN sockets, paired with custom AstroCall adaptive launcher icons.

---

## Assignment Requirements & Verification Checklist

| Deliverable / Requirement | Status | Notes |
| :--- | :--- | :--- |
| React Native source (`TypeScript`, `New Architecture`) | Met | `App.tsx`, `src/screens/`, `src/store/useCallStore.ts`, `src/specs/`, `src/utils/deepLink.ts` |
| Native Android implementation (`Kotlin`) | Met | `android/app/src/main/java/com/astrocall/` (`core`, `signaling`, `webrtc`, `discovery`, `audio`, `service`, `bridge`) |
| `README.md` with setup, screenshots & testing notes | Met | This document |
| Architecture & signaling flow diagrams | Met | [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) |
| Dependencies list | Met | Table below (matches `package.json` and Gradle versions) |
| Working installable APK (`release` artifact) | Met | [`AstroCall-release.apk` (`v1.0.8`)](https://github.com/15Sachin2000/AstroCall/releases/tag/v1.0.8) |
| Two-device video call screen recording | Met | [`AstroCall-two-device-demo.mp4`](https://github.com/15Sachin2000/AstroCall/releases/download/v1.0.8/AstroCall-two-device-demo.mp4) (Pixel 7 + RMX3851) |
| Connection, lifecycle & cleanup explanation | Met | [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) |
| Known limitations & connectivity notes | Met | [`docs/LIMITATIONS.md`](./docs/LIMITATIONS.md) |

### Verified Two-Device Scenarios (Google Pixel 7 + Realme RMX3851)
Demonstrated in [`AstroCall-two-device-demo.mp4`](https://github.com/15Sachin2000/AstroCall/releases/download/v1.0.8/AstroCall-two-device-demo.mp4):
1. Host opens room (`Your Room`, `AK-CN39`, `Share Details` HTTPS deep-link sheet) and registers on LAN (`192.168.1.6:8888`).
2. Client discovers Host on `Join a Room` and connects to Pre-Call (`Ready to Call`).
3. Outgoing ringing keeps caller preview visible; Host tests **Decline** (`✕`).
4. Host goes to **background**, receives incoming call notification, and taps **Accept** (`✓`) into live two-way WebRTC audio/video.
5. In-call **PiP drag & swap**, **Flip** front/rear camera, **Mute** (`Peer muted` badge), **Stop Cam** (`RMX3851 turned camera off` state), and **Audio route** switching.
6. Client toggles **Wi-Fi OFF** mid-call → 25s **`Reconnecting`** banner + **`End Now`**, followed by Wi-Fi ON → automatic reconnect, then clean **End Call** (`Call ended · Duration 00:59`) and **Close Room** disconnect.

*(Note: Permission denial → App Settings recovery, deep-link cold/warm `VIEW` intents on `astrocall_api35`, and invalid invite guardrails were additionally verified via runtime emulator testing and unit suites.)*

---

## Dependencies Used

| Layer | Package / Artifact | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **UI / Runtime** | `react` / `react-native` | `19.3.0` / `0.89.1` | TypeScript UI + New Architecture (TurboModules + Fabric) |
| **Language** | `typescript` | `^6.0.3` | Strict TypeScript typing across UI & Codegen specs |
| **State** | `zustand` | `^5.1.0` | Lightweight React state synced with native Kotlin events |
| **Safe Area** | `react-native-safe-area-context` | `^5.5.2` | Edge-to-edge Android inset handling |
| **WebRTC (Kotlin)** | `io.github.webrtc-sdk:android` | `150.7871.10` | Native `PeerConnection`, `Camera2Capturer`, `JavaAudioDeviceModule`, `SurfaceViewRenderer` |
| **Signaling Server** | `org.java-websocket:Java-WebSocket` | `1.6.0` | Embedded WebSocket signaling server on Host (`0.0.0.0:8888`) |
| **Signaling Client** | `com.squareup.okhttp3:okhttp` | `4.9.2` | Local WebSocket signaling client on Client |
| **Concurrency** | `kotlinx-coroutines-android` | `1.11.0` | Serialized NSD resolution, heartbeat watchdog, reconnect backoff |
| **Lifecycle** | `androidx.lifecycle:lifecycle-process` | `2.11.1` | App foreground/background detection via `ProcessLifecycleOwner` |

---

## Prerequisites & Setup

- **Node.js** `>= 22.11.0`
- **JDK 17** (`JAVA_HOME` configured)
- **Android SDK** (`compileSdk` 37, `targetSdk` 36, Build Tools 37.0.0, NDK `28.2.13676358`, `ANDROID_HOME` configured)
- **Two physical Android devices** (API 24+ / Android 7.0+) on the same Wi-Fi network or Mobile Hotspot

### 1. Install JavaScript Dependencies
```bash
npm install
```

### 2. Run on Connected Android Device (Debug)
```bash
npx react-native run-android
```

### 3. Install Release APK or Build from Source
```bash
# Install the pre-built release APK (v1.0.8) via ADB:
adb install -r AstroCall-release.apk

# Or build a compact arm64-v8a release APK locally:
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```
Output APK: `android/app/build/outputs/apk/release/app-release.apk`

### 4. Automated Verification Suite
Verified passing on commit `089032e` (`v1.0.8`):
```bash
npx tsc --noEmit                      # 0 type errors
npm run lint                          # 0 ESLint errors
npm test -- --watchAll=false          # 3 suites, 15/15 Jest tests passed
cd android && ./gradlew testDebugUnitTest  # 10/10 Kotlin JVM tests passed
```

---

## Two-Device Testing Guide

1. Connect **Device A (Host)** and **Device B (Client)** to the same Wi-Fi network (or enable Mobile Hotspot on Device A and connect Device B to it; keep VPN off). Verify the green **Wi-Fi Connected** banner on both devices.
2. On **Device A**, tap **Create a Room** (`Open Room →`). Note the generated **Room Code** (`AK-XXXX`), **Wi-Fi Address (IP)**, and **Port** (`8888`), or tap **Share Details** to send the clickable `https://15sachin2000.github.io/AstroCall/join/...` invite link.
3. On **Device B**, tap **Join a Room** (`Find Room →`):
   - Tap the Host card that appears under **Nearby Phones on Wi-Fi** (Android NSD), **or**
   - Enter the Host **Wi-Fi Address (IP)**, **Port** (`8888`), and **Room Code** manually and tap **Join Room**.
4. Tap **Start Video Call** on **Device B** → **Device A** shows **Incoming Video Call** → test **Decline** (`✕`) and **Accept** (`✓`), including while Device A is backgrounded.
5. During the live call, verify:
   - Two-way video and audio + dragging/tapping PiP to swap Local/Remote views.
   - **Mute**, **Stop Cam**, **Flip**, and **Speaker / Audio Route** picker.
   - Turning Client Wi-Fi off briefly to verify **`Reconnecting (25s)`** + automatic ICE recovery (or **`End Now`**).
   - Ending the call (`End`) and closing the room (`Close Room`) to confirm instant disconnect and clean release of camera/mic indicators.
