import {
  decodeCrosshairShareCode as decodeRawCrosshairShareCode,
  encodeCrosshair,
  crosshairToConVars,
  encodeMatch,
  decodeMatchShareCode,
  InvalidShareCode,
  InvalidCrosshairShareCode,
  type Crosshair,
  type CrosshairV1,
  type CrosshairLegacyV1,
  type CrosshairLegacyV3,
  type CrosshairLegacyV4,
  type CrosshairFormat,
  type CrosshairLegacyFormat,
  type CrosshairCs2Format,
  type MatchInformation,
} from 'csgo-sharecode';

export {
  decodeRawCrosshairShareCode,
  encodeCrosshair,
  crosshairToConVars,
  encodeMatch,
  decodeMatchShareCode,
  InvalidShareCode,
  InvalidCrosshairShareCode,
};

export type {
  Crosshair,
  CrosshairV1,
  CrosshairLegacyV1,
  CrosshairLegacyV3,
  CrosshairLegacyV4,
  CrosshairFormat,
  CrosshairLegacyFormat,
  CrosshairCs2Format,
  MatchInformation,
};

export interface ShareableCrosshairSpec {
  thickness: number;
  length: number;
  gap: number;
  outline: boolean;
  centerDot: boolean;
  dynamicSpread: boolean;
  color: string;
}

function clampValue(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#00ff66').replace('#', '').padEnd(6, '0');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return [clampValue(r, 0, 255), clampValue(g, 0, 255), clampValue(b, 0, 255)];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => clampValue(Math.round(v), 0, 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

function specToLegacyV1(spec: ShareableCrosshairSpec): CrosshairLegacyV1 {
  const [red, green, blue] = hexToRgb(spec.color);
  const thickness = Math.round(clampValue(spec.thickness, 0, 25.5) * 10) / 10;
  const length = Math.round(clampValue(spec.length, 0, 25.5) * 10) / 10;
  const gap = Math.round(clampValue(spec.gap, -12.8, 12.7) * 10) / 10;

  return {
    format: 'legacy-v1',
    gap,
    outline: spec.outline ? 1 : 0,
    red,
    green,
    blue,
    alpha: 255,
    splitDistance: 7,
    followRecoil: false,
    fixedCrosshairGap: 0,
    color: 5,
    outlineEnabled: spec.outline,
    innerSplitAlpha: 1,
    outerSplitAlpha: 0.5,
    splitSizeRatio: 0.3,
    thickness,
    centerDotEnabled: spec.centerDot,
    deployedWeaponGapEnabled: false,
    alphaEnabled: true,
    tStyleEnabled: false,
    style: spec.dynamicSpread ? 2 : 4,
    length,
  };
}

/**
 * Encodes a GARAM crosshair configuration into a Valve CS:GO/CS2 Share Code
 * (`CSGO-xxxxx-xxxxx-xxxxx-xxxxx-xxxxx`) using `csgo-sharecode`.
 */
export function encodeCrosshairShareCode(spec: ShareableCrosshairSpec): string {
  return encodeCrosshair(specToLegacyV1(spec));
}

/**
 * Decodes either a `CSGO-...` or CS2 `CS...` crosshair share code using `csgo-sharecode`
 * and maps it into GARAM's `ShareableCrosshairSpec`. Returns `null` if invalid or tampered.
 */
export function decodeCrosshairShareCode(code: string): ShareableCrosshairSpec | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim();
  if (!trimmed) return null;

  try {
    const raw = decodeRawCrosshairShareCode(trimmed);
    const outline =
      raw.format === 'legacy-v1' || raw.format === 'legacy-v3'
        ? raw.outlineEnabled
        : raw.outlineMode > 0;
    const dynamicSpread = raw.style !== 4 && raw.style !== 1;

    return {
      thickness: Number(raw.thickness.toFixed(1)),
      length: Number(raw.length.toFixed(1)),
      gap: Number(raw.gap.toFixed(1)),
      outline,
      centerDot: raw.centerDotEnabled,
      dynamicSpread,
      color: rgbToHex(raw.red, raw.green, raw.blue),
    };
  } catch {
    return null;
  }
}

/**
 * Converts a GARAM crosshair specification into Counter-Strike console commands (`cl_crosshair*`).
 */
export function crosshairSpecToConVars(spec: ShareableCrosshairSpec): string {
  return crosshairToConVars(specToLegacyV1(spec));
}
