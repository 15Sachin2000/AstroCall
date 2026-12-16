# AstroCall — Local Peer-to-Peer Video Calling App (Android)

A real-time, two-way peer-to-peer (P2P) Android video calling application built with **React Native (TypeScript, New Architecture Fabric & TurboModules)** and **Native Android (Kotlin, WebRTC, Android NSD, Embedded WebSocket)**.

Both devices discover, signal, and stream audio/video directly over the **same local Wi-Fi network or Mobile Hotspot** — with **zero cloud backends, Firebase/Supabase, external signaling servers, STUN, or TURN**.

---

## Key Features

- **Host & Client Modes**:
  - **Host Studio**: Starts/stops an embedded local WebSocket signaling server on the device (`0.0.0.0:8888`, automatic ephemeral fallback if busy), generates an unambiguous `AK-XXXX` Room Code, displays active LAN/Hotspot IPv4, and broadcasts via Android NSD (`_astrocall._tcp.`).
  - **Client Connect**: Auto-discovers nearby Host devices via Android NSD (with `MulticastLock` and serialized resolve queue) plus a fast Manual Connect fallback (IP, Port, Room Code, recent hosts).
- **Direct WebRTC Audio & Video (`io.github.webrtc-sdk:android`)**:
  - Local-only `iceServers = emptyList()` host ICE candidates.
  - Native `Camera2Capturer` (`Camera1` fallback) with front/rear camera switching (`switchCamera()`), camera enable/disable (`toggleCamera()`), and microphone mute/unmute (`toggleMicrophone()`) synced to the remote peer.
  - Hardware Acoustic Echo Cancellation (AEC) and Noise Suppression (NS) via `JavaAudioDeviceModule` plus live audio route switching (`Speaker`, `Earpiece`, `Bluetooth`, `Wired Headset`).
- **Senior UI/UX & Lifecycle Resilience**:
  - Live **Network Readiness Bar** (detects Wi-Fi, Mobile Hotspot, Cellular-only, and active VPN interference).
  - Native-feel full-screen **Incoming Call Overlay** (ringtone + haptics respecting device ringer mode) and **Pre-Call Self-Preview**.
  - **Active Call HUD**: Full-bleed remote video + draggable 4-corner-snapping PiP local video (tap to swap without flicker), remote mute/camera-off status chips, and auto-hide HUD.
  - **Mid-Call Reconnection**: 25-second non-destructive grace banner + automatic exponential-backoff WebSocket reconnect + WebRTC **ICE Restart**.
  - **Android Lifecycle & Permissions**: `CallForegroundService` (`camera|microphone|connectedDevice`), `AudioFocus` interruption handling, deterministic reverse-order cleanup, and Settings recovery sheet for denied permissions.

---

## Documentation & Artifacts

- [Architecture, Signaling, State Machine & Lifecycle Management](./docs/ARCHITECTURE.md)
- [Known Limitations & Connectivity Notes](./docs/LIMITATIONS.md)
- [Pre-built Release APK (arm64-v8a · GitHub Releases)](https://github.com/15Sachin2000/AstroCall/releases/latest)

---

## Dependencies Used

| Layer | Package / Artifact | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **UI / Runtime** | `react` / `react-native` | `19.3.0` / `0.89.1` | TypeScript UI + New Architecture (TurboModules + Fabric) |
| **Language** | `typescript` | `^6.0.3` | Strict TypeScript typing across UI & Codegen specs |
| **State** | `zustand` | `^5.1.0` | Lightweight React state synced with native Kotlin events |
| **Safe Area** | `react-native-safe-area-context` | `^5.5.2` | Edge-to-edge Android inset handling |
| **WebRTC (Kotlin)** | `io.github.webrtc-sdk:android` | `150.7871.10` | Native `PeerConnection`, `Camera2Capturer`, `JavaAudioDeviceModule`, `SurfaceViewRenderer` |
| **Signaling Server** | `org.java-websocket:Java-WebSocket` | `1.6.0` | Lightweight embedded WebSocket signaling server on Host |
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

### 3. Build Release APK (or Install from GitHub Releases)
```bash
# Download AstroCall release APK from GitHub Releases and install via ADB:
adb install -r AstroCall-release.apk

# Or build a compact arm64-v8a APK from source (or add armeabi-v7a for 32-bit devices):
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```
Output APK: `android/app/build/outputs/apk/release/app-release.apk`

### 4. Run Automated Tests & Checks
```bash
npx tsc --noEmit
npm run lint
npm test -- --watchAll=false
cd android && ./gradlew testDebugUnitTest
```

---

## Two-Device Testing Guide

1. Connect **Device A (Host)** and **Device B (Client)** to the same Wi-Fi network (or enable Mobile Hotspot on Device A and connect Device B to it). Verify the green **Wi-Fi / Hotspot Ready** banner on both devices.
2. On **Device A**, tap **Host a Room**. Note the generated **Room Code** (`AK-XXXX`), **IP Address**, and **Port**.
3. On **Device B**, tap **Join a Room**:
   - Either tap the Host card that appears under **Nearby Hosts (Android NSD)**, or
   - Enter the Host **IP**, **Port** (`8888`), and **Room Code** manually and tap **Connect to Host**.
4. Tap **Start Video Call** on **Device B** -> **Device A** shows the Incoming Call screen -> test **Decline** and **Accept**.
5. During the live call, verify:
   - Two-way video and audio + tapping PiP to swap Local/Remote views.
   - **Mute/Unmute**, **Cam On/Off**, **Flip Camera**, and **Audio Route** (`Speaker` / `Earpiece`).
   - Backgrounding & foregrounding either app.
   - Toggling Wi-Fi off briefly on Client to observe the amber **Reconnecting** banner and automatic recovery when Wi-Fi returns.
   - Ending the call from either device and verifying camera/mic resources release cleanly.
