/** Maps enabled in the GARAM game picker and accepted by the game protocol. */
export const MAPS = {
  dust2: { name: "Dust II", ready: true },
  mirage: { name: "Mirage", ready: true },
  assault: { name: "Assault", ready: true },
  italy: { name: "Italy", ready: true },
  office: { name: "Office", ready: true },
} as const;

export type MapId = keyof typeof MAPS;
export const MAP_IDS: readonly MapId[] = Object.freeze(
  (Object.keys(MAPS) as MapId[]).filter((id) => MAPS[id].ready),
);

export function isMapId(value: unknown): value is MapId {
  return typeof value === "string" && Object.hasOwn(MAPS, value) && MAPS[value as MapId].ready;
}
