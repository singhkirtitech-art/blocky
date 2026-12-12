// Data contract for characters (cast.json). Shared by the browser engine and the Node validator.
import { z } from "zod";
import { RBX_ACC, RBX_HAIR, RBX_PANTS, RBX_PRINTS, RBX_SHIRTS } from "../engine/avatar/rbx-kinds";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected a #rrggbb colour");
export const HAIR_STYLES = ["sidePart", "bob", "long", "ponytail", "tufts", "bun", "curly", "spikyTop", "bald", "beanie", "rainHat"] as const;

const torso = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("plain"), color: hex }).strict(),
  z.object({ kind: z.literal("varsity"), color: hex, strip: hex, trim: hex.optional() }).strict(),
  z.object({ kind: z.literal("stripes"), color: hex, color2: hex, bands: z.number().int().min(2).max(12).optional() }).strict(),
  z.object({ kind: z.literal("plaid"), color: hex, color2: hex }).strict(),
  z.object({ kind: z.literal("coat"), color: hex, trim: hex }).strict(),
]);

/** Roblox-style look (src/engine/avatar/rbx.ts): mesh hair, shaded classic clothing, accessories */
const rbx = z.object({
  hair: z.object({ style: z.enum(RBX_HAIR), color: hex, tips: hex.optional(), seed: z.number().int().optional() }).strict(),
  shirt: z.object({ kind: z.enum(RBX_SHIRTS), color: hex, color2: hex.optional(), print: z.enum(RBX_PRINTS).optional(), printColor: hex.optional(), short: z.boolean().optional() }).strict(),
  pants: z.object({ kind: z.enum(RBX_PANTS), color: hex, color2: hex.optional() }).strict(),
  shoes: hex.optional(),
  acc: z.array(z.object({ kind: z.enum(RBX_ACC), color: hex.optional(), color2: hex.optional() }).strict()).max(4).optional(),
}).strict();

export const characterDef = z.object({
  /** an imported skin (scripts/import_skin.py): textured body and accessories; the head stays engine-drawn in `skin` */
  model: z.string().regex(/^[a-z][a-z0-9_]*$/).optional(),
  rbx: rbx.optional(),
  /** pieces of an imported skin's accessories left off (src/engine/avatar/models/index.ts, PIECES): e.g. ["horns", "pet"] */
  without: z.array(z.enum(["horns", "crown", "pet"])).optional(),
  skin: hex,
  /** move the face decal down (+) or up (-), in head heights: for hair or a fringe that hangs over the eyes */
  faceY: z.number().min(-0.15).max(0.2).optional(),
  hair: z.object({ style: z.enum(HAIR_STYLES), color: hex }).strict().optional(),
  outfit: z.object({
    torso,
    sleeves: z.object({ color: hex, length: z.number().min(0).max(1).optional(), cuff: hex.optional() }).strict().optional(),
    legs: z.object({ color: hex, length: z.number().min(0).max(1).optional(), shoes: hex.optional() }).strict(),
  }).strict().optional(),
}).strict().refine((d) => d.model || d.rbx || (d.hair && d.outfit), { message: "give model, rbx, or hair + outfit" });

export const castFile = z.record(z.string().regex(/^[a-z][a-zA-Z0-9_]*$/), characterDef);
export type CharacterDef = z.infer<typeof characterDef>;
export type CastFile = z.infer<typeof castFile>;
