# Lessons

Read this file before every stage of every video and apply what it says. After each finished video, add at most five
new lessons at the top of "Open" (newest first). A lesson must name the thing to change (a file, a field, a number)
and the evidence. When a lesson has been built into the engine or a preset default, move it to "Built in".
Remove a lesson that turned out to be wrong, and say so in the report.

## Open

From The Candles Pick Your Magic (2026-12-08):
- **Every prop, house and set piece is a real, hand-built model** (the user: "for a cake, REAL MODEL, for the houses, REAL
  MODELS"). Build them in `src/engine/models/` with the kit (`kit.ts`: bevelled boxes, lathes, extrusions, tubes, merged
  per material, world-scale UVs from `mats.ts`), register them in `models`, and place them with `props` items of
  `shape: "model"`. Check each one with `scripts/model_preview.sh` and then in context with `scripts/stills.py` before the board.
- **Switch new features on in the story helper, then check final.json.** The modelled townhouses were merged into
  `townStreet.ts` as opt-in (`houses.model`, `dress`), but `street()` in make_story.py never set them, so 57 of 79 shots
  still had box houses until an in-context still showed it. After merging a set change, grep final.json for the new field.
- **Keep the target of an action in the shot.** 43_froze put the camera in front of the door that freezes, so the ice was
  behind the camera. For "X did Y to Z", frame the doer and Z together (here: the kids at left, the door at right, 3/4 view).
- **Shoot casters in profile.** `castForward` raises the right arm; with the camera on the caster's right at three-quarters,
  the arm crosses the face. Turn the caster so the camera sees the arm point across the frame at the target.
- **Final renders go to the user's GPU.** Here (no GPU, `--gl=swangle`, 4 CPUs) 3,208 frames at 1080×1440 take about 2 s
  each, 2 hours, and background commands are stopped at 2 hours. Push the studio to the user's GitHub repo and render on
  their RTX 5070 with `--gl=angle --scale=1.5` (without `--scale` the video comes out 720×960); keep cloud renders to stills and storyboards (or run them with `setsid nohup`).

