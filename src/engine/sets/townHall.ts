// "Dragons Hatch On Birthdays": the town hall (a room preset for the kitchen set). Owned by the bubbles helper.
//
// townHall: a grand old room, 32 wide, 16 high. The back wall's face is at z = -11 (the camera looks at it from +z),
// the left wall's at x = -15.7 (the real window), the right wall's at x = 15.7. Dark green damask over low oak
// panelling, a picture rail, a cornice, a black-and-white marble floor with a red runner up the aisle, tall arched
// windows with red drapes, two brass chandeliers, flags either side of the painting, two former mayors, the mayor's
// desk and a lectern, hall benches (pews) in two blocks from z = 1 back.
//   floodPainting   id "floodPainting": the painting's centre is (0, 7.5, -11), canvas 12 x 8 (frame out to 15.1 x
//                   11.1: x -7.55..7.55, y 1.95..13.05). For the new painting: hide ["floodPainting"] and dressingExtra
//                   [{model: "pipPainting", pos: [0, 7.5, -11]}]; the picture light above serves both.
//   standing room   in front of the painting between the flags: x -6..6, z -9.5..-1 (the first bench's back is at
//                   z = 0.2). The mayor by his desk (-9, -6.5) or at (-1.8, -8.2); visitors at z -2..-5.
//   the rule        "RULE 1: NO SWAPS" plaque on the back wall under the left portrait, centre (-12.9, 4.0, -11).
import type { KitchenParams } from "./kitchen";

const bench = (x: number, z: number) => ({ model: "hallBench", params: { length: 8 }, pos: [x, 0, z] as [number, number, number], rotY: 180 });

export const TOWN_HALL_ROOMS: Record<string, Partial<KitchenParams>> = {
  townHall: {
    width: 32, depth: 22.6, height: 16, table: null, chairs: [], stoneBand: null, tileBand: null, ceiling: "#e4dccc",
    wallpaper: { color: "#2e4a3c", color2: "#263f33", accent: "#8a7a4a", pattern: "damask", scale: 3.2 },
    wainscot: { color: "#4a2e1c", height: 1.8, style: "panels", wood: true },
    pictureRail: { color: "#c8a050", y: 14.3 },
    floorTiles: { color: "#ece6da", color2: "#34302e", size: 2.4, pattern: "check" },
    skirting: { color: "#2a1a10", height: 0.6 }, cornice: { color: "#ece4d4" },
    rightWall: { x: 15.7 },
    window: { z: -3, width: 4.4, y0: 3.2, y1: 12.8, glow: 1, sky: "#dfeaf8" },
    windowFrame: { color: "#ece6da", curtain: "#7a1a22", bars: [3, 6] },
    rug: { x: 0, z: 4.5, width: 3.0, depth: 17, color: "#7a1a22", accent: "#d8b050", border: "#3a1a10" },
    dressing: [
      { id: "floodPainting", model: "floodPainting", pos: [0, 7.5, -11] },
      { id: "pictureLight", model: "pictureLight", params: { width: 6, reach: 1.0 }, pos: [0, 13.6, -11] },
      { id: "flagL", model: "flagStand", params: { color: "#1e3a78" }, pos: [-9.0, 0, -9.9] },
      { id: "flagR", model: "flagStand", params: { color: "#7a1a22" }, pos: [9.0, 0, -9.9] },
      { id: "portraitL", model: "portrait", params: { years: "1898 - 1921" }, pos: [-12.9, 8.2, -11], seed: 11 },
      { id: "portraitR", model: "portrait", params: { years: "1921 - 1950" }, pos: [12.9, 8.2, -11], seed: 14 },
      { id: "rulePlaque", model: "rulePlaque", pos: [-12.9, 4.0, -11] },
      { id: "winL2", model: "hallWindow", params: { width: 4.4, height: 9.6 }, pos: [-15.7, 3.2, 8], rotY: 90 },
      { id: "winR1", model: "hallWindow", params: { width: 4.4, height: 9.6 }, pos: [15.7, 3.2, -3], rotY: -90 },
      { id: "winR2", model: "hallWindow", params: { width: 4.4, height: 9.6 }, pos: [15.7, 3.2, 8], rotY: -90 },
      { id: "desk", model: "mayorDesk", pos: [-9.6, 0, -6.2], rotY: 35 },
      { id: "deskChair", model: "chair", pos: [-11.0, 0, -8.3], rotY: 35 },
      { id: "lectern", model: "lectern", pos: [9.4, 0, -6.4], rotY: -30 },
      { id: "chandelier1", model: "chandelier", params: { drop: 2.6 }, pos: [0, 16, -3] },
      { id: "chandelier2", model: "chandelier", params: { drop: 2.6 }, pos: [0, 16, 8] },
      { id: "bench1L", ...bench(-6.6, 1.0) }, { id: "bench1R", ...bench(6.6, 1.0) },
      { id: "bench2L", ...bench(-6.6, 4.4) }, { id: "bench2R", ...bench(6.6, 4.4) },
      { id: "bench3L", ...bench(-6.6, 7.8) }, { id: "bench3R", ...bench(6.6, 7.8) },
      { id: "bench4L", ...bench(-6.6, 11.2) }, { id: "bench4R", ...bench(6.6, 11.2) },
    ],
    lights: [
      { pos: [0, 12.6, -3], color: "#ffd9a8", intensity: 26, distance: 30 },
      { pos: [0, 12.6, 8], color: "#ffd9a8", intensity: 22, distance: 30 },
      { pos: [0, 13.0, -9.4], color: "#fff0d8", intensity: 9, distance: 10 },
    ],
  },
};
