// The choices a Roblox-style character offers (see rbx.ts). Kept free of three.js so the Node validator can load it.
export const RBX_HAIR = ["messy", "swoop", "spiky", "bob", "long", "ponytail", "bun", "curly", "fluffy", "buzz"] as const;
// Night and winter clothes ("Don't Answer The Midnight Knock"): pyjama tops and trousers (striped / checked, color2 =
// the stripe or check), a nightgown, a dressing gown ("robe", color2 = its trim and belt), a long buttoned winter coat
// (they reach down over the legs; whatever pants are worn show below the hem); a nightcap, earmuffs, a bobble hat,
// mittens, slippers, boots and a mayor's chain of office as accessories.
export const RBX_SHIRTS = ["tee", "hoodie", "flannel", "jacket", "cardigan", "sweater", "blouse", "pyjama", "pyjamaCheck", "nightgown", "robe", "coat"] as const;
export const RBX_PANTS = ["jeans", "cargo", "joggers", "slacks", "skirt", "shorts", "pyjama", "pyjamaCheck"] as const;
export const RBX_ACC = ["headphones", "cap", "beanie", "glasses", "bow", "scarf", "backpack", "paperHorns", "nightcap", "earmuffs", "bobbleHat", "mittens", "slippers", "boots", "chain"] as const;
export const RBX_PRINTS = ["none", "star", "heart", "bolt", "smile", "stripe", "number"] as const;
