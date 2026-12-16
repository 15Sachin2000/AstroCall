# Known Limitations & Local Network Connectivity Notes

## 1. Local Host ICE Candidates Only (No STUN / TURN)
Per assignment requirements, `PeerConnection` is configured with `iceServers = emptyList()`, meaning WebRTC gathers **local host ICE candidates** only:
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
