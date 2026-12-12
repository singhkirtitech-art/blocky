// The choices a Roblox-style character offers (see rbx.ts). Kept free of three.js so the Node validator can load it.
export const RBX_HAIR = ["messy", "swoop", "spiky", "bob", "long", "ponytail", "bun", "curly", "fluffy", "buzz"] as const;
// Night and winter clothes ("Don't Answer The Midnight Knock"): pyjama tops and trousers (striped / checked, color2 =
// the stripe or check), a nightgown, a dressing gown ("robe", color2 = its trim and belt), a long buttoned winter coat
// (they reach down over the legs; whatever pants are worn show below the hem); a nightcap, earmuffs, a bobble hat,
// mittens, slippers, boots and a mayor's chain of office as accessories.
// Rain clothes ("Dragons Hatch On Birthdays"): a shiny rain slicker to the knee ("slicker", color2 = its corduroy collar
// and lining, printColor = its toggles), its hood worn up ("hood": color = the slicker's colour, color2 = the lining),
// rubber wellington boots ("wellies": color, color2 = the band round the top) and a tweed flat cap ("flatCap").
export const RBX_SHIRTS = ["tee", "hoodie", "flannel", "jacket", "cardigan", "sweater", "blouse", "pyjama", "pyjamaCheck", "nightgown", "robe", "coat", "slicker"] as const;
export const RBX_PANTS = ["jeans", "cargo", "joggers", "slacks", "skirt", "shorts", "pyjama", "pyjamaCheck"] as const;
export const RBX_ACC = ["headphones", "cap", "beanie", "glasses", "bow", "scarf", "backpack", "paperHorns", "nightcap", "earmuffs", "bobbleHat", "mittens", "slippers", "boots", "chain", "hood", "wellies", "flatCap"] as const;
export const RBX_PRINTS = ["none", "star", "heart", "bolt", "smile", "stripe", "number"] as const;
