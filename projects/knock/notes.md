# Knock — production notes (models review)

## snowtown (reviewed 2026-12-09: good)
- Shot JSON: look NIGHT_SNOW, set fireStreet, setParams:
  {"flames": false, "bowls": null, "kerb": null, "windows": {"colors": ["#ffc46a","#ffb85a","#ffd27a","#ffc070"]},
   "dress": {"lamps": "dim"}, "houses": {"sides": ["left","right"], "x": 10, "rightX": 10, "lit": 0.7, "z0": 30, "z1": -150, "model": true},
   "snow": {"cobbles": false}, "hill": true}
- cobbles OFF in every shot: the wet-sett patches along the track read as footprints (footprints are a story clue).
- vfx: {"type": "snowfall"} (close-ups "near": 14). Actors y = 0.35.
- After the avalanche: "snow": {"depth": "buried", "cobbles": false} (fill top 16, toe z = 25, ramp 16).
- Door snow for a knock shaking snow off the lintel: house LOD userData.doorSnow; door forced at (-10,-12) -> (-9.88, 8.31, -12).
- DAY_SNOW for the flashback morning.
- Buried toe blocks look a bit like dumplings up close: keep the toe in the mid/far distance.

## Blender
- quiltHide (blender/quilt.py): same origin as "bed"; bed params {"duvet": "none", "throw": ""}. Anchors head, peek.
- GitHub copy must include blender/ and public/models/.

## homes (reviewed 2026-12-09: good, one fix)
- Rooms: set "kitchen", setParams {"room": narratorBedroom | dunnBedroom | bathroom | mayorParlour | joryHall}; look NIGHT_MOON
  + lookOverrides {"lights":{"hemi":{"sky":"#b0a4c8","ground":"#4a3a3a","intensity":1.2},"key":{"color":"#c8d4ff","intensity":1.4,"from":[-0.8,0.55,0.45],"shadow":true}}},
  "shadow":{"focus":[0,3,-4],"extent":24}. Preset items: hide:["id"], dressingExtra:[...].
- REJECTED: quilt lump "curled" with eyes (the "peek" ring) reads as a creature, not the narrator. For "I hid under my blanket":
  narrator ACTOR lying (clip lieBack + a layered clip with headYaw toward camera), quilt "lying" pulled up to the nose
  (quilt z0), eyes look toward the door. Or the Blender quiltHide mound trembling (props scale keys) for the wide.
- Mrs Dunn: dunnBedroom, actor {"pos":[-1,-2.69],"y":2.12,"yaw":0,"clips":[{"clip":"lieBack","at":0}],"contactShadow":0}; earmuffs.
- Twins: bathroom, scale 0.8, lieBack, A [0.92,-6.9] y1.55 yaw 90; B [1.08,-5.8] y1.55 yaw -90; frame so heads show.
- Mayor: mayorParlour, at radio ~[4.4,-5.6] yaw -35; radio id "radio" volume 1.
- Jory's dad: joryHall, innerDoor id "door", boards id "boards" (hide for "before"), at ~[3.3,-9.1] yaw 190.
- Clothes kinds: pyjama, pyjamaCheck, nightgown, robe, coat; acc slippers, nightcap, earmuffs, bobbleHat, mittens, boots, chain.
  Example cast: projects/knock/cast_examples_homes.json.
- bear model (7.1 tall, scarf; pose stand/walkA/walkB/wave) for "hold the door for a bear".
- No townBus ("thank the bus driver twice" needs a bus or another staging).

## doorstep (reviewed 2026-12-09: good)
- Knocking door effect (self-animating): {"type":"frontDoor","pos":[-10,0.24,zc],"rotY":90,"snow":1,"sign":"NOBODY HOME",
  "knocks":[f..],"pound":[[f0,f1]],"letterbox":[[f,v]],"open":[[f,v]],"snowDrop":f|false,"lit":..}; street houses gaps [[-1,zc+4.2,zc-8.4]].
  Right row: pos [10,0.24,zc] rotY -90, gap [1,zc-4.2,zc+8.4]. Anchor [x,y,z] -> world [-10+z, 0.24+y, zc-x] (left row).
- Knocker 5.3 above step (avatar 5): narrator knocks with a FIST on the door panel, not the ring. Knocker actor pos [-8.95,zc] y 0.92 yaw -90.
- Left-row doors are in moon shadow under NIGHT_SNOW: use lamp:1 or a right-row door, or a look override.
- Footprints: "small footprints" -> size ~0.7. Ghost walk paths with appear/speed; hill crowd {"per":2} (camera [-3,40,97] -> [0,0,-5]).
- Coda: doormat + soupBowl (+ steam effect) + sign "COME IN, GRANDMA" (sign text param).
- Flashback: breadBike (front +x), breadBasket; DAY_SNOW.
- Inside views: frontDoor hall:true shows the full hall; for Jory's boarded door use joryHall innerDoor or frontDoor boards:"inside".
- Snow drop powder looks blobby within ~3 studs: keep the camera back for snowDrop.