From the user's sound pack (2026-11-21):
- **Use the user's 18 labelled sounds in every video**, as `sfx/usage.md` says: pops and clicks on appearances and changes,
  whooshes on whips, risers ending on reveals (`lead` = the riser's length), `transition` on changes of place or time,
  `riser_fear` before the disaster, `money` on money. They are added to the rain, fire and crowd layers, not instead of them.

From the user's frame-by-frame review and round 3 (2026-11-21, final 75.3: measured 83.5, visual 56):
- **Faces must be alive in every shot** (the user). Nobody holds one expression: everyone blinks (automatic), expressions
  change on the meaningful word, eyes look at things (`look`). Nobody lip-syncs the narration (the user, The Candles
  Pick Your Magic): it is a voice-over, so mouths stay closed except as part of an expression; make_story.py drops `talk`. The generator adds a second expression to any actor left on one.
- **Walking and running must really travel** (the user). Give the actor `to` or `path`; attach what belongs to them
  with `follow` on the effect; move the camera with them. Keep crowds out of the walker's lane.
- **Crowds have faces and move** (the user): set `mood` to fit the beat and `walk` above 0 in street scenes.
- **Never put a table or prop between two characters and the camera side-on** (the user). Use over-the-shoulder,
  then a close-up, then a front two-shot with furniture low in the frame.
- **Day scenes need haze as well as a blue sky.** Keep fog density near 0.004 with a pale blue fog colour, and add
  bloom 0.3: a clean sky without haze reads flatter than the target.
- **Caption on the face:** in any close-up, keep the chin above 62 % of the frame height (the mop shot and Grandma's
  close-up failed). Check the last frame of each close-up.
- **Reviewer scores vary by about 4 points** between runs on similar pictures. Do not read a 2-point change as real;
  compare item by item.
- **Check a patch script saved its file.** An assertion half-way through a patch aborted before writing, and a
  20-minute render started on the old shots. Verify one changed line after every patch.

From "rain-liars" round 2 (2026-11-21, final 76.6: measured 84.1, visual 59):
- **A push-in on a close-up ends on a torso.** For close-ups use a push of 8 % at most (or a sideways drift only),
  so the last frame still holds the whole head. Check the LAST frame of each close-up, not the middle one.
- **The day act is the weak act.** `DAY_SUN` and `DAY_COOL` skies read as flat grey: give day scenes a blue sky with
  cumulus (`sky.top` bluer, `cloudCover` 0.35, brighter `cloudLight`), a warm key with visible shadows, and haze.
- **One street, one square, one kitchen is too few places for 2 minutes.** Plan at least six distinct locations and
  open each with a wide or high establishing shot; use one low angle for the threat.
- **The hero's saturated top looks pasted in at night.** Lower its saturation a step, or tint characters with the
  scene (lower hemisphere light, stronger coloured key) so they take the firelight.
- **White-outs:** cap bloom on shots with many flames (`post.bloom.strength` 0.35) and keep the lightning frame's
  exposure at 1.1.

From "rain-liars" (2026-11-20, final 74.4: measured 82.7, visual 55):
- **Too few sound effects** (the user, 2026-11-21: "very less sfx"). Hit and whoosh are not enough. Every video gets
  recorded sounds for what is on screen: fetch them with `scripts/sfx_fetch.py` and place them with `sfx` on the
  shots (rain-liars went from 17 sounds to 120: rain under every cloud, fire, pops, drips, thunder, crowd).
- **Close-ups show too much torso and crop the head.** Use camera target y 4.6-4.8 and distance 7.5-8.5 for a
  close-up, so the face sits in the upper-middle and the torso takes under half the frame.
- **Night flames blow out to white discs.** Keep `flame` size at 3 or less at night, or lower its burst and halo
  gain in `src/engine/vfx/index.ts`; add a `steam` puff above each as smoke.
- **Crowds stand in one flat row; sets are bare.** Use two or three crowd bands at different depths and at least two
  props in every shot longer than 1.5 s (kitchen and street especially).
- **Day and dusk scenes are flatly lit and skies are flat.** `DUSK_MAGENTA` needs cloud cover and a key from the
  camera side; always add the street fog override to `DAY_SUN`.
- **A resolved story ends in daylight, which flattens the arc score.** Grade the coda as late afternoon (lower
  exposure, warmer key) instead of full day.
- **A long video must be rendered with `--timeout=180000`**, and storyboards in batches of about 17 frames
  (`--frames=a-b`, then rename to three-digit numbers); frame files from short ranges get two-digit names.

Earlier:
- **Scenes are too still.** Both test videos measured a frame-to-frame change of 1.3–1.7 against the target's 9.6
  (QA category "camera", 48–49 of 100). In `story.json`: push in 15–25 % on every shot instead of 8–15 %; use more
  whip-ins on new subjects; put a crowd, a moving effect (embers, flames, fireballs, rain) or a second gesture in
  every shot longer than 1.5 s.
- **Frames are too empty.** Edge density 6–9 % against the target's 13.6 % (category "detail", 50–56). Stage shots with
  crowds, props and textured walls behind the subject; avoid framings that are mostly plain ground or sky.
- **Night shots run too warm.** Warmth in the last third was 2.8–3.0 times the first third; the target's is 1.7
  (category "arc", 51–66). For night shots add `lookOverrides` with a less saturated key light
  (`"color": "#ffd8c0"`) or a lower `post.grade.gain` red, and check the storyboard's colour score.
- **Cut more often.** By this tool's detector the target has 40 cuts per minute and a mean shot of 1.46 s. One shot
  per sentence is the minimum; add cuts on clause starts and punchline words.
- **Pauses.** The stand-in voice left a median pause of 0.56–0.58 s; the target's is 0.36 s. Ask the narrator to keep
  the gaps between sentences short.

- **Characters must look like real Roblox avatars** (the user, The Candles Pick Your Magic, 2026-12-08). This overrides the
  QA checklist's "flat single-colour clothing". Give every character an `rbx` block in cast.json (src/engine/avatar/rbx.ts).
  That means: mesh hair made of chunky locks; shirts and pants with shading baked in (folds, seams, stitching, pockets,
  ribbed hems); bare skin-coloured arms under tees; sneakers; accessories (headphones, caps, beanies, glasses, bows,
  scarves, backpacks). Check them with the LineupSheet composition (eye level, frame 0 = front, 2 = three-quarter, 6 = back).
  Faces are classic Roblox decals (the user found the earlier googly-eyed faces "weird"; `src/engine/avatar/faces.ts`):
  solid black oval eyes with a shine, set close together, simple line mouths, no nose and no blush. When hair hangs over
  the eyes, lower the face with `faceY` in cast.json (the narrator uses 0.08). Hair and hats cast no shadow on the head.

- **Nobody lip-syncs** (the user, 2026-12-08): the narration is a voice-over; characters never talk on screen.
- **Night key light must come from the camera's side** (Dragons Hatch On Birthdays, 2026-12-12). A look's key light has a
  fixed direction; a camera on the other side sees every face black against the night. The dragons generator swings the
  key round per shot (`key_from_camera` in projects/dragons/make_story.py); do the same in every night generator.
- **Check close-ups against where the actor faces.** `close(x, z, side, dist)` puts the camera at (x + side, z + dist):
  for an actor facing +x it must be the side offset that is large, or you film an ear. Build-video only warns about
  backs that block the view, not about profiles.
- **People in bubbles, on dragons and on roofs:** stand them on measured spots, never guessed ones. A bubble's passenger
  stands at centre.y - 0.75 * size / 2 (give the bubble `pos`, no `from`/`f0`, when it is already round them; use
  `rider_path` for a moving one). A rider's dragon with `follow` gets only the seat offset in its y, because follow adds
  the rider's whole height. Roof spots come from `roofSpots()` (sets/wetStreet.ts).
- **Steam where fire meets water whites out the frame** when the hit is less than about 25 studs from the camera: leave
  `hit` out or aim it far away.
- **QA renders on this cloud machine are CPU-bound** (software WebGL, 4 cores): one render at a time, props `scale` 0.6
  for contact sheets (the internal render scale; it does not change the composition size).
- **Everything placed at a height needs something under it** (Dragons, 2026-12-12): the egg and cake were set at table
  height (y 2.9) four studs away from the only table, and floated in four shots. Give a prop at a height a surface
  (a `dressingExtra` table) or put it on the set's own surface, and look for floating props on the board.
- **Frame against the real frame size:** the composition is 720 x 960 (3:4), so the horizontal half-view is
  tan(fov/2) * 0.75. Before rendering a two-shot, project the faces and the prop (a 20-line script does it): a narrator
  4 studs off the camera's line at 3.5 studs is not in the frame, however the yaw is set.
- **A walking crowd turns round at the end of its box.** For a one-way flight (fleeing a flood), make the box much longer
  than the run in the shot and let it reach far behind the camera, and leave a lane clear round the camera's x.
- **An action carried over a cut keeps its absolute start** (Dragons, 2026-12-12): the egg's hatch in the second shot
  was given a guessed start after the shot's end, so the egg never hatched on screen. Write the second shot's start as
  `fr(word) - fr(cue)` (negative), and scan final.json for acts, faces and clips that start at or after the shot's last
  frame.
- **Roblox motion** (the user, 2026-12-12: "animate it using a real frame animator"): snapped 2-frame gestures and
  people frozen between gestures read as robotic. `"motion": "roblox"` in story.json follows the keyed pose with a damped
  spring (ease in, ~6 % overshoot, settle) and adds an R6 idle (breathing arms, head drift). Use it for every new video.
- **Voice cloning:** `scripts/tts_clone.py` (Chatterbox, MIT) reads a script sentence by sentence in a voice cloned
  from a ~20 s sample. Check every sentence with `scripts/clone_check.py` (whisper vs the script), redo the flagged ones
  with `--redo N,M --takes 3` and let `clone_check.py --pick` keep the best take; spell hard words for the voice in a
  `--say` file (Achoo → Ah-CHOO); measure the clone with `scripts/voice_similarity.py` (dragons: 0.97 vs 0.75 for
  Kokoro). The clone reads slower than the sample (~167 wpm): speed it with ffmpeg `rubberband` (pitch kept). Its env needs `setuptools<81` for the watermarker. Roblox Studio cannot run in
  the cloud (Windows/Mac, signed in); real Roblox avatars come in as OBJ exports from Studio, like the narrator's.
- **A camera below the water line films grey murk.** In flood shots keep the lens above level + wave amplitude + 0.6.
- **Sky bubbles near a low camera fill the frame.** Keep the `sky` area beyond the subject (or above the camera by more
  than the bubbles' size) for shots near the ground.

## Built in

- **Scenes are too still / frames too empty** (first two tests): push-ins of 15-25 %, crowds and effects in every shot. Camera rose from 48 to 78 and detail from 50-56 to 75 on rain-liars. Now the default in the story helpers (`projects/rain-liars/make_story.py`).
- **Pauses too long:** `scripts/tighten_pauses.py` shortens them in the recording.
- **Characters standing with their backs to the camera and blocking the view** (The Candles Pick Your Magic): `scripts/build-video.ts` now warns when an actor 1.6–7 studs ahead of a camera key faces away from it inside 1.8 studs of the view line.
