export interface InspectStickerSpec {
  slot: number;
  stickerId: number;
  wear: number;
  scale?: number;
  rotation?: number;
  offsetX?: number;
  offsetY?: number;
}

export interface InspectKeychainSpec {
  slot: number;
  charmId: number;
  pattern?: number;
}

export interface DecodedInspectItem {
  defindex: number;
  weaponId: string;
  paintindex: number;
  paintseed: number;
  paintwear: number;
  rarity: number;
  quality: number;
  statTrak: boolean;
  statTrakKills: number;
  customName?: string;
  stickers: InspectStickerSpec[];
  keychains: InspectKeychainSpec[];
}

export const DEFINDEX_TO_WEAPON_ID: Readonly<Record<number, string>> = {
  1: 'desert-eagle',
  2: 'dual-elites',
  3: 'fiveseven',
  4: 'glock-18',
  7: 'garam-47',
  8: 'aug',
  9: 'sovereign-awp',
  10: 'clarion-famas',
  11: 'g3sg1',
  13: 'defender-galil',
  14: 'm249',
  16: 'm4a4',
  17: 'mac10',
  19: 'p90',
  23: 'mp5-navy',
  24: 'ump45',
  25: 'xm1014',
  26: 'pp-bizon',
  27: 'mag7',
  28: 'negev',
  29: 'sawedoff',
  30: 'tec9',
  31: 'zeus-x27',
  32: 'p2000',
  33: 'mp7',
  34: 'mp9',
  35: 'leone-m3',
  36: 'p250',
  38: 'scar20',
  39: 'sg553',
  40: 'schmidt-scout',
  60: 'vanguard-m4',
  61: 'usp-s',
  63: 'cz75a',
  64: 'r8-revolver',
  507: 'garam-karambit',
};

export const WEAPON_ID_TO_DEFINDEX: Readonly<Record<string, number>> = Object.fromEntries(
  Object.entries(DEFINDEX_TO_WEAPON_ID).map(([k, v]) => [v, Number(k)])
);

function float32ToUint32Bits(val: number): number {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, val, true);
  return new DataView(buf).getUint32(0, true);
}

function uint32BitsToFloat32(bits: number): number {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setUint32(0, bits >>> 0, true);
  return new DataView(buf).getFloat32(0, true);
}

