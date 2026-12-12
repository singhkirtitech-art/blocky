// Set library: a set builds static scenery into a scene from a params object (defaults merged with per-shot overrides).
import type * as THREE from "three";
import plazaDefaults from "../../../params/plaza_defaults.json";
import { Registry } from "../core/registry";
import { buildTabletPlaza, type TabletPlazaParams } from "./tabletPlaza";
import aerialDefaults from "../../../params/aerial_defaults.json";
import { buildAerialKingdoms, type AerialParams } from "./aerialKingdoms";
import { buildTownStreet, FIRE_STREET, WATER_STREET, type TownStreetParams } from "./townStreet";
import { vfx, type Vfx } from "../vfx";
import { buildChapelHill, buildMountain, type ChapelHillParams, type MountainParams } from "./winterHill";
import { buildGreenHill, type GreenHillParams } from "./greenHill";
import { buildSummer, type SummerParams } from "./summerTown";
import { buildWetStreet, type WetParams } from "./wetStreet";
import { buildCourtyard, FIRE_COURTYARD, WATER_COURTYARD, type CourtyardParams } from "./courtyard";
import { buildVolcano, VOLCANO_DEFAULTS, type VolcanoParams } from "./volcano";
import { buildKitchen, KITCHEN_DEFAULTS, type KitchenParams } from "./kitchen";
import { buildNightField, NIGHT_FIELD_DEFAULTS, type NightFieldParams } from "./nightField";
import { plaster } from "../models/mats";
import * as THREE_ from "three";
import { BELFRY_DEFAULTS, buildBelfry, buildHills, buildStairs, buildTower, STAIRS_DEFAULTS, TOWER_DEFAULTS, windowLights, type BelfryParams, type StairsParams, type TowerParams, type WindowFx } from "./candles";

/** a set may return effects it placed itself (e.g. flames on its fire bowls); the shot updates them every frame */
export type SetBuilder = (scene: THREE.Scene, params: Record<string, unknown>, seed: number) => void | Vfx[];
export const sets = new Registry<SetBuilder>("set");

sets.add("tabletPlaza", (scene, p) => buildTabletPlaza(scene, { ...(plazaDefaults as unknown as TabletPlazaParams), ...p }));
sets.add("nightField", (scene, p) => {
  const q = p as Partial<NightFieldParams>;
  buildNightField(scene, { ground: { ...NIGHT_FIELD_DEFAULTS.ground, ...q.ground }, houses: { ...NIGHT_FIELD_DEFAULTS.houses, ...q.houses }, canal: q.canal });
});
sets.add("aerialKingdoms", (scene, p) => buildAerialKingdoms(scene, { ...(aerialDefaults as unknown as AerialParams), ...p }));

const street = (base: TownStreetParams): SetBuilder => (scene, p, seed) => {
  // extras: "windows" = candle-lit panes that can go out and relight (WindowFx), "tower" = the bell tower, "hills" = z of dark hills
  const q = p as Partial<TownStreetParams> & { flames?: boolean; windows?: WindowFx; tower?: Partial<TowerParams>; hills?: number; hillColor?: string;
    hill?: ChapelHillParams | true; mountain?: MountainParams | true;
    greenHill?: GreenHillParams | true; summer?: SummerParams | true; wet?: WetParams | true };
  const params: TownStreetParams = {
    seed: q.seed ?? base.seed, ground: { ...base.ground, ...q.ground }, houses: { ...base.houses, ...q.houses, ...(q.windows ? { panes: true } : {}) },
    kerb: q.kerb === null ? null : base.kerb ? { ...base.kerb, ...q.kerb } : q.kerb ?? null,
    bowls: q.bowls === null ? null : base.bowls ? { ...base.bowls, ...q.bowls } : q.bowls ?? null,
    ...(q.dress ? { dress: q.dress } : {}),
    ...(q.snow ? { snow: q.snow } : {}),
  };
  const { bowlSpots, panes } = buildTownStreet(scene, params);
  const extra: Vfx[] = [];
  if (q.windows) extra.push(windowLights(scene, panes, q.windows, seed + 3));
  if (q.tower) extra.push(...buildTower(scene, { ...TOWER_DEFAULTS, ...q.tower }, seed + 5));
  if (q.hills !== undefined) buildHills(scene, q.hills, q.hillColor);
  // Don't Answer The Midnight Knock: the chapel hill at the +z end of the street, the snowy mountain at the -z end
  if (q.hill) extra.push(...buildChapelHill(scene, q.hill, seed + 7));
  if (q.mountain) extra.push(...buildMountain(scene, q.mountain, seed + 9));
  // Dragons Hatch On Birthdays: the green hill, the summer dressing, the wet street (all opt-in)
  if (q.greenHill) extra.push(...buildGreenHill(scene, q.greenHill, seed + 11));
  if (q.summer) extra.push(...buildSummer(scene, q.summer, params, panes, seed + 13));
  if (q.wet) extra.push(...buildWetStreet(scene, q.wet, params, panes, seed + 15));
  if (q.flames === false) return extra;
  return [...extra, ...bowlSpots.map((pos, i) => {
    const f = vfx.get("flame")({ pos, size: 1.5 * (params.bowls?.scale ?? 1), light: i < 3 ? 9 : 0 }, seed + i * 17); // only the nearest bowls carry a light
    scene.add(f.object);
    return f;
  })];
};
sets.add("fireStreet", street(FIRE_STREET));
// The Candles Pick Your Magic: the top of the bell tower (town 40 studs below) and the spiral stairs inside it
sets.add("belfry", (scene, p, seed) => buildBelfry(scene, { ...BELFRY_DEFAULTS, ...(p as Partial<BelfryParams>) }, seed));
sets.add("towerStairs", (scene, p, seed) => { buildStairs(scene, { ...STAIRS_DEFAULTS, ...(p as Partial<StairsParams>) }, seed); });
sets.add("waterStreet", street(WATER_STREET));
sets.add("kitchen", (scene, p) => {
  const q = p as Partial<KitchenParams>;
  buildKitchen(scene, { ...KITCHEN_DEFAULTS, ...q, window: { ...KITCHEN_DEFAULTS.window, ...q.window }, table: q.table === null ? null : { ...KITCHEN_DEFAULTS.table!, ...q.table } });
});
sets.add("fireCourtyard", (scene, p, seed) => buildCourtyard(scene, { ...FIRE_COURTYARD, ...(p as Partial<CourtyardParams>) }, seed));
sets.add("waterCourtyard", (scene, p, seed) => buildCourtyard(scene, { ...WATER_COURTYARD, ...(p as Partial<CourtyardParams>) }, seed));
sets.add("volcano", (scene, p, seed) => {
  const q = p as Partial<VolcanoParams>;
  return buildVolcano(scene, { ...VOLCANO_DEFAULTS, ...q, houses: q.houses === null ? null : { ...VOLCANO_DEFAULTS.houses!, ...q.houses } }, seed);
});
// model previews: a plain floor and the look's sky, nothing else (scripts/model_preview.sh)
sets.add("modelStudio", (scene, p) => {
  const q = p as { floor?: string };
  const floor = new THREE_.Mesh(new THREE_.CircleGeometry(400, 64), plaster(q.floor ?? "#8e8a84", { scale: 12 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor);
});
