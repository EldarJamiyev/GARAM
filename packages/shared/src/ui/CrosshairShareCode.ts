export interface ShareableCrosshairSpec {
  thickness: number;
  length: number;
  gap: number;
  outline: boolean;
  centerDot: boolean;
  dynamicSpread: boolean;
  color: string;
}

const DICT = 'ABCDEFGHJKLMNOPQRSTUVWXYZabcdefhijkmnopqrstuvwxyz23456789';
const BASE = BigInt(DICT.length); // 57

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#00ff66').replace('#', '').padEnd(6, '0');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return [
    Math.max(0, Math.min(255, r)),
    Math.max(0, Math.min(255, g)),
    Math.max(0, Math.min(255, b)),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Encodes a crosshair configuration into a 25-char CS2 Share Code (`CSGO-xxxxx-xxxxx-xxxxx-xxxxx-xxxxx`)
 * with an 8-bit XOR/sum integrity byte.
 */
export function encodeCrosshairShareCode(spec: ShareableCrosshairSpec): string {
  const bytes = new Uint8Array(18);
  bytes[0] = 0x01; // Version
  bytes[1] = Math.max(0, Math.min(255, Math.round(spec.thickness * 10)));
  bytes[2] = Math.max(0, Math.min(255, Math.round(spec.length * 10)));
  bytes[3] = Math.max(0, Math.min(255, Math.round((spec.gap + 12) * 10)));
  bytes[4] =
    (spec.outline ? 1 : 0) |
    (spec.centerDot ? 2 : 0) |
    (spec.dynamicSpread ? 4 : 0);
  const [r, g, b] = hexToRgb(spec.color);
  bytes[5] = r;
  bytes[6] = g;
  bytes[7] = b;
  // Deterministic salt/padding bytes for full 18-byte CS2 25-character base-57 frame
  for (let i = 8; i < 17; i++) {
    bytes[i] = (bytes[i - 7] * 31 + i * 17) & 0xff;
  }
  let checksum = 0x5a;
  for (let i = 0; i < 17; i++) {
    checksum = (checksum + bytes[i] + ((bytes[i] << 1) & 0xff)) & 0xff;
  }
  bytes[17] = checksum;

  let acc = 0n;
  for (let i = 0; i < 18; i++) {
    acc = (acc << 8n) | BigInt(bytes[i]);
  }

  let chars = '';
  for (let i = 0; i < 25; i++) {
    const rem = Number(acc % BASE);
    acc /= BASE;
    chars += DICT[rem];
  }

  return `CSGO-${chars.slice(0, 5)}-${chars.slice(5, 10)}-${chars.slice(10, 15)}-${chars.slice(15, 20)}-${chars.slice(20, 25)}`;
}

export function decodeCrosshairShareCode(code: string): ShareableCrosshairSpec | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim();
  if (!/^CSGO(-[A-HJ-NP-Za-km-z2-9]{5}){5}$/.test(trimmed)) return null;
  const rawChars = trimmed.slice(5).replace(/-/g, '');
  if (rawChars.length !== 25) return null;

  let acc = 0n;
  for (let i = 24; i >= 0; i--) {
    const idx = DICT.indexOf(rawChars[i]);
    if (idx < 0) return null;
    acc = acc * BASE + BigInt(idx);
  }

  const bytes = new Uint8Array(18);
  for (let i = 17; i >= 0; i--) {
    bytes[i] = Number(acc & 0xffn);
    acc >>= 8n;
  }

  if (bytes[0] !== 0x01) return null;
  let checksum = 0x5a;
  for (let i = 0; i < 17; i++) {
    checksum = (checksum + bytes[i] + ((bytes[i] << 1) & 0xff)) & 0xff;
  }
  if (bytes[17] !== checksum) return null;

  const flags = bytes[4];
  return {
    thickness: Number((bytes[1] / 10).toFixed(1)),
    length: Number((bytes[2] / 10).toFixed(1)),
    gap: Number((bytes[3] / 10 - 12).toFixed(1)),
    outline: (flags & 1) !== 0,
    centerDot: (flags & 2) !== 0,
    dynamicSpread: (flags & 4) !== 0,
    color: rgbToHex(bytes[5], bytes[6], bytes[7]),
  };
}
