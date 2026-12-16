export const LATEST_APK_DOWNLOAD_URL =
  'https://github.com/15Sachin2000/AstroCall/releases/latest';

export const PUBLIC_INVITE_BASE_URL =
  'https://15sachin2000.github.io/AstroCall/join/';

export interface DeepLinkInvite {
  ip: string;
  port: number;
  roomId: string;
  hostName: string;
}

export type ParsedDeepLinkResult =
  | { valid: true; invite: DeepLinkInvite }
  | { valid: false; partial: Partial<DeepLinkInvite>; error: string };

function isValidIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every(part => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    return n >= 0 && n <= 255;
  });
}

function parseQueryParams(query: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!query) return out;
  for (const pair of query.split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const rawKey = eq >= 0 ? pair.slice(0, eq) : pair;
    const rawVal = eq >= 0 ? pair.slice(eq + 1) : '';
    try {
      const key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
      const val = decodeURIComponent(rawVal.replace(/\+/g, ' '));
      out[key] = val;
    } catch {
      out[rawKey] = rawVal;
    }
  }
  return out;
}

function buildQueryString(invite: DeepLinkInvite): string {
  const params = [
    `ip=${encodeURIComponent(invite.ip.trim())}`,
    `port=${encodeURIComponent(String(invite.port || 8888))}`,
    `room=${encodeURIComponent(invite.roomId.trim().toUpperCase())}`,
  ];
  if (invite.hostName.trim()) {
    params.push(`host=${encodeURIComponent(invite.hostName.trim())}`);
  }
  return params.join('&');
}

export function buildJoinDeepLink(invite: DeepLinkInvite): string {
  return `astrocall://join?${buildQueryString(invite)}`;
}

export function buildShareInviteUrl(invite: DeepLinkInvite): string {
  return `${PUBLIC_INVITE_BASE_URL}?${buildQueryString(invite)}`;
}

export function buildShareInviteMessage(invite: DeepLinkInvite): string {
  const link = buildShareInviteUrl(invite);
  return [
    'Join my AstroCall video call!',
    '',
    'Tap to join (or install the app):',
    link,
    '',
    'Or enter manually on the same Wi-Fi / Hotspot:',
    `Wi-Fi Address: ${invite.ip}`,
    `Port: ${invite.port}`,
    `Room Code: ${invite.roomId}`,
  ].join('\n');
}

export function parseJoinDeepLink(rawUrl: string): ParsedDeepLinkResult | null {
  const trimmed = (rawUrl || '').trim();
  const isAstroScheme = /^astrocall:\/\/join(?:[/?#]|$)/i.test(trimmed);
  const isHttpJoin = /^https?:\/\/[^/]+\/(?:[^?#]*\/)?join\/?(?:[?#]|$)/i.test(trimmed);
  if (!isAstroScheme && !isHttpJoin) {
    return null;
  }

  const qIdx = trimmed.indexOf('?');
  const hashIdx = trimmed.indexOf('#');
  const query =
    qIdx >= 0
      ? trimmed.slice(qIdx + 1, hashIdx > qIdx ? hashIdx : undefined)
      : '';
  const params = parseQueryParams(query);

  const ip = (params.ip || '').trim();
  const portRaw = Number.parseInt((params.port || '8888').trim(), 10);
  const port = Number.isFinite(portRaw) && portRaw >= 1024 && portRaw <= 65535 ? portRaw : 8888;
  const roomId = (params.room || params.roomId || '').trim().toUpperCase();
  const hostName = (params.host || params.hostName || params.name || '').trim();

  if (!isValidIpv4(ip) || !roomId) {
    return {
      valid: false,
      partial: {
        ip: isValidIpv4(ip) ? ip : '',
        port,
        roomId,
        hostName,
      },
      error: 'Invite link is incomplete — please check the Wi-Fi address and Room Code.',
    };
  }

  return {
    valid: true,
    invite: {
      ip,
      port,
      roomId,
      hostName: hostName || ip,
    },
  };
}