## mountain (round 1 reviewed 2026-12-09: hill/chapel/path/pines GOOD; mountain face, powder cloud, toe lumps sent back for round 2)
- Hill: "hill": true or {chapel:{glow,lantern}, trees, lamps, lights}. Plateau y 24 (|x|<=26, z 90..150); townspeople z 92..105.
- Path: chapelPath(); foot (0,0,41.5), hairpins (-15,9.2,59.6), (14.1,21,77.9), lychgate (9.2,23.7,88.4), chapel step foot (0,24,109.4).
- Chapel at (0,24,125) facing -z; door threshold (0,25.15,112.9) = where ghost footprints start.
- Mountain: "mountain": {crack: 0..1 | [f0,f1]}; avalanche {"type":"avalanche","start":f,"speed":1,"end":25,"level":16}.
  Timing (s after start): tip 0-0.45, foot 2.5, houses end 3.4, z-88 @5, z-52 @6, z-21 @7, z+2 @8, stops 11, powder clear ~15.
- Cameras: plateau (0,30,100)->(0,5,-80) fov50; street (0,5,20)->(0,24,-150) fov55 (until 7.8 s); path (-4.5,7.6,46.5)->(0,12,-100);
  mountain from street (0,4,10)->(0,70,-250) fov38; crack tele (0,6,10)->(0,66,-245) fov14; end from hill foot (0,9,46)->(0,10,-60).

## "I hid under my blanket" (solved 2026-12-09, /tmp sheet peek)
- narratorBedroom, setParams hide:["quilt"], dressingExtra:[{"id":"q2","model":"quilt","params":{"lump":"lying","z0":-2.6},"pos":[-1.5,0,-4.85]}]
- narrator {"pos":[-1.5,-2.69],"y":2.12,"yaw":0,"clips":[lieBack],"contactShadow":0,"faces":worried}
- CAMERA from the foot of the bed, high: pos [-1.5,5.6,-1.2] -> target [-1.5,3.0,-7.4], fov 32 (eyes over the quilt edge). "above" also works:
  [-1.0,8.5,-6.2] -> [-1.5,2.8,-7.4]. Side views with headTurnL look odd (face decal sideways): avoid.
- On "Knock-knock, knock. I knew that knock": eyes go wide (look toward the door = camera left), slow push in.
- scripts/model_preview.py now takes "castFile" (projects/knock/cast.json).

## townBus (homes round 2, reviewed 2026-12-09: good)
- props item {"shape":"model","model":"townBus","pos":[3.6,0.15,zc],"rotY":90,"params":{"door":1,"snow":1,"lit":true,"sign":"TOWN SQUARE"}}
  (front faces -z; local [x,y,z] -> world [3.6+z, 0.15+y, zc-x]; keep the kerb mirror off the right-row lamp posts z 9/-17/-43/-69).
- With zc -25: narrator on the step {"pos":[7.45,-33.9],"y":1.3,"yaw":252, wave at 6 and 42}; driver "busdriver" {"pos":[1.15,-34.6],"y":2.35,"yaw":180,
  clips sitChair + headTurnR, faces dotSmile -> happyArcs}. Camera [16.1,6.35,-41.5] -> [4.6,6.15,-34.6] fov 46, houses "clear":[[19,-41.5],[19,-36]].
- Wide: camera [-7,13.5,-70] -> [4.5,4.2,-27] fov 42. Full JSON in the homes round-2 report (out/prev_homes_bus11).

## mountain round 2 (reviewed 2026-12-09: face/crack/cloud/whiteout/debris GOOD; round 3 = cliff band from plateau + scratchy wisps)
- Post-avalanche shots: keep {"type":"avalanche","start":-480} in the shot (settled, shows the crown) OR "mountain":{"slab":false}.
- Powder is on LATE_LAYER 30 (drawn by the post pipeline's late pass): falling-snow sprites in front of the cloud get painted over.
- Numbers: cliff top y 58±3.5 at z≈-239; cornice lip z≈-236 y≈63; crack z≈-250 y≈70.

## mountain round 3 (reviewed 2026-12-09: ACCEPTED). All models for knock accepted.
- Couloirs now at band-top x ≈ -76,-53,-34,-16,10,29,47,64 (none at 0). Telephoto: a column of snow caps lower-left, keep the crack tele framed on the lip.
