// "Dragons Hatch On Birthdays": the homes (room presets for the kitchen set: the birthday kitchen, the fire-dragon
// family's sitting room with its hearth, Grandpa's armchair corner, the narrator's desk...). Owned by the hill-and-props helper.
//
// Use as {"set": "kitchen", "setParams": {"room": "<name>"}}. Like every room the camera stands toward +z / +x, the
// window is in the left wall (x = -width/2), the back wall at z = -depth/2. Every piece of dressing has an id: shots
// leave pieces out with "hide": ["id", ...] and add their own with "dressingExtra". The view through each window is
// a "windowView" model (id "view": "sun", "rain" or "night"): to change the weather, hide "view" and add another
// (same pos/rotY/size, see VIEW below). For rain running down the glass add the effect
//   {"type": "rainGlass", ...} with the numbers given for each room below.
//
//   birthdayKitchen  30 x 22 x 11.5. Warm cream tiles and yellow-striped paper, a chequered floor, the sunny garden.
//     The table (id "table", 3 high, along z) at x -4, z -9.5..0.5; the cake (id "cake") on it at [-4, 3, -3.6];
//     the egg on its velvet cushion (id "eggStand") at [-4, 3, -0.4]: the EGG SPOT is [-4, 3.27, -0.4] (a dragonEgg's
//     origin; put the egg there, or hide "eggStand" if the egg comes with its own). Balloons tied at the far end of the
//     table and on a chair back; "HAPPY BIRTHDAY" bunting across the back wall; the July calendar on the back wall
//     (id "calendar", 11 days crossed: to change it hide "calendar" and add {"model": "calendar", "params": {"crossed": n},
//     "pos": [7.5, 7.2, -10.7]}). Gifts on the table. People round the table: standing at [-1.4, -6.5] / [-1.4, -2.2]
//     facing -x (yaw -90), [-6.8, -5] facing +x (yaw 90); the end of the table nearest the camera is [-4, 1.6] (yaw 180).
//     rainGlass: pos [-14.64, 6.3, -4], rotY 90, width 4.4, height 4.0.
//   fireLounge       26 x 18 x 10.5. The fire family's sitting room: a stone fireplace on a chimney breast in the
//     middle of the back wall, a log fire glowing (id "fireplace"; add {"type": "flame", "pos": [1, 0.9, -8.33]} for
//     flames). THE HEARTH: a raised flagstone floor 9 wide x 4 deep, kept clear, top at y 0.22, centred at [1, -5.7]
//     (x -3.5..5.5, z -7.7..-3.7): actors on it use "y": 0.22. Armchairs either side facing in (ids "chairL", "chairR";
//     sit with clip "sitChair" at [-6.06, -4.7] yaw 95 and [7.96, -5.0] yaw -100), a standard lamp, a rug in front of
//     the hearth, candles and photos on the mantel (top y 4.9), a painting over it, the night outside.
//     rainGlass: pos [-12.64, 6.1, -1.5], rotY 90, width 4.0, height 4.0.
//   grandpaCorner    22 x 16 x 10. Grandpa's armchair by the window (id "armchair"; Grandpa sits with clip "sitChair"
//     at [-7.34, -3.83], yaw 35, facing the room), a side table with a lamp and photographs at his right hand, a
//     standard lamp behind, a wall of pictures and photos, a radio on a chest of drawers, the long-case clock, a rug.
//     The rain outside (id "view"). rainGlass: pos [-10.64, 5.9, -3.5], rotY 90, width 4.6, height 4.4.
//   kidRoom          22 x 16 x 10. The narrator's room: a desk under a shelf of books against the back wall (id "desk",
//     top at y 2.6, x -5.3..-0.7, z -7.7..-5.5) with the open pencil case (id "pencilCase") at [-3.4, 2.6, -6.4], a
//     desk lamp, a glass of water; the chair pulled out at [-3, -4.4] (sit with clip "sitChair" at [-3, -4.4] yaw 180
//     facing the desk); the July calendar on the wall by the desk (id "calendar", pos [-6.9, 6.2, -7.68]); the bed
//     along the right of the back wall, a teddy, a rug, the sunny garden outside.
//     rainGlass: pos [-10.64, 6.1, -2.5], rotY 90, width 4.0, height 4.0.
import type { Dressing, KitchenParams } from "./kitchen";

/** the window view: a windowView model just outside the glass of the left-wall window (room width W, window w) */
const VIEW = (W: number, win: { z: number; width: number; y0: number; y1: number }, view: "sun" | "rain" | "night"): Dressing =>
  ({ id: "view", model: "windowView", params: { view, width: win.width + 1.2, height: win.y1 - win.y0 + 1.2 }, pos: [-W / 2 - 0.42, (win.y0 + win.y1) / 2, win.z], rotY: 90 });

