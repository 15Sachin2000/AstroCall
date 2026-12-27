# Known Limitations & Local Network Connectivity Notes

## 1. Local Host ICE Candidates Only (No STUN / TURN)
By design (zero external infrastructure), `PeerConnection` is configured with `iceServers = emptyList()`, meaning WebRTC gathers **local host ICE candidates** only:
- **Same Subnet Required**: Both devices must have direct L3 IP reachability over the same local Wi-Fi network or Mobile Hotspot. Calls across separate networks, cellular-to-Wi-Fi, or symmetric NATs are intentionally unsupported without a STUN/TURN server.
- **Public / Corporate / Hotel Wi-Fi (AP Isolation)**: Routers configured with **Client Isolation / AP Isolation** drop peer-to-peer packets between connected stations even when both appear on the same subnet. In those environments, Host signaling or ICE media connectivity will fail unless devices use a personal Mobile Hotspot or an unisolated router.

## 2. Android NSD (mDNS) Constraints on Mobile Hotspots
- Several Android OEMs and hotspot drivers restrict or fail to forward UDP multicast packets (`224.0.0.251:5353`) between the hotspot-hosting phone (`192.168.43.1` / `192.168.x.1`) and connected clients.
- **Mitigation**: AstroCall displays the Host's exact IPv4 address, bound port, and unambiguous `AK-XXXX` Room Code on screen so the Client can connect manually whenever mDNS discovery does not populate automatically.

## 3. Active VPN Interference
- If either device runs an active VPN (e.g., WireGuard, Tailscale, Cloudflare WARP), LAN routing or subnet resolution may bypass the local Wi-Fi interface.
- **Mitigation**: `NetworkUtils` detects active `TRANSPORT_VPN` capabilities and surfaces a non-blocking warning banner advising the user to pause the VPN for local calls.

## 4. Background Camera Restrictions on Android 11+
- While `CallForegroundService` preserves active microphone audio and signaling when backgrounded, certain OEM battery savers or OS privacy policies may pause camera frame production when the app leaves the foreground and resume once brought back to foreground.

## 5. Android Emulator Limitations
- Standard Android Emulators operate behind isolated per-instance virtual NAT routers (`10.0.2.15`), preventing direct LAN mDNS multicast and host-to-host ICE packet routing between two emulators. Full two-way WebRTC video/audio call verification requires two physical Android devices on the same Wi-Fi network or Mobile Hotspot.

## 6. Unencrypted Local Signaling (`ws://`) & NSD Room Code Discovery
- Signaling traffic between Client and Host uses unencrypted `ws://` WebSocket frames over the local Wi-Fi/Hotspot LAN (while WebRTC media streams remain DTLS-SRTP encrypted). Android `network_security_config.xml` enables `<base-config cleartextTrafficPermitted="true">` because Android `<domain-config>` rules match DNS hostnames only, whereas Host devices bind dynamic local IPv4 addresses (`192.168.x.x` / `10.x.x.x`). Treat local signaling as unencrypted LAN traffic.
- Android NSD advertises the `roomId` (`AK-XXXX`) inside TXT records so one-tap nearby discovery works automatically without typing the code. This means `roomId` guards against accidental joins and provides manual entry verification, rather than strong cryptographic access control on a shared network.

## 7. Android 17 Local Network Permission & Test Signing Key
- `android/build.gradle` sets `targetSdkVersion = 36` (`compileSdkVersion = 37`) so devices running Android 17 do not block local LAN TCP/UDP signaling and ICE traffic due to Android 17's `ACCESS_LOCAL_NETWORK` enforcement. Future SDK 37 targeting should declare and request `android.permission.ACCESS_LOCAL_NETWORK`.
- The preview release APK is signed with `debug.keystore` (`signingConfigs.debug`). Production store distribution requires a dedicated release keystore and Play App Signing.

## 8. Device Testing & Two-Device Screen Recording
- Automated checks (`tsc`, `eslint`, `15` Jest unit tests, `10` Kotlin JVM tests) pass cleanly. End-to-end live two-device calling (`Host` and `Client` roles, NSD discovery + manual join, decline, background incoming notification + accept, two-way media controls, mid-call 25s Wi-Fi drop/reconnect, clean end, and room close) has been verified on **Google Pixel 7 (Android 17)** + **Realme RMX3851** over local Wi-Fi, with the synchronized recording attached to Release `v1.0.8` (`AstroCall-two-device-demo.mp4`).
