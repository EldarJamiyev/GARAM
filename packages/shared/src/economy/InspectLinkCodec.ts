import {
  ProtobufReader,
  ProtobufWriter,
  UrlAnalyzer,
  decodeMaskedFromAnalyzed,
  type EconItem,
  type Sticker,
} from '@garam/vendor-cs2-inspect';

export { ProtobufReader, ProtobufWriter, UrlAnalyzer, decodeMaskedFromAnalyzed };
export type { EconItem, Sticker };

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

const urlAnalyzer = new UrlAnalyzer();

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
  const paintindex = Math.max(0, Math.floor(spec.paintindex));
  const paintseed = Math.max(0, Math.min(1000, Math.floor(spec.paintseed ?? 1)));
  const paintwear = Math.max(0.0001, Math.min(0.9999, spec.paintwear ?? 0.01));

  const econItem: EconItem = {
    defindex,
    paintindex,
    paintseed,
    paintwear,
    ...(spec.rarity !== undefined ? { rarity: spec.rarity } : {}),
    ...(spec.quality !== undefined ? { quality: spec.quality } : {}),
    ...(spec.statTrak
      ? {
          killeaterscoretype: 0,
          killeatervalue: Math.max(0, Math.floor(spec.statTrakKills ?? 0)),
        }
      : {}),
    ...(spec.customName && spec.customName.trim().length > 0
      ? { customnames: [spec.customName.trim().slice(0, 20)] }
      : {}),
    ...(spec.stickers && spec.stickers.length > 0
      ? {
          stickers: spec.stickers.slice(0, 5).map((s): Sticker => ({
            slot: s.slot,
            sticker_id: s.stickerId,
            wear: s.wear ?? 0,
            ...(s.scale !== undefined ? { scale: s.scale } : {}),
            ...(s.rotation !== undefined ? { rotation: s.rotation } : {}),
            ...(s.offsetX !== undefined ? { offset_x: s.offsetX } : {}),
            ...(s.offsetY !== undefined ? { offset_y: s.offsetY } : {}),
          })),
        }
      : {}),
    ...(spec.keychains && spec.keychains.length > 0
      ? {
          keychains: spec.keychains.slice(0, 2).map((kc): Sticker => ({
            slot: kc.slot,
            sticker_id: kc.charmId,
            ...(kc.pattern !== undefined ? { pattern: kc.pattern } : {}),
          })),
        }
      : {}),
  };

  return ProtobufWriter.createInspectUrl(econItem);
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
        stickers.push({
          slot,
          stickerId: Math.floor(parts[i]),
          wear: Math.max(0, Math.min(1, parts[i + 1])),
        });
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

  try {
    const analyzed = urlAnalyzer.analyzeInspectUrl(input);
    const decodedItem = decodeMaskedFromAnalyzed(analyzed);
    const defindex = Number(decodedItem.defindex ?? 7);
    const rawCustomName = decodedItem.customname ?? decodedItem.customnames?.[0];

    const stickers: InspectStickerSpec[] = (decodedItem.stickers ?? []).map((s) => ({
      slot: s.slot,
      stickerId: s.sticker_id,
      wear: s.wear ?? 0,
      ...(s.scale !== undefined ? { scale: s.scale } : {}),
      ...(s.rotation !== undefined ? { rotation: s.rotation } : {}),
      ...(s.offset_x !== undefined ? { offsetX: s.offset_x } : {}),
      ...(s.offset_y !== undefined ? { offsetY: s.offset_y } : {}),
    }));

    const keychains: InspectKeychainSpec[] = (decodedItem.keychains ?? []).map((kc) => ({
      slot: kc.slot,
      charmId: kc.sticker_id,
      ...(kc.pattern !== undefined ? { pattern: kc.pattern } : {}),
    }));

    return {
      defindex,
      weaponId: DEFINDEX_TO_WEAPON_ID[defindex] ?? 'garam-47',
      paintindex: Number(decodedItem.paintindex ?? 0),
      paintseed: decodedItem.paintseed ?? 1,
      paintwear: Number.isFinite(decodedItem.paintwear)
        ? Math.max(0, Math.min(1, decodedItem.paintwear))
        : 0.01,
      rarity: Number(decodedItem.rarity ?? 0),
      quality: decodedItem.quality ?? 0,
      statTrak:
        decodedItem.killeaterscoretype !== undefined ||
        decodedItem.killeatervalue !== undefined,
      statTrakKills: decodedItem.killeatervalue ?? 0,
      ...(rawCustomName ? { customName: rawCustomName } : {}),
      stickers,
      keychains,
    };
  } catch {
    return null;
  }
}