const KW = { z: -4, width: 5, y0: 4.3, y1: 8.7, glow: 1, sky: "#cfe2f2" };
const FW = { z: -1.5, width: 4.6, y0: 3.8, y1: 8.4, glow: 1, sky: "#283246" };
const GW = { z: -3.5, width: 5.2, y0: 3.4, y1: 8.4, glow: 1, sky: "#a6adb6" };
const DW = { z: -2.5, width: 4.6, y0: 3.8, y1: 8.4, glow: 1, sky: "#cfe2f2" };

export const HOME_ROOMS: Record<string, Partial<KitchenParams>> = {
  birthdayKitchen: {
    width: 30, depth: 22, height: 11.5, table: null, chairs: [], stoneBand: null, tileBand: null, ceiling: "#efe8da",
    wallTiles: { color: "#f4efe2", color2: "#e8b84a", grout: "#d8d0c0", height: 4.2, size: 0.8, style: "metro" },
    wallpaper: { color: "#f2dc8a", color2: "#f8eab0", accent: "#e8c86a", pattern: "stripe", scale: 2.2 },
    floorTiles: { color: "#efe9dc", color2: "#c8463c", pattern: "check", size: 1.4 },
    skirting: { color: "#f2ede2", height: 0.5 }, cornice: { color: "#f6f1e6" },
    window: KW, windowFrame: { color: "#f6f2ea", curtain: "#e8a03a", bars: [2, 3] },
    dressing: [
      VIEW(30, KW, "sun"),
      { id: "table", model: "table", params: { length: 10, width: 3.4, height: 3.0, wood: "#c8a468", runner: "#f4f0e6", runnerAccent: "#e05a4a" }, pos: [-4, 0, -4.5], rotY: 90 },
      { id: "chair1", model: "chair", params: { wood: "#c8a468", cushion: "#e05a4a" }, pos: [-1.2, 0, -6.5], rotY: -90 },
      { id: "chair2", model: "chair", params: { wood: "#c8a468", cushion: "#4a8ad0" }, pos: [-1.2, 0, -2.2], rotY: -90 },
      { id: "chair3", model: "chair", params: { wood: "#c8a468", cushion: "#f2c040" }, pos: [-6.9, 0, -5], rotY: 90 },
      { id: "cake", model: "cake", params: {}, pos: [-4, 3.0, -3.6] },
      { id: "eggStand", model: "dragonEggStand", params: {}, pos: [-4, 3.0, -0.4] },
      { id: "gift1", model: "gift", params: { paper: "#4a8ad0", ribbon: "#f2d04a" }, pos: [-3.0, 3.0, -6.4], rotY: 20 },
      { id: "gift2", model: "gift", params: { paper: "#e05a7a", ribbon: "#ffffff", size: [0.7, 0.5, 0.7] }, pos: [-4.9, 3.0, -7.0], rotY: -15 },
      { id: "gift3", model: "gift", params: { paper: "#5ab06a", ribbon: "#e04a4a", size: [1.3, 0.9, 1.0] }, pos: [-8.6, 0, -9.6], rotY: 10 },
      { id: "glass1", model: "waterGlass", params: { fill: 0.6 }, pos: [-2.8, 3.0, -2.2] },
      { id: "glass2", model: "waterGlass", params: { fill: 0.5 }, pos: [-5.2, 3.0, -5.2] },
      { id: "balloons", model: "balloons", params: { count: 6 }, pos: [-4, 3.02, -9.2] },
      { id: "balloons2", model: "balloons", params: { count: 4, colors: ["#e04a4a", "#f2c040", "#4a8ad0", "#5ab06a"], height: 2.2 }, pos: [-1.2, 3.4, -6.85] },
      { id: "banner", model: "banner", params: { text: "HAPPY BIRTHDAY", length: 13, sag: 0.7 }, pos: [-9.5, 9.4, -10.62] },
      { id: "calendar", model: "calendar", params: { crossed: 11 }, pos: [7.5, 7.2, -10.7] },
      { id: "dresser", model: "dresser", params: { wood: "#a87a4a" }, pos: [4.0, 0, -10.0] },
      { id: "plant", model: "plantPot", params: {}, pos: [3.2, 3.0, -10.1] },
      { id: "photo", model: "photoFrame", params: { photo: "family" }, pos: [4.9, 3.0, -10.1], rotY: -10 },
      { id: "shelf", model: "shelf", params: { books: 6, length: 3.6 }, pos: [-10.5, 6.6, -10.7] },
    ],
    lights: [{ pos: [-3, 10.6, -4], color: "#ffe2b0", intensity: 16, distance: 30 }],
  },
  fireLounge: {
    width: 26, depth: 18, height: 10.5, table: null, chairs: [], stoneBand: null, tileBand: null, ceiling: "#5a4438",
    wallpaper: { color: "#7e3a2a", color2: "#93503a", accent: "#c8964a", pattern: "damask", scale: 2.8 },
    wainscot: { color: "#5a3420", height: 3.0, style: "panels", wood: true },
    pictureRail: { color: "#4a2a18", y: 8.6 },
    floor: "#8a5a3a", floorDark: "#5e3a22", floorPlanks: { color: "#8a5a3a", dark: "#5e3a22", board: 0.6 },
    skirting: { color: "#4a2a18", height: 0.7 }, cornice: { color: "#e8d8bc" },
    window: FW, windowFrame: { color: "#ece2cc", curtain: "#8a2a2a", bars: [2, 3] },
    rug: { x: 1, z: -1.0, width: 9, depth: 4.4, color: "#a8462a", accent: "#e8c070", border: "#3a2418" },
    dressing: [
      VIEW(26, FW, "night"),
      { id: "fireplace", model: "fireplace", params: { width: 7.4, height: 10.5, depth: 1.3, hearth: [9, 4], glow: 0.9 }, pos: [1, 0, -7.7] },
      { id: "chairL", model: "armchair", params: { color: "#c8783a" }, pos: [-6.5, 0, -4.66], rotY: 95 },
      { id: "chairR", model: "armchair", params: { color: "#6a7a3a" }, pos: [8.4, 0, -4.92], rotY: -100 },
      { id: "lamp", model: "nightLamp", params: { style: "standard", base: "#8a6a3a", shade: "#f2dcb0" }, pos: [-9.6, 0, -7.2] },
      { id: "candle1", model: "candle", params: {}, pos: [-1.3, 4.9, -7.48] },
      { id: "candle2", model: "candle", params: {}, pos: [3.3, 4.9, -7.48] },
      { id: "photo1", model: "photoFrame", params: { photo: "family" }, pos: [-0.2, 4.9, -7.5], rotY: 8 },
      { id: "photo2", model: "photoFrame", params: { photo: "pip", width: 0.7, height: 0.85 }, pos: [2.1, 4.9, -7.5], rotY: -8 },
      { id: "painting", model: "picture", params: { picture: "hills", width: 3.2, height: 2.4 }, pos: [1, 7.2, -7.7] },
      { id: "shelf", model: "shelf", params: { books: 8, length: 3.4 }, pos: [9.2, 6.4, -8.7] },
      { id: "basketPlant", model: "plantPot", params: {}, pos: [10.6, 0, -8.2] },
    ],
    lights: [
      { pos: [1, 1.6, -6.0], color: "#ff9a4a", intensity: 12, distance: 18 },
      { pos: [-2, 9.6, -2], color: "#ffd2a0", intensity: 6, distance: 24 },
    ],
  },
  grandpaCorner: {
    width: 22, depth: 16, height: 10, table: null, chairs: [], stoneBand: null, tileBand: null, ceiling: "#5e5a50",
    wallpaper: { color: "#6e7e5e", color2: "#e6dcc2", accent: "#9a6a4a", pattern: "floral", scale: 2.4 },
    wainscot: { color: "#e2d8c0", height: 2.8, style: "boards" },
    pictureRail: { color: "#5a4030", y: 8.0 },
    floor: "#7a5a40", floorDark: "#54402c", floorPlanks: { color: "#7a5a40", dark: "#54402c", board: 0.55 },
    skirting: { color: "#e2d8c0", height: 0.6 }, cornice: { color: "#ece4d2" },
    window: GW, windowFrame: { color: "#ece4d0", curtain: "#8a5a3a", bars: [2, 3] },
    rug: { x: -4.2, z: -1.6, width: 7, depth: 5, color: "#5a3a5a", accent: "#d8b878", border: "#2a3a4a" },
    dressing: [
      VIEW(22, GW, "rain"),
      { id: "armchair", model: "armchair", params: { color: "#7a4a3a", worn: 0.6, doily: true }, pos: [-7.6, 0, -4.2], rotY: 35 },
      { id: "sideTable", model: "nightstand", params: { wood: "#5a3a26" }, pos: [-9.4, 0, -1.3], rotY: 60 },
      { id: "tableLamp", model: "nightLamp", params: { base: "#b8a07a", shade: "#f0dcb8" }, pos: [-9.6, 2.4, -1.5] },
      { id: "photo1", model: "photoFrame", params: { photo: "couple" }, pos: [-9.0, 2.4, -0.9], rotY: 70 },
      { id: "photo2", model: "photoFrame", params: { photo: "kids", width: 0.6, height: 0.75 }, pos: [-9.6, 2.4, -0.6], rotY: 80 },
      { id: "floorLamp", model: "nightLamp", params: { style: "standard", base: "#7a5a32", shade: "#eed6a8" }, pos: [-9.7, 0, -6.6] },
      { id: "picture1", model: "picture", params: { picture: "hills", width: 2.4, height: 1.8 }, pos: [-4.4, 6.2, -7.7] },
      { id: "wall1", model: "photoFrame", params: { photo: "portrait", stand: false, frame: "#3a2a1e" }, pos: [-6.6, 5.6, -7.66] },
      { id: "wall2", model: "photoFrame", params: { photo: "family", stand: false, width: 1.0, height: 0.8 }, pos: [-2.2, 5.9, -7.66] },
      { id: "wall3", model: "photoFrame", params: { photo: "couple", stand: false, width: 0.7, height: 0.9, frame: "#3a2a1e" }, pos: [-2.3, 4.6, -7.66] },
      { id: "dresser", model: "dresser", params: { wood: "#5a3a26" }, pos: [2.4, 0, -7.0] },
      { id: "radio", model: "radio", params: { style: "table" }, pos: [2.4, 3.0, -7.2] },
      { id: "clock", model: "grandfatherClock", params: {}, pos: [7.4, 0, -7.2] },
      { id: "shelf", model: "shelf", params: { books: 9, length: 3.6 }, pos: [2.4, 6.4, -7.7] },
    ],
    lights: [{ pos: [-2, 9.2, -2], color: "#ffd2a0", intensity: 8, distance: 24 }],
  },
  kidRoom: {
    width: 22, depth: 16, height: 10, table: null, chairs: [], stoneBand: null, tileBand: null, ceiling: "#e8eef2",
    wallpaper: { color: "#9cc4e4", color2: "#b4d6ee", accent: "#f2e6b0", pattern: "stripe", scale: 2.0 },
    wainscot: { color: "#f2f0ea", height: 2.6, style: "boards" },
    floor: "#b08a5e", floorDark: "#8a6a44", floorPlanks: { color: "#b08a5e", dark: "#8a6a44", board: 0.6 },
    skirting: { color: "#f2f0ea", height: 0.5 }, cornice: { color: "#f6f4ee" },
    window: DW, windowFrame: { color: "#f6f4ee", curtain: "#e8a040", bars: [2, 3] },
    rug: { x: -1.5, z: -1.2, width: 5.4, depth: 3.8, color: "#3a7ac0", accent: "#f2d04a", border: "#e05a4a" },
    dressing: [
      VIEW(22, DW, "sun"),
      { id: "desk", model: "table", params: { length: 4.6, width: 2.2, height: 2.6, wood: "#c89a60" }, pos: [-3, 0, -6.6] },
      { id: "chair", model: "chair", params: { wood: "#c89a60", cushion: "#e05a4a" }, pos: [-3, 0, -4.4], rotY: 160 },
      { id: "pencilCase", model: "pencilCase", params: { color: "#3a5a8a" }, pos: [-3.4, 2.6, -6.4], rotY: 8 },
      { id: "pencil", model: "pencil", params: {}, pos: [-2.2, 2.62, -6.0], rotY: 70 },
      { id: "deskLamp", model: "nightLamp", params: { base: "#e05a4a", shade: "#f6eedc" }, pos: [-1.3, 2.6, -7.1] },
      { id: "glass", model: "waterGlass", params: { fill: 0.7 }, pos: [-4.8, 2.6, -6.2] },
      { id: "shelf", model: "shelf", params: { books: 9, length: 4.0 }, pos: [-3, 5.4, -7.7] },
      { id: "calendar", model: "calendar", params: { crossed: 11 }, pos: [-6.9, 6.2, -7.68] },
      { id: "bed", model: "bed", params: { wood: "#c89a60", duvet: "#e05a4a", duvetDark: "#b03a32", pillow: "#f6f2ea", throw: "", cushion: "" }, pos: [5.2, 0, -3.85] },
      { id: "teddy", model: "bear", params: { scarf: "#2e6ab0", scarf2: "#f2ead8" }, pos: [5.0, 2.2, -6.6], rotY: 15, scale: 0.3 },
      { id: "picture", model: "picture", params: { picture: "moon" }, pos: [5.2, 6.4, -7.7] },
    ],
    lights: [{ pos: [0, 9.2, -2], color: "#fff0d8", intensity: 10, distance: 26 }],
  },
};
