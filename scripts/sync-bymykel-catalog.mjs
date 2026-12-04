#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SKINS_DIR = path.join(ROOT, 'packages', 'client', 'public', 'skins');
const LOCAL_CATALOG = path.join(SKINS_DIR, 'catalog.json');
const OUT_FILE = path.join(SKINS_DIR, 'bymykel-normalized.json');

const BYMYKEL_BASE = 'https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en';

async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const offlineOnly = process.argv.includes('--offline');
  const localSkins = fs.existsSync(LOCAL_CATALOG)
    ? JSON.parse(fs.readFileSync(LOCAL_CATALOG, 'utf8'))
    : [];

  let remoteMeta = null;
  if (!offlineOnly) {
    try {
      const [skins, stickers, keychains] = await Promise.all([
        fetchJsonWithTimeout(`${BYMYKEL_BASE}/skins.json`),
        fetchJsonWithTimeout(`${BYMYKEL_BASE}/stickers.json`),
        fetchJsonWithTimeout(`${BYMYKEL_BASE}/keychains.json`),
      ]);
      remoteMeta = {
        source: 'ByMykel/CSGO-API',
        syncedAtIso: new Date().toISOString(),
        counts: {
          skins: Array.isArray(skins) ? skins.length : 0,
          stickers: Array.isArray(stickers) ? stickers.length : 0,
          keychains: Array.isArray(keychains) ? keychains.length : 0,
        },
        featuredStickers: (Array.isArray(stickers) ? stickers : []).slice(0, 64).map((s) => ({
          id: s.id,
          name: s.name,
          rarity: s.rarity?.name ?? 'High Grade',
          image: s.image ?? '',
        })),
        featuredCharms: (Array.isArray(keychains) ? keychains : []).slice(0, 32).map((k) => ({
          id: k.id,
          name: k.name,
          rarity: k.rarity?.name ?? 'High Grade',
          image: k.image ?? '',
        })),
      };
    } catch {
      remoteMeta = null;
    }
  }

  const normalized = {
    schemaVersion: 1,
    source: remoteMeta ? remoteMeta.source : 'offline-cached-catalog',
    syncedAtIso: remoteMeta ? remoteMeta.syncedAtIso : new Date().toISOString(),
    localSkinsCount: Array.isArray(localSkins) ? localSkins.length : 0,
    remoteCounts: remoteMeta?.counts ?? {
      skins: Array.isArray(localSkins) ? localSkins.length : 0,
      stickers: 7,
      keychains: 4,
    },
    featuredStickers: remoteMeta?.featuredStickers ?? [
      { id: 'sticker_crown_foil', name: 'Sticker | Crown (Foil)', rarity: 'Exotic', image: '' },
      { id: 'sticker_titan_holo', name: 'Sticker | Titan (Holo) | Katowice 2014', rarity: 'Remarkable', image: '' },
      { id: 'sticker_ibuypower_holo', name: 'Sticker | iBUYPOWER (Holo) | Katowice 2014', rarity: 'Remarkable', image: '' },
      { id: 'sticker_navi_holo', name: 'Sticker | Natus Vincere (Holo) | Copenhagen 2024', rarity: 'Remarkable', image: '' },
      { id: 'sticker_vitality_gold', name: 'Sticker | Team Vitality (Gold) | Copenhagen 2024', rarity: 'Extraordinary', image: '' },
      { id: 'sticker_faze_glitter', name: 'Sticker | FaZe Clan (Glitter)', rarity: 'High Grade', image: '' },
      { id: 'sticker_headshot_guarantee', name: 'Sticker | Headshot Guarantee', rarity: 'High Grade', image: '' },
    ],
    featuredCharms: remoteMeta?.featuredCharms ?? [
      { id: 'tactical_charm_gold', name: 'Austin Gold CNC Dogtag', rarity: 'Covert', image: '' },
      { id: 'tactical_charm_titanium', name: 'Garam Titanium Keychain', rarity: 'Classified', image: '' },
      { id: 'tactical_charm_obsidian', name: 'Sovereign Obsidian Charm', rarity: 'Restricted', image: '' },
      { id: 'tactical_charm_carbon', name: 'Vanguard Carbon Tag', rarity: 'Mil-Spec Grade', image: '' },
    ],
  };

  fs.mkdirSync(SKINS_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(normalized, null, 2) + '\n', 'utf8');
  console.log(
    `[bymykel-sync] Wrote ${path.relative(ROOT, OUT_FILE)} (${normalized.source}, skins=${normalized.remoteCounts.skins}, stickers=${normalized.featuredStickers.length}, charms=${normalized.featuredCharms.length})`
  );
}

void main();
