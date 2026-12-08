// Model registry: shots name a model ("cake", "bed", "house") and its parameters; each model file registers its builders.
import type * as THREE from "three";
import { Registry } from "../core/registry";

/** what a model builder returns: the object (its origin on the floor at the model's footprint centre unless the model
 *  says otherwise) and optional named points (where a candle stands, where a flame goes) in the object's own space */
export type Built = { object: THREE.Object3D; anchors?: Record<string, [number, number, number]> };
export type ModelBuilder = (params: Record<string, any>, seed: number) => Built;
export const models = new Registry<ModelBuilder>("model");