function crc32Bytes(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

class ProtoWriter {
  private buf: number[] = [];

  public writeVarint(value: number | bigint): void {
    let v = typeof value === 'bigint' ? value : BigInt(value >>> 0);
    while (v >= 0x80n) {
      this.buf.push(Number((v & 0x7fn) | 0x80n));
      v >>= 7n;
    }
    this.buf.push(Number(v));
  }

  public writeTag(fieldNumber: number, wireType: number): void {
    this.writeVarint((fieldNumber << 3) | wireType);
  }

  public writeUint32Field(fieldNumber: number, value: number): void {
    this.writeTag(fieldNumber, 0);
    this.writeVarint(value >>> 0);
  }

  public writeFloat32Field(fieldNumber: number, value: number): void {
    this.writeTag(fieldNumber, 5);
    const bits = float32ToUint32Bits(value);
    this.buf.push(bits & 0xff, (bits >>> 8) & 0xff, (bits >>> 16) & 0xff, (bits >>> 24) & 0xff);
  }

  public writeStringField(fieldNumber: number, value: string): void {
    const encoded = new TextEncoder().encode(value);
    this.writeTag(fieldNumber, 2);
    this.writeVarint(encoded.length);
    for (let i = 0; i < encoded.length; i++) this.buf.push(encoded[i]);
  }

  public writeBytesField(fieldNumber: number, bytes: Uint8Array): void {
    this.writeTag(fieldNumber, 2);
    this.writeVarint(bytes.length);
    for (let i = 0; i < bytes.length; i++) this.buf.push(bytes[i]);
  }

  public finish(): Uint8Array {
    return Uint8Array.from(this.buf);
  }
}

function readVarint(bytes: Uint8Array, offset: number): { value: number; next: number } {
  let result = 0n;
  let shift = 0n;
  let pos = offset;
  while (pos < bytes.length && pos < offset + 10) {
    const b = bytes[pos++];
    result |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7n;
  }
  return { value: Number(result & 0xffffffffn), next: pos };
}

function decodeStickerBytes(bytes: Uint8Array): InspectStickerSpec {
  let slot = 0;
  let stickerId = 0;
  let wear = 0;
  let scale: number | undefined;
  let rotation: number | undefined;
  let offsetX: number | undefined;
  let offsetY: number | undefined;
  let pos = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  while (pos < bytes.length) {
    const tag = readVarint(bytes, pos);
    pos = tag.next;
    const field = tag.value >>> 3;
    const wire = tag.value & 7;
    if (wire === 0) {
      const v = readVarint(bytes, pos);
      pos = v.next;
      if (field === 1) slot = v.value;
      else if (field === 2) stickerId = v.value;
    } else if (wire === 5 && pos + 4 <= bytes.length) {
      const f = view.getFloat32(pos, true);
      pos += 4;
      if (field === 3) wear = f;
      else if (field === 4) scale = f;
      else if (field === 5) rotation = f;
      else if (field === 8) offsetX = f;
      else if (field === 9) offsetY = f;
    } else if (wire === 2) {
      const len = readVarint(bytes, pos);
      pos = Math.min(bytes.length, len.next + len.value);
    } else {
      break;
    }
  }
  return {
    slot,
    stickerId,
    wear,
    ...(scale !== undefined ? { scale } : {}),
    ...(rotation !== undefined ? { rotation } : {}),
    ...(offsetX !== undefined ? { offsetX } : {}),
    ...(offsetY !== undefined ? { offsetY } : {}),
  };
}

function decodeKeychainBytes(bytes: Uint8Array): InspectKeychainSpec {
  let slot = 0;
  let charmId = 0;
  let pattern: number | undefined;
  let pos = 0;
  while (pos < bytes.length) {
    const tag = readVarint(bytes, pos);
    pos = tag.next;
    const field = tag.value >>> 3;
    const wire = tag.value & 7;
    if (wire === 0) {
      const v = readVarint(bytes, pos);
      pos = v.next;
      if (field === 1) slot = v.value;
      else if (field === 2) charmId = v.value;
      else if (field === 7) pattern = v.value;
    } else if (wire === 5 && pos + 4 <= bytes.length) {
      pos += 4;
    } else if (wire === 2) {
      const len = readVarint(bytes, pos);
      pos = Math.min(bytes.length, len.next + len.value);
    } else {
      break;
    }
  }
  return { slot, charmId, ...(pattern !== undefined ? { pattern } : {}) };
}

export function encodeCs2InspectLink(spec: {
  weaponId?: string;
  defindex?: number;
  paintindex: number;
  paintseed?: number;
  paintwear?: number;
  rarity?: number;
  quality?: number;
  statTrak?: boolean;
  statTrakKills?: number;
  customName?: string;
  stickers?: ReadonlyArray<InspectStickerSpec>;
  keychains?: ReadonlyArray<InspectKeychainSpec>;
}): string {
  const defindex =
    spec.defindex ?? (spec.weaponId ? WEAPON_ID_TO_DEFINDEX[spec.weaponId] : undefined) ?? 7;
  const w = new ProtoWriter();
  w.writeUint32Field(3, defindex);
  w.writeUint32Field(4, Math.max(0, Math.floor(spec.paintindex)));
  if (spec.rarity !== undefined) w.writeUint32Field(5, spec.rarity);
  if (spec.quality !== undefined) w.writeUint32Field(6, spec.quality);
  const clampedWear = Math.max(0.0001, Math.min(0.9999, spec.paintwear ?? 0.01));
  w.writeUint32Field(7, float32ToUint32Bits(clampedWear));
  w.writeUint32Field(8, Math.max(0, Math.min(1000, Math.floor(spec.paintseed ?? 1))));

  if (spec.statTrak) {
    w.writeUint32Field(9, 0);
    w.writeUint32Field(10, Math.max(0, Math.floor(spec.statTrakKills ?? 0)));
  }
  if (spec.customName && spec.customName.trim().length > 0) {
    w.writeStringField(11, spec.customName.trim().slice(0, 20));
  }
  if (spec.stickers) {
    for (const s of spec.stickers.slice(0, 5)) {
      const sw = new ProtoWriter();
      sw.writeUint32Field(1, s.slot);
      sw.writeUint32Field(2, s.stickerId);
      sw.writeFloat32Field(3, s.wear ?? 0);
      if (s.scale !== undefined) sw.writeFloat32Field(4, s.scale);
      if (s.rotation !== undefined) sw.writeFloat32Field(5, s.rotation);
      if (s.offsetX !== undefined) sw.writeFloat32Field(8, s.offsetX);
      if (s.offsetY !== undefined) sw.writeFloat32Field(9, s.offsetY);
      w.writeBytesField(12, sw.finish());
    }
  }
  if (spec.keychains) {
    for (const kc of spec.keychains.slice(0, 2)) {
      const kw = new ProtoWriter();
      kw.writeUint32Field(1, kc.slot);
      kw.writeUint32Field(2, kc.charmId);
      if (kc.pattern !== undefined) kw.writeUint32Field(7, kc.pattern);
      w.writeBytesField(21, kw.finish());
    }
  }

  const proto = w.finish();
  const payload = new Uint8Array(1 + proto.length + 4);
  payload[0] = 0x00;
  payload.set(proto, 1);
  const crc = crc32Bytes(payload.subarray(0, 1 + proto.length));
  const xored = (crc & 0xffff) ^ (proto.length * crc);
  new DataView(payload.buffer).setUint32(1 + proto.length, xored >>> 0, false);

  const hex = Array.from(payload, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `steam://rungame/730/76561202255233023/+csgo_econ_action_preview%20${hex}`;
}

export function decodeCs2InspectLink(rawInput: string): DecodedInspectItem | null {
  const input = rawInput.trim();
  if (!input) return null;

  // Support `!gen <defindex> <paintindex> <seed> <wear> [stickerId wear ...]` craft server syntax
  if (/^!gen\s+/i.test(input)) {
    const parts = input.split(/\s+/).slice(1).map((x) => Number(x));
    if (parts.length < 2 || parts.some((n) => Number.isNaN(n))) return null;
    const defindex = Math.floor(parts[0]);
    const paintindex = Math.floor(parts[1]);
    const paintseed = parts[2] !== undefined ? Math.floor(parts[2]) : 1;
    const paintwear = parts[3] !== undefined ? Math.max(0, Math.min(1, parts[3])) : 0.01;
    const stickers: InspectStickerSpec[] = [];
    for (let i = 4, slot = 0; i + 1 < parts.length && slot < 5; i += 2, slot++) {
      if (parts[i] > 0) {
        stickers.push({ slot, stickerId: Math.floor(parts[i]), wear: Math.max(0, Math.min(1, parts[i + 1])) });
      }
    }
    return {
      defindex,
      weaponId: DEFINDEX_TO_WEAPON_ID[defindex] ?? 'garam-47',
      paintindex,
      paintseed,
      paintwear,
      rarity: 4,
      quality: 4,
      statTrak: false,
      statTrakKills: 0,
      stickers,
      keychains: [],
    };
  }

  const match = input.match(/csgo_econ_action_preview(?:%20|\s)+([0-9A-Fa-f]+)$/i) ??
    input.match(/^([0-9A-Fa-f]{12,})$/);
  if (!match) return null;

  const hexStr = match[1];
  if (hexStr.length < 12 || hexStr.length % 2 !== 0) return null;
  const rawBytes = new Uint8Array(hexStr.length / 2);
  for (let i = 0; i < rawBytes.length; i++) {
    rawBytes[i] = parseInt(hexStr.slice(i * 2, i * 2 + 2), 16);
  }

  // Strip Valve masked frame header byte (0x00) and trailing 4-byte checksum if masked
  const protoBytes =
    rawBytes[0] === 0x00 && rawBytes.length > 6
      ? rawBytes.subarray(1, rawBytes.length - 4)
      : rawBytes;

  let defindex = 7;
  let paintindex = 0;
  let rarity = 0;
  let quality = 0;
  let paintwear = 0.01;
  let paintseed = 1;
  let statTrak = false;
  let statTrakKills = 0;
  let customName: string | undefined;
  const stickers: InspectStickerSpec[] = [];
  const keychains: InspectKeychainSpec[] = [];

  let pos = 0;
  while (pos < protoBytes.length) {
    const tag = readVarint(protoBytes, pos);
    pos = tag.next;
    const field = tag.value >>> 3;
    const wire = tag.value & 7;

    if (wire === 0) {
      const val = readVarint(protoBytes, pos);
      pos = val.next;
      if (field === 3) defindex = val.value;
      else if (field === 4) paintindex = val.value;
      else if (field === 5) rarity = val.value;
      else if (field === 6) quality = val.value;
      else if (field === 7) paintwear = uint32BitsToFloat32(val.value);
      else if (field === 8) paintseed = val.value;
      else if (field === 9) statTrak = true;
      else if (field === 10) {
        statTrak = true;
        statTrakKills = val.value;
      }
    } else if (wire === 2) {
      const len = readVarint(protoBytes, pos);
      pos = len.next;
      const end = Math.min(protoBytes.length, pos + len.value);
      const slice = protoBytes.subarray(pos, end);
      pos = end;
      if (field === 11) {
        customName = new TextDecoder().decode(slice).slice(0, 20);
      } else if (field === 12) {
        stickers.push(decodeStickerBytes(slice));
      } else if (field === 21 || field === 19) {
        keychains.push(decodeKeychainBytes(slice));
      }
    } else if (wire === 5 && pos + 4 <= protoBytes.length) {
      pos += 4;
    } else {
      break;
    }
  }

  return {
    defindex,
    weaponId: DEFINDEX_TO_WEAPON_ID[defindex] ?? 'garam-47',
    paintindex,
    paintseed,
    paintwear: Number.isFinite(paintwear) ? Math.max(0, Math.min(1, paintwear)) : 0.01,
    rarity,
    quality,
    statTrak,
    statTrakKills,
    ...(customName ? { customName } : {}),
    stickers,
    keychains,
  };
}
