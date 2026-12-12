# The shot list of 'Dragons Hatch On Birthdays' (exec'd by make_story.py, which defines the helpers).
# Word indices: see words.json. Coordinates: street x = 0 centre, facades x = +-10, houses z 30 .. -150; the hill at +z.

# ================================================================ A. the world (0-62)
FLOCK = [DRAGON("fire", [0, 0, 0], pose="fly", scale=1.0, colors={"body": "#c8402a", "belly": "#f0a040"}, path=[{"f": 0, "pos": [-40, 30, -40]}, {"f": 90, "pos": [30, 34, -110]}]),
         DRAGON("wind", [0, 0, 0], pose="fly", path=[{"f": 0, "pos": [30, 26, -20]}, {"f": 90, "pos": [-25, 38, -120]}]),
         DRAGON("wind", [0, 0, 0], pose="fly", colors={"body": "#e8f4ff"}, path=[{"f": 0, "pos": [36, 30, -30]}, {"f": 90, "pos": [-18, 42, -128]}]),
         DRAGON("stone", [0, 0, 0], pose="fly", path=[{"f": 0, "pos": [-10, 24, -150]}, {"f": 90, "pos": [12, 26, -70]}])]
S("world", at(0), "sun", [], cam([0, 14, -60], [10, 38, 62], push=0.16), vfx=FLOCK, crowds=TOWN(1, walk=0.5, z0=-80, z1=-8),
  sfx=[SFX("whoosh_air", at_=0), SFX("wing_flap", at_=14, gain=-6), SFX("crowd_cheer", at_=0, dur="shot", gain=-18)])
def SIDE(x, z, length=3.4, width=1.8, extra=()):
    """the party side table the egg and cake stand on (the big table is against the window); chair2 is moved out of its way"""
    return {"hide": ["chair2"], "dressingExtra": [{"id": "sideTable", "model": "table", "params": {"length": length, "width": width, "height": 2.9, "wood": "#c8a468", "runner": "#f4f0e6", "runnerAccent": "#e05a4a"}, "pos": [x, 0, z], "rotY": 0}, *extra]}
S("egg", at(3), "kitchen", [A("kid4", 1.9, -4.6, -10, "blank", faces=[(8, "bigHappy")], clips=[("armsUp", 8)], scale=KID),   # between the cake and the egg, not behind the egg
                            A("town5", -4.2, -5.6, 30, "happyArcs"), A("town6", 3.6, -6.6, -30, "dotSmile")],
  cam([0.4, 3.2, -3.8], [2.8, 4.2, 6.5], push=0.2), vfx=[props(M("cake", [0.9, 2.9, -2.6]), M("dragonEgg", [-0.4, 2.9, -2.4], params={"stand": True}))],
  sfx=[SFX("pop_soft_in", 8), SFX("transition", at_=0)], setParams=SIDE(0.25, -2.5))
S("eggclose", at(9), "kitchen", [], cam([-0.4, 3.5, -2.4], [0.6, 4.1, 0.6], push=0.06, fov=40),
  vfx=[props(M("cake", [0.9, 2.9, -2.6]), M("dragonEgg", [-0.4, 2.9, -2.4], params={"stand": True}))], sfx=[SFX("pop_soft", 11)], setParams=SIDE(0.25, -2.5))
PAIRS = [("fireKid", "fire", {"body": "#c8302a", "belly": "#f0a040"}), ("windKid", "wind", None), ("stoneKid", "stone", None)]
S("matches", at(13), "sun", [A(k, -7.5 + i * 6.75, -6, 0, "smug", faces=[(17, "bigHappy")], scale=KID) for i, (k, _, _) in enumerate(PAIRS)],
  keys((0, [-9.0, 3.4, 4.0], [-6.9, 2.6, -6]), (0.5, [-2.2, 3.4, 4.0], [-0.15, 2.6, -6], "easeInOutSine"), (1, [4.5, 3.4, 4.0], [6.6, 2.6, -6], "easeInOutSine"), fov=44),
  vfx=[DRAGON(kd, [-7.5 + i * 6.75 + 2.2, 0, -6.6], -20, "sit", scale=0.55 if kd != "stone" else 0.45, colors=c, acts=[ACT("blink", 10)]) for i, (_, kd, c) in enumerate(PAIRS)],
  crowds=TOWN(2, z0=-80, z1=-22), sfx=[SFX("pop_b", 17), SFX("pop_c", 18)])
S("yousee", at(19), "sun", [A("kxyloc", 0, -5, 10, "smug", faces=[(20, "dotSmile")])], close(0, -5, side=-1.4, dist=7.6, whip=8), crowds=TOWN(3, z0=-80, z1=-22),
  sfx=[SFX("whoosh_short", at_=0)])
S("brave", at(21), "sun", [A("fireKid", 0, -6, 15, "grittedAngry", faces=[(24, "bigHappy")], clips=[("armsUp", 24)], scale=KID)],
  cam([1.5, 6.5, -8], [-1.5, 2.2, 6.5], push=0.2, whip=8),
  vfx=[DRAGON("fire", [3.4, 0, -9], -25, "stand", scale=1.0, colors={"body": "#c8302a", "belly": "#f0a040"}, acts=[ACT("breathe", L(24), dir=[0, 1, 0.1], dur=40)])],
  crowds=TOWN(3, z0=-80, z1=-22), sfx=[SFX("whoosh_short", at_=0), SFX("fire_breath", 24, gain=-3)])
S("heating", at(26), "lounge", [A("town5", -3.0, -3.6, 40, "happyArcs", clips=[("warmHands", 27)]), A("fireKid", 0.2, -2.6, 10, "dotSmile", clips=[("warmHands", 28)], scale=KID),
                                A("town6", 3.2, -3.4, -40, "bigHappy", clips=[("warmHands", 29)])],
  cam([0, 3.0, -6], [1.8, 4.6, 7.0], push=0.2), vfx=[DRAGON("fire", [0, 0, -8.6], 0, "lie", scale=0.7, colors={"body": "#c8302a", "belly": "#f0a040"}, acts=[ACT("blink", 22)])],
  sfx=[SFX("transition", at_=0), SFX("fire", at_=0, dur="shot", gain=-12), SFX("pop_soft", 31)])
WIND_RIDE = [{"f": 0, "pos": [0, 6, -70]}, {"f": 50, "pos": [0, 6.5, -2]}]
FAST_PATH = [{"f": 0, "pos": [0, -70], "y": 7.2}, {"f": 50, "pos": [0, -2], "y": 7.7}]
S("fast", at(32), "sun", [A("windKid", 0, -70, 0, "bigHappy", clips=[HELD("sitChair"), ("armsUp", 34)], scale=KID, contactShadow=0, path=FAST_PATH)],
  keys((0, [3.5, 6.0, 8], [0, 7, -40]), (1, [3.5, 7.0, 10], [0, 7.5, -2], "linear"), fov=50),
  vfx=[RIDE(FAST_PATH)], crowds=TOWN(4, z0=-90, z1=-10),
  sfx=[SFX("whoosh_air", at_=2), SFX("wing_flap", at_=10, gain=-6)])
BUS_PATH = [{"f": 0, "pos": [2.4, -40], "y": 5.6}, {"f": 40, "pos": [2.4, -16], "y": 5.8}]
S("bus", at(37), "sun", [A("windKid", 2.4, -40, 0, "laugh", clips=[HELD("sitChair"), ("wave", 39)], scale=KID, contactShadow=0, path=BUS_PATH)],
  keys((0, [6.2, 7.4, -24], [0.6, 5.8, -40]), (1, [6.2, 7.4, -2], [0.6, 5.8, -17], "linear"), fov=50),
  vfx=[props(M("townBus", [-3.6, 0.15, -30], -90, {"door": 0, "lit": False, "sign": "TOWN SQUARE"}, keys=[{"f": 0, "pos": [-3.6, 0.15, -36]}, {"f": 40, "pos": [-3.6, 0.15, -20]}])),
       RIDE(BUS_PATH)],
  crowds=[crowd([7.8, -70, 10.6, -32], 12, "town", -90, 0, 5, mood="happy")], sfx=[SFX("bus_engine", at_=0, dur="shot", gain=-10), SFX("whoosh_quick", 39)])
S("strong", at(42), "sun", [A("stoneKid", -2.2, -6, 20, "smug", faces=[(46, "bigHappy")], clips=[("armsUp", 45)], scale=KID)],
  cam([0.5, 3.6, -7], [-1.0, 2.0, 6.5], push=0.2, shake=IMPACT(L(45), 0.6)),
  vfx=[DRAGON("stone", [2.8, 0, -9.5], -15, "stand", acts=[ACT("stomp", L(45))])], crowds=TOWN(5, z0=-80, z1=-22),
  sfx=[SFX("rumble_step", 45, gain=-2), SFX("pop_c", 46)])
S("parks", at(47), "sun", [A("town3", 1.8, -22, -20, "hollowShock", faces=[(50, "deadpan")])],
  cam([4.4, 3.0, -13], [-3.2, 5.6, 5.0], push=0.12),
  vfx=[DRAGON("stone", [5.0, 0, -9], 0, "lie", scale=1.5, acts=[ACT("blink", 25)]),
       props(M("littleCar", [5.4, 0, -20], 90, {"state": "crushed"}), M("littleCar", [5.4, 0, -44], 90, {"color": "#3a6ab0"}), M("littleCar", [-5.4, 0, -36], -90, {"color": "#c8a040"}))],
  crowds=TOWN(6, z0=-90, z1=-48), sfx=[SFX("pop_soft_in", 48), SFX("rumble_step", 49, gain=-12)])
S("rule", at(52), "sun", [A("kid5", -3.2, -6.5, 25, "blank", scale=KID), A("kid6", 3.0, -6.2, -30, "worried", scale=KID)],
  cam([0, 3.6, -9], [1.5, 4.4, 4.5], push=0.22), vfx=[props(M("noSwapsSign", [0, 0, -9.5], 0))], crowds=TOWN(7, z0=-80, z1=-24), sfx=[SFX("click", 56)])
S("noswaps", at(57), "sun", [], cam([0, 4.6, -9.5], [0.4, 4.6, -5.2], push=0.06, whip=-6), vfx=[props(M("noSwapsSign", [0, 0, -9.5], 0))], sfx=[SFX("whoosh_short", at_=0), SFX("pop", 58)])
S("asked", at(59), "hall", [A("kxyloc", 1.0, -3.6, -12, "worried", faces=[(61, "nervous")], clips=[("plead", 60)]), A("mayor", -1.8, -8.2, 15, "deadpan", clips=[("shakeHead", 61)])],
  cam([-0.2, 4.6, -5.4], [0.9, 4.9, 4.4], push=0.08), sfx=[SFX("transition", at_=0), SFX("pop_soft", 62)])

# ================================================================ B. the painting (63-97)
S("weird", at(63), "hall", [A("kid4", -2.6, -2.5, 180, "blank", scale=KID), A("kxyloc", 0.4, -2.0, 15, "blank", faces=[(65, "nervous")]), A("kid5", 3.0, -2.6, 185, "blank", scale=KID)],
  close(0.4, -2.0, side=-1.4, dist=7.6, whip=10), sfx=[SFX("whoosh_air", at_=0)])
S("hallwide", at(68), "hall", [A("kid4", -2.6, -4.5, 180, "blank", scale=KID), A("kxyloc", 0.4, -4.0, 185, "blank"), A("kid5", 3.0, -4.6, 175, "blank", scale=KID)],
  cam([0, 6.5, -10], [6.0, 7.5, 10.0], push=0.22), sfx=[SFX("transition", at_=0)])
S("painting", at(72), "hall", [A("kid4", -2.6, -4.5, 180, "blank", clips=[("lookUp", 70)], scale=KID), A("kxyloc", 0.4, -4.0, 185, "blank", clips=[("lookUp", 71)]),
                               A("kid5", 3.0, -4.6, 175, "blank", clips=[("lookUp", 72)], scale=KID)],
  cam([0, 7.5, -11], [-2.4, 7.2, 4.0], push=0.18), sfx=[SFX("loading_soft", 74, gain=-8)])
S("ago", at(79), "hallDream", [], cam([0, 7.5, -11], [0, 7.5, -0.5], push=0.12), sfx=[SFX("transition", at_=0), SFX("riser_fear", at_=0, gain=-12)])
S("underwater", at(82), "hallDream", [], cam([-1.5, 5.8, -11], [-1.2, 6.0, -5.5], push=0.1, rise=0.6), sfx=[SFX("splash", 86, gain=-16)])
S("moons", at(87), "hallDream", [], cam([1.0, 9.2, -11], [0.6, 8.6, -6.0], push=0.12), sfx=[SFX("bell_pop", 93, gain=-6)])
S("nobody", at(95), "hall", [A("mayor", -3.2, -5.0, 20, "blank", clips=[("shrugOut", 96)]), A("pell", 0, -5.4, 0, "worried", clips=[("shrugOut", 96)]),
                             A("town1", 3.2, -4.8, -15, "blank", clips=[("shrugOut", 97)])],
  cam([0, 4.6, -5], [0.8, 5.0, 6.5], push=0.2), sfx=[SFX("pop_soft_in", 97)])

# ================================================================ C. Pip (98-149)
S("andme", at(98), "kitchen", [A("kxyloc", 0, -4, 10, "deadpan", faces=[(99, "blank")])], close(0, -4, side=-1.4, dist=7.6, whip=-8), sfx=[SFX("whoosh_short", at_=0)])
EGG = [0.2, 2.9, -3.0]
S("birthday", at(100), "kitchen", [A("kxyloc", -1.0, -5.0, 10, "worried", faces=[(105, "nervous")]), A("grandpa", 2.4, -5.4, -15, "happyArcs")],   # behind the egg table, faces above the egg
  cam([0.7, 3.9, -3.6], [0.8, 5.2, 6.5], push=0.22),
  vfx=[props(M("cake", [1.6, 2.9, -3.4])), DRAGON("pip", EGG, 0, "egg", acts=[ACT("hatch", L(105), pop=L(107))])], sfx=[SFX("loading_soft", 104, gain=-6)], setParams=SIDE(0.9, -3.2, length=3.2))
S("pip", at(106), "kitchen", [A("kxyloc", -1.0, -5.0, 10, "hollowShock", faces=[(107, "bigHappy")])],
  cam([0.2, 3.6, -3], [1.0, 4.1, 1.4], push=0.06), vfx=[props(M("cake", [1.6, 2.9, -3.4])), DRAGON("pip", EGG, 20, "egg", acts=[ACT("hatch", fr(105) - fr(106), pop=L(107))])],   # the same hatch as the shot before, carried over the cut: the cap pops on "Pip"
  sfx=[SFX("bell_pop", 107)], setParams=SIDE(0.9, -3.2, length=3.2))
S("hamster", at(108), "kitchen", [A("kxyloc", 0, -4, 10, "dotSmile", faces=[(113, "happyArcs")], clips=[HELD("presentPlate")])],
  cam([-0.5, 3.6, -2.6], [0.9, 4.0, 1.2], push=0.06), vfx=[PIP_ON(0, "palm", acts=[ACT("look", 0, at=[1.0, 4.0, 1.5]), ACT("blink", 22)])], sfx=[SFX("pop_soft_in", 113)])
S("pencil", at(114), "kidroom", [], cam([0, 3.4, -4.2], [1.0, 4.6, -1.2], push=0.08, fov=40),
  vfx=[props(M("pencilCase", [0, 2.9, -4.2], 10)), DRAGON("pip", [-0.0035, 2.985, -4.2197], -80, "lie", acts=[ACT("sleep", 0)])], sfx=[SFX("transition", at_=0)])
S("water", at(120), "kitchen", [A("kxyloc", 0.8, -5.2, 0, "blank", faces=[(123, "deadpan")])],
  cam([0.4, 3.3, -3.4], [0.2, 3.9, 3.8], push=0.08),
  vfx=[props(M("waterGlass", [-1.1, 2.9, -3.2], params={"fill": 0.75}, scale=1.5)), DRAGON("pip", [-0.4, 2.9, -3.0], 90, "stand", path=[{"f": L(122), "pos": [-0.4, 2.9, -3.0]}, {"f": L(122) + 14, "pos": [1.6, 2.9, -2.8]}],
                                                    acts=[ACT("look", 0, at=[-1.1, 3.2, -3.2]), ACT("run", L(122))])], setParams=SIDE(0.3, -3.0, length=3.8),
  sfx=[SFX("whoosh_quick", 122)])
S("nofire", at(124), "kitchen", [A("kxyloc", 0, -4, 10, "deadpan", clips=[HELD("presentPlate")])],
  cam([-0.4, 3.7, -2.6], [1.2, 4.1, 1.4], push=0.06), vfx=[PIP_ON(0, "palm", acts=[ACT("breathe", L(127), dur=14, fizzle=True)])], sfx=[SFX("pop_soft", 128)])
S("sneezes", at(129), "kitchen", [A("kxyloc", 0, -4, 10, "blank", faces=[(131, "dotSmile")], clips=[HELD("presentPlate")])],
  cam([-0.4, 3.8, -2.6], [1.2, 4.2, 1.4], push=0.06), vfx=[PIP_ON(0, "palm", acts=[ACT("sneeze", L(130))]), BUBBLES(burst={"f0": L(130) + 4, "from": "pip", "count": 6, "sizes": [0.12, 0.3]})],
  sfx=[SFX("bloop", 130), SFX("pop_soft_in", 131)])
S("neverpop", at(132), "kitchen", [A("kxyloc", -1.2, -1.4, 25, "blank", clips=[("lookUp", 133)]), A("grandpa", 2.0, -1.8, -30, "dotSmile", clips=[("lookUp", 134)])],
  cam([0.4, 5.2, -1.6], [0.5, 4.4, 9.6], push=0.08, fov=52), setParams={"hide": ["chair2"]}, vfx=[BUBBLES(room={"count": 14, "box": [[-6, 2, -8], [6, 9, 2]]})], sfx=[SFX("bloop", 134, gain=-4)])
FORK_B = [-2.35, 4.3, -0.75]   # a bubble just beyond the reaching right hand (narrator at (0.6, -3.0) facing yaw -30): the fork meets its skin
S("fork", at(136), "kitchen", [A("kxyloc", 0.6, -3.0, -30, "grittedAngry", faces=[(140, "blank")], clips=[("reachForward", 138)])],
  cam([-0.65, 3.9, -2.25], [-4.0, 5.0, 2.0], push=0.06), setParams={"hide": ["chair2"]},
  vfx=[BUBBLES(items=[{"pos": FORK_B, "size": 0.9}], poke={"f": L(139), "at": FORK_B}), held(M("fork", [0, 0, 0], scale=1.3), 0, offset=(-0.5, -1.75, 0.45))], sfx=[SFX("pop_soft", 140), SFX("bloop", 140, gain=-6)])
S("pepper", at(141), "kitchen", [A("kxyloc", 0, -4, 10, "smug", clips=[HELD("presentPlate")])],
  cam([-0.4, 3.8, -2.6], [1.2, 4.2, 1.4], push=0.06),
  vfx=[PIP_ON(0, "palm", acts=[ACT("twitch", L(143))]), props(M("pepperPot", [-1.6, 3.4, -2.0], -20, keys=[{"f": 0, "pos": [-2.6, 3.0, -1.6]}, {"f": L(142), "pos": [-1.4, 3.9, -2.0]}])),
       {"type": "pepperPuff", "at": [-1.4, 4.15, -2.0], "f": L(143), "dir": [0.1, 1, 0], "power": 0.7}], sfx=[SFX("whoosh_quick", 142), SFX("pop_c", 143)])
S("hour", at(144), "kitchen", [A("grandpa", 1.9, -2.6, -30, "dotSmile", faces=[(148, "eyesClosedTalk")], clips=[HELD("sitChair")], y=0),
                              A("kxyloc", -0.9, -1.2, 30, "deadpan", clips=[HELD("presentPlate")])],
  cam([0.5, 4.2, -2.0], [0.7, 4.6, 9.0], push=0.1, fov=52),
  setParams={"hide": ["chair2"], "dressingExtra": [{"id": "gpChair", "model": "chair", "params": {"wood": "#c8a468", "cushion": "#4a8ad0"}, "pos": [1.9, 0, -2.6], "rotY": -30}]}, vfx=[PIP_ON(1, "palm", acts=[ACT("sneeze", 4), ACT("sneeze", 24), ACT("sneeze", 44)]),
                                                    BUBBLES(room={"count": 60, "box": [[-10, 1, -10], [10, 10, 3]]})],
  sfx=[SFX("clock_tick", at_=0, gain=-6), SFX("bloop", at_=4, gain=-6), SFX("bloop", at_=24, gain=-6)])

# ================================================================ D. Hugo (150-167)
HUGO_D = [3.0, 0, -22]
S("hugo", at(150), "sun", [A("hugo", -1.6, 4.0, 10, "smug", faces=[(153, "bigHappy")], clips=[("armsUp", 153)], scale=KID)],
  cam([1, 11, -16], [-4.0, 3.5, 12.5], push=0.1, fov=55),
  vfx=[DRAGON("hugo", HUGO_D, -10, "stand", acts=[ACT("breathe", L(155), dir=[0, 1, 0.05], dur=50)])],
  crowds=[crowd([-9, -16, -4, -4], 12, "town", 40, 0.8, 8, mood="cheer"), crowd([4, -12, 9, -4], 10, "town", -40, 0.8, 9, mood="cheer")],
  sfx=[SFX("fire_breath", 155), SFX("crowd_cheer", 153, dur="shot", gain=-6)])
S("years", at(156), "sun", [], cam([2.5, 10, -22], [1, 4.5, 4], push=0.1, fov=52), vfx=[DRAGON("hugo", HUGO_D, -10, "stand", acts=[ACT("look", 0, at=[0, 3, 10])])],
  crowds=[crowd([-9, -16, 9, -5], 26, "town", 180, 0.6, 10, mood="cheer")], sfx=[SFX("rumble_step", 157, gain=-8)])
S("soap", at(159), "sun", [A("hugo", 0, -6, 10, "laugh", clips=[("pointAt", 161), ("laughLoop", 162)], scale=KID)],
  close(0, -6, side=1.6, dist=7.4, ty=4.0, h=4.3), sfx=[SFX("pop_b", 162)])
S("everyone", at(163), "sun", [A("kxyloc", 0, -4, 0, "deadpan", faces=[(167, "blank")]), A("kid4", -4.0, -8, 30, "laugh", clips=[("pointAt", 165)], scale=KID),
                               A("kid6", 3.6, -8.5, -30, "laugh", clips=[("laughLoop", 164)], scale=KID), A("stoneKid", -1.2, -10, 10, "laugh", clips=[("pointAt", 166)], scale=KID)],
  cam([0, 4.2, -5], [-1.2, 4.8, 4.2], push=0.18), vfx=[PIP_ON(0, "shoulder", acts=[ACT("sneeze", L(166))]), BUBBLES(burst={"f0": L(166) + 4, "from": "pip", "count": 1, "sizes": [0.25, 0.25]})],
  crowds=TOWN(11, mood="laugh", z0=-70, z1=-16), sfx=[SFX("pop_c", 167), SFX("bloop", 166, gain=-6)])

# ================================================================ E. Grandpa (168-178)
S("grandpa", at(168), "corner", [A("grandpa", -1.0, -4.0, 30, "neutralTalk", clips=[HELD("sitChair")]), A("kxyloc", 2.6, -1.6, -70, "blank", clips=[HELD("sitGround")])],
  cam([0.4, 3.4, -3], [2.8, 4.4, 6.0], push=0.2), vfx=[PIP_ON(1, "shoulder", acts=[ACT("blink", 18)])], sfx=[SFX("transition", at_=0)])
S("bigdays", at(173), "corner", [A("grandpa", -1.0, -4.0, 30, "eyesClosedTalk", faces=[(177, "neutralTalk")], clips=[HELD("sitChair")])],
  close(-1.0, -4.0, side=1.2, dist=7.2, ty=3.9, h=4.2), sfx=[SFX("riser", 178, lead=1.84, gain=-6)])

# ================================================================ F. the rain (179-250)
S("rain", at(179), "rainday", [], cam([0, 8, -60], [7, 14, 22], push=0.15), vfx=[RAIN(1.0)], crowds=TOWN(12, mood="worried", walk=0.6, z0=-70, z1=-14),
  sfx=[SFX("transition", at_=0), SFX("rain_heavy", at_=0, dur="shot", gain=-6), SFX("thunder", 182, gain=-6)])
S("ninedays", at(183), "kitchenRain", [], cam([-12.0, 6.4, -6.0], [-6.5, 6.2, -1.8], push=0.08, fov=42),
  vfx=[props(M("calendar", [-14.6, 6.4, -6.2], 90, {"crossed": 9}, keys=[{"f": 0, "scale": 1}]))],
  sfx=[SFX("rain_light", at_=0, dur="shot", gain=-8), SFX("pop_soft", 186), SFX("clock_tick", at_=0, gain=-8)])
S("tenth", at(188), "rainday", [], cam([0, 6, -150], [6, 26, -60], push=0.12), vfx=[RAIN(1.2), FLOOD(0.0, front=[{"f": 0, "z": -200}, {"f": 60, "z": -140}])],
  sfx=[SFX("rain_heavy", at_=0, dur="shot", gain=-6), SFX("flood_rush", 190, dur="shot", gain=-8)])
S("river", at(191), "rainday", [], cam([0, 2.0, -40], [2.0, 3.2, 4], push=0.12, shake=RUMBLE(0, 40, 0.3)),
  vfx=[RAIN(1.2), FLOOD([{"f": 0, "y": 0.0}, {"f": 50, "y": 1.6}], front=[{"f": 0, "z": -80}, {"f": 45, "z": -8}])],
  crowds=[crowd([-8, -46, -1.2, 90], 20, "town", 0, 0, 13, mood="scream", walk=1.0, walkDir=0, run=True),   # a lane left clear for the camera
          crowd([5.0, -46, 8, 90], 16, "town", 0, 0, 14, mood="scream", walk=1.0, walkDir=0, run=True)],
  sfx=[SFX("flood_rush", at_=0, dur="shot", gain=-2), SFX("crowd_panic", at_=0, dur="shot", gain=-12)])
S("dryup", at(196), "rainday", [A("hugo", -4.6, -18.5, 175, "grittedAngry", clips=[("pointAt", 197)], scale=KID)],
  cam([0.5, 9.0, -24], [-6.0, 4.2, -50], push=0.05, fov=50),
  vfx=[RAIN(1.2), DRAGON("hugo", [1.5, 0, -12], 180, "stand", acts=[ACT("breathe", L(199), at=[1.5, 1.8, -23], dur=60)]),
       FLOOD(1.8)],
  sfx=[SFX("fire_breath", 199), SFX("hiss", 201, gain=-2), SFX("rain_heavy", at_=0, dur="shot", gain=-8)])
S("putout", at(204), "rainday", [],
  cam([1.5, 14.5, -21], [-4.0, 13.5, -36], push=0.06), vfx=[RAIN(1.4), DRAGON("hugo", [1.5, 0, -12], 180, "stand", acts=[ACT("out", L(206))]), FLOOD(1.9)],
  sfx=[SFX("hiss", 207, gain=-4), SFX("pop_soft", 208), SFX("rain_heavy", at_=0, dur="shot", gain=-8)])
WINDS = [DRAGON("wind", [-6 + 6 * i, 9 + (i % 2), -30 - 3 * i], 180, "fly", acts=[ACT("blow", 18 + 4 * i, dir=[0, -0.3, -1])], colors=c)
         for i, c in enumerate([None, {"body": "#9ad0f0"}, {"body": "#e8f4ff"}])]
S("blow", at(209), "rainday", [], cam([0, 6, -40], [9, 12, -6], push=0.15), vfx=[RAIN(1.2), *WINDS, FLOOD(2.0)], sfx=[SFX("wind_dark", 213, dur="shot", gain=-6), SFX("wing_flap", at_=0, gain=-10)])
S("waves", at(218), "rainday", [], cam([-2, 3, -40], [6, 4.5, -18], push=0.12), vfx=[RAIN(1.2), FLOOD(2.1, waveDir=[0, 1], waveLength=18, waves=[{"f": 0, "amp": 0.8}, {"f": 20, "amp": 1.4}], debris=10)],
  sfx=[SFX("wave_crash", 219, gain=-2)])
S("bigger", at(221), "rainday", [A("town2", 6.5, -18, -40, "scream", y=2.6)], cam([5.0, 4.8, -19.0], [-2.5, 6.2, -6.0], push=0.08, shake=IMPACT(L(222), 0.8)),   # above the crest (water up to y 4.8), not under it; she turns to us screaming
  vfx=[RAIN(1.2), FLOOD(2.2, waveDir=[0, 1], waveLength=18, waves=[{"f": 0, "amp": 1.4}, {"f": L(222), "amp": 2.6}], debris=10)], sfx=[SFX("wave_crash", 221, gain=0), SFX("splash", 222)])
# the riders keep their seats: the same straight two-key paths as their dragons (a dragon's two-key path is linear too)
S("stone", at(223), "rainday", [A("town1", -2.5, -12, 0, "worried", clips=[HELD("sitGround")], y=4.6, path=[{"f": 0, "pos": [-2.5, -12], "y": 4.6}, {"f": 60, "pos": [-2.5, -6], "y": 4.6}]),
                                A("town4", 2.5, -18, 0, "nervous", clips=[HELD("sitGround")], y=4.2, path=[{"f": 0, "pos": [2.5, -18], "y": 4.2}, {"f": 60, "pos": [2.5, -12], "y": 4.2}])],
  cam([0, 3, -18], [7, 6, 2], push=0.15),
  vfx=[RAIN(1.2), FLOOD(2.4), DRAGON("stone", [-2.5, 0, -12], 0, "wade", bob=0, path=[{"f": 0, "pos": [-2.5, 0, -12]}, {"f": 60, "pos": [-2.5, 0, -6]}]),
       DRAGON("stone", [2.5, 0, -18], 0, "wade", bob=0, colors={"body": "#7a8078"}, path=[{"f": 0, "pos": [2.5, 0, -18]}, {"f": 60, "pos": [2.5, 0, -12]}])],
  sfx=[SFX("rumble_step", 226, gain=-6), SFX("splash", 228, gain=-8)])
S("sank", at(231), "rainday", [], cam([0, 3, -10], [6, 5, 8], push=0.1),
  vfx=[RAIN(1.2), FLOOD(2.5, splashes=[{"f": L(232) + 2, "pos": [-2.5, 2.5, -6], "size": 7}, {"f": L(232) + 6, "pos": [2.5, 2.5, -12], "size": 7}]),
       DRAGON("stone", [-2.5, 0, -6], 0, "wade", acts=[ACT("sink", L(232))]), DRAGON("stone", [2.5, 0, -12], 0, "wade", acts=[ACT("sink", L(232) + 4)])],
  sfx=[SFX("splash", 232), SFX("splash", 232, gain=-4)])
S("likestones", at(233), "rainday", [], cam([0, 3.2, -6], [1.5, 3.6, 1.5], push=0.06),
  vfx=[RAIN(1.2), FLOOD(2.5), DRAGON("stone", [0, 0, -6], 10, "wade", acts=[ACT("sink", -200), ACT("blink", 20)]), BUBBLES(items=[{"f0": 4, "from": [0.4, 2.5, -5], "size": 0.55}, {"f0": 13, "from": [-0.3, 2.5, -5.4], "size": 0.4}, {"f0": 21, "from": [0.8, 2.5, -4.6], "size": 0.65}])],   # blub, blub, blub
  sfx=[SFX("bloop", 234, gain=-4)])

# ================================================================ G. the night (235-286)
S("bynight", at(235), "night", [], cam([0, 6, -60], [4, 30, 98], to=[3.2, 28.6, 89.0]), vfx=[RAIN(1.4), FLOOD(NIGHT_WATER)], crowds=ROOF_CROWDS("worried"),
  sfx=[SFX("transition", at_=0), SFX("rain_heavy", at_=0, dur="shot", gain=-4), SFX("thunder", 238, gain=-8)])
S("rising", at(245), "night", [], cam([8, 6.8, -40], [-3, 8.4, -10], push=0.08),   # just above the rising water (6.4 -> 7.0) vfx=[RAIN(1.4), FLOOD([{"f": 0, "y": NIGHT_WATER - 0.4}, {"f": 60, "y": NIGHT_WATER + 0.2}])],
  sfx=[SFX("flood_rush", at_=0, dur="shot", gain=-6), SFX("riser_fear", 245, gain=-10)])
rx, ry, rz, ryaw = roof("narrator")
S("shaking", at(251), "night", [A("kxyloc", rx, rz, ryaw, "worried", faces=[(256, "nervous")], y=ry), A("grandpa", rx, rz + 3, ryaw, "blank", y=ry)],
  cam([rx, ry + 4.4, rz + 1.5], [rx + 7, ry + 5.2, rz - 3], push=0.15), vfx=[RAIN(1.4), FLOOD(NIGHT_WATER + 0.2), PIP_ON(0, "hood", acts=[ACT("shiver", 0)])],
  sfx=[SFX("rain_heavy", at_=0, dur="shot", gain=-8)])
S("sneezed", at(257), "night", [A("kxyloc", rx, rz, ryaw, "blank", y=ry)], close(rx, rz, side=7.0, dist=-1.4, y=ry, ty=4.8),
  vfx=[RAIN(1.4), PIP_ON(0, "hood", acts=[ACT("shiver", 0), ACT("sneeze", L(259))]), BUBBLES(burst={"f0": L(259) + 4, "from": "pip", "count": 1, "sizes": [0.18, 0.18]})],
  sfx=[SFX("bloop", 259)])
S("tiny", at(260), "night", [], keys((0, [rx + 3, ry + 5.5, rz + 2], [rx, ry + 6, rz]), (1, [rx + 3, ry + 9, rz + 2], [rx, ry + 16, rz - 1], "easeInOutSine"), fov=45),
  vfx=[RAIN(1.4), BUBBLES(items=[{"f0": -10, "from": [rx, ry + 5.4, rz], "size": 0.2, "path": [{"f": 0, "pos": [rx, ry + 5.6, rz]}, {"f": 60, "pos": [rx - 0.5, ry + 15, rz - 1]}], "glow": 1}])],
  sfx=[SFX("loading_soft", 263, gain=-8)])
S("thought", at(268), "hallDream", [], cam([0.6, 8.8, -11], [0.4, 8.2, -4.0], push=0.12), sfx=[SFX("transition", at_=0)])
S("werent", at(274), "hallDream", [], cam([0.6, 9.0, -11], [0.6, 9.0, -8.2], push=0.08), sfx=[SFX("riser", 276, lead=1.84, gain=-6)])
S("bigdays2", at(277), "night", [A("grandpa", rx, rz + 3, ryaw + 60, "eyesClosedTalk", faces=[(282, "neutralTalk")], y=ry)],
  close(rx, rz + 3, side=5.0, dist=-5.2, y=ry, ty=4.6), vfx=[RAIN(1.4)])
S("understood", at(283), "night", [A("kxyloc", rx, rz, ryaw, "hollowShock", faces=[(286, "grittedAngry")], y=ry)],
  close(rx, rz, side=7.2, dist=1.4, y=ry), vfx=[RAIN(1.4), PIP_ON(0, "hood", acts=[ACT("shiver", 0)])], sfx=[SFX("riser_burst", 286, lead=2.31, gain=-4)])

# ================================================================ H. the sneezes (287-346)
S("pepperout", at(287), "night", [A("grandpa", rx, rz + 3, ryaw + 60, "smug", clips=[("presentPlate", 290)], y=ry), A("kxyloc", rx, rz, ryaw, "blank", faces=[(293, "dotSmile")], y=ry)],
  cam([rx, ry + 4.2, rz + 1.8], [rx + 9.0, ry + 5.4, rz + 0.6], push=0.12), vfx=[RAIN(1.4), held(M("pepperPot", [0, 0, 0]), 0, offset=(-0.5, -1.65, 0.5), rot=(90, 0, 0))], sfx=[SFX("pop_soft_in", 291)])
S("pipsneeze", at(294), "night", [A("kxyloc", rx, rz, ryaw, "blank", clips=[HELD("presentPlate")], y=ry)],
  close(rx, rz, side=6.0, dist=1.8, y=ry, ty=4.2), vfx=[RAIN(1.2), PIP_ON(0, "palm", acts=[ACT("sneeze", L(295))]), BUBBLES(burst={"f0": L(295) + 4, "from": "pip", "count": 1, "sizes": [0.4, 0.4]})],
  sfx=[SFX("bloop", 295)])
S("grape", at(296), "night", [A("kxyloc", rx, rz, ryaw, "blank", faces=[(302, "deadpan")], y=ry)], close(rx, rz, side=6.5, dist=-1.2, y=ry, ty=5.0),
  vfx=[RAIN(1.2), BUBBLES(items=[{"f0": -40, "from": [rx, ry + 5.4, rz - 1.4], "size": 0.4, "path": [{"f": 0, "pos": [rx + 0.4, ry + 5.2, rz - 1.4]}, {"f": 60, "pos": [rx + 0.8, ry + 6.2, rz - 1.2]}]}])])
S("notenough", at(303), "night", [A("kxyloc", rx, rz, ryaw, "deadpan", y=ry), A("grandpa", rx, rz + 3, ryaw + 60, "worried", y=ry)],
  cam([rx - 2, ry + 1, rz + 1.5], [rx + 10, ry + 7, rz + 8], push=0.12), vfx=[RAIN(1.4), FLOOD(NIGHT_WATER + 0.4)], sfx=[SFX("flood_rush", at_=0, dur="shot", gain=-10)])
S("shook", at(305), "night", [A("kxyloc", rx, rz, ryaw, "grittedAngry", clips=[("shakePot", 306)], y=ry)],
  close(rx, rz, side=7.0, dist=2.0, y=ry, ty=4.4),
  vfx=[RAIN(1.2), held(M("pepperPot", [0, 0, 0]), 0, offset=(-0.5, -1.75, 0.0), rot=(180, 0, 0)),
       {"type": "pepperPuff", "at": [rx + 2.4, ry + 4.4, rz + 1.5], "f": L(306), "every": 6, "times": 4, "dir": [-0.68, 0.35, -0.73]},
       PIP_ON(0, "shoulder", acts=[ACT("twitch", L(307))])], sfx=[SFX("whoosh_quick", 306), SFX("whoosh_quick", 308)])
# each sneeze is read "Ah... CHOO"; the last number is when its CHOO starts, in seconds after the word starts
# (measured on the loudness of the cloned narration; measure again if the narration changes). Pip winds up during
# the "Ah" (the act's 14-frame wind-up) and snaps, sprays and pops on the CHOO.
ACHOO = [(310, 2.5, 6, IMPACT, 0.52), (311, 6, 10, IMPACT, 0.46), (312, 10, 18, IMPACT, 0.62)]
for k, (w, size, n, sh, choo) in enumerate(ACHOO):
    c = max(2, round(choo * 30))
    S(f"achoo{k + 1}", at(w), "night", [A("kxyloc", rx, rz, ryaw, "hollowShock" if k < 2 else "scream", y=ry)],
      cam([rx, ry + 5, rz], [rx + 9 + 4 * k, ry + 4 + 2 * k, rz - 3 - 5 * k], push=0.05, shake=sh(c + 2, 0.3 + 0.25 * k)),
      vfx=[RAIN(1.2), PIP_ON(0, "shoulder", acts=[ACT("sneeze", c)]), BUBBLES(burst={"f0": c + 2, "from": "pip", "count": n, "sizes": [size * 0.4, size]})],
      sfx=[SFX("bloop", at_=c + 2), SFX(["pop_b", "pop_c", "pop"][k], at_=c + 2, gain=-4)] + ([SFX("whoosh_air", at_=c)] if k == 2 else []))
CAR_B = [{"f0": -10, "from": [x, 12, z], "size": 9, "glow": 0.6} for x, z in [(-4, -20), (5, -34), (-3, -50), (4, -66)]]
S("cars", at(313), "night", [], cam([0, 12, -30], [8.5, 15, 6], push=0.12), vfx=[RAIN(1.4), FLOOD(NIGHT_WATER), BUBBLES(items=CAR_B)], crowds=ROOF_CROWDS("stunned"),
  sfx=[SFX("bloop", 314, gain=-2), SFX("bloop", 316, gain=-4)])
HOUSE_B = [{"f0": -10, "from": [x, 22, z], "size": 22, "glow": 0.6} for x, z in [(-14, -30), (14, -60), (-14, -95)]]
S("houses", at(318), "night", [], cam([0, 18, -55], [2.5, 11, 24], push=0.15), vfx=[RAIN(1.4), FLOOD(NIGHT_WATER), BUBBLES(items=HOUSE_B)], crowds=ROOF_CROWDS("cheer", cheer=0.6),
  sfx=[SFX("bloop", 320, gain=0), SFX("riser", 322, lead=1.84, gain=-8)])
fx, fy, fz, fyaw = roof("family")
# the bubble comes down over the family on their ridge, settles with a squash on "scooped", holds, then lifts them away
SIZE_F, FLOOR_F = 8, 0.75; CY = fy + FLOOR_F * SIZE_F / 2; at(323); sh = L(324) - 18
LIFT = [{"f": 0 + sh, "pos": [fx + 1, CY + 9, fz + 1]}, {"f": 18 + sh, "pos": [fx, CY, fz], "stop": True}, {"f": 26 + sh, "pos": [fx, CY, fz], "stop": True},
        {"f": 70 + sh, "pos": [fx + 1.5, CY + 9, fz + 8]}, {"f": 120 + sh, "pos": [fx + 3, CY + 22, fz + 26]}]
FAM = [("town1", 0.0, -1.5, ("wave", 32)), ("town2", 0.5, 0.0, ("armsUp", 27)), ("kid5", 0.0, 1.5, ("cheerLoop", 28))]
S("scooped", at(323), "night", [A(c, fx + dx, fz + dz, fyaw, "hollowShock", faces=[(327, "bigHappy")], clips=[("lookUp", -1000), (cl, -(1000 + f + sh))],
                                  scale=KID if c.startswith("kid") else 1, contactShadow=0,
                                  path=[{"f": -60, "pos": [fx + dx, fz + dz], "y": fy}] + rider_path(LIFT, SIZE_F, FLOOR_F, dx, dz, 26 + sh, 120 + sh))
                                for c, dx, dz, (cl, f) in FAM],
  cam([fx, fy + 3.2, fz], [fx + 9.5, fy + 5.0, fz + 6.5], push=0.05, rise=5, pan=[fx + 0.5, fy + 8.0, fz + 1.5]), vfx=[RAIN(1.2), FLOOD(NIGHT_WATER), BUBBLES(glow=0.5, items=[{"size": SIZE_F, "floor": FLOOR_F, "path": LIFT, "seed": 3}])],
  sfx=[SFX("bloop", 324), SFX("whoosh_air", 328, gain=-6)])
UPHILL = [{"size": sz, "floor": 0.8, "glow": 0.7, "seed": 20 + i,
           "path": [{"f": -40, "pos": [x, 10 + i, z - 12]}, {"f": 0, "pos": [x, 14 + i, z]}, {"f": 70, "pos": [x * 0.6, 26 + i, z + 34]}],
           "cargo": [{"model": "familyGroup", "params": {"count": 3 if sz < 16 else 5}, "seed": 30 + i, "scale": 0.8 if sz < 16 else 1}]}
          for i, (x, z, sz) in enumerate([(-6, 10, 9), (5, -2, 12), (-4, -18, 10), (6, -32, 14), (0, -50, 20)])]
S("floated", at(328), "night", [], cam([0, 18, -10], [-14, 40, 118], push=0.1), vfx=[RAIN(1.2), FLOOD(NIGHT_WATER), BUBBLES(items=UPHILL)], sfx=[SFX("whoosh_air", 330, gain=-8)])
S("pell", at(334), "night", [A("pell", 0, 0, 160, "happyArcs", y=22 - 0.75 * 3.75, contactShadow=0)], cam([0, 22.0, 0], [2.8, 22.9, -12.5], push=0.06, rise=0.6),
  vfx=[RAIN(1.0), BUBBLES(items=[{"pos": [0, 22, 0], "size": 7.5, "glow": 0.5, "cargo": [{"model": "cat", "params": {"pose": "sit", "color": "ginger"}, "pos": [-1.5, -2.8, -0.9]},
                                                                               {"model": "cat", "params": {"pose": "stand", "color": "black"}, "pos": [1.5, -2.8, -0.7]},
                                                                               {"model": "cat", "params": {"pose": "curled", "color": "white"}, "pos": [0.4, -2.8, -1.7]}]}])],
  sfx=[SFX("pop_soft_in", 337)])
# "The mayor. Hugo," is too quick for two cuts: the mayor's bubble in front, Hugo's giant one rising behind it on "Hugo,"
S("mayor", at(339), "night", [A("mayor", 0, 0, 200, "deadpan", y=22 - 0.75 * 3.75, contactShadow=0)], cam([0, 22.0, 0], [-2.6, 22.8, -12.0], push=0.06, rise=0.5),
  vfx=[RAIN(1.0), BUBBLES(items=[{"pos": [0, 22, 0], "size": 7.5, "glow": 0.5},
                                 {"f0": -60, "from": [8, 14, 30], "size": 24, "glow": 0.5, "path": [{"f": 0, "pos": [8, 12, 30]}, {"f": 30, "pos": [7, 20, 30]}]}])],
  sfx=[SFX("pop_c", 340), SFX("whoosh_quick", 341, gain=-6)])
# Hugo in his own small bubble in front; his dragon squashed into a house-sized one behind (squashed: the body's box is centred on pos)
S("steamy", at(342), "night", [A("hugo", -2.0, -16, 165, "worried", faces=[(345, "nervous")], y=27 - 0.75 * 2.5, scale=KID, contactShadow=0)], cam([-1, 25, 0], [4, 24, -42], push=0.08),
  vfx=[RAIN(1.0), BUBBLES(items=[{"pos": [0, 24, 0], "size": 26, "glow": 0.5}, {"pos": [-2.0, 27, -16], "size": 5, "glow": 0.5}]),
       DRAGON("hugo", [0, 24, 0], 175, "squashed", acts=[ACT("out", -400)])],
  sfx=[SFX("hiss", 345, gain=-4), SFX("pop_b", 346)])

# ================================================================ I. the hill (347-381)
# the row on the grass (hill helper: nobody on the gravel path or behind the lychgate at x 5..13.6, z 84..93); a gap
# between grandpa and the narrator where Hugo's dragon brings its head down to Pip
SIT = [("kid5", -16.6, 96.5, KID), ("town1", -14.4, 95.9, 1), ("kid4", -12.2, 96.2, KID), ("hugo", -10.0, 96.5, KID), ("mayor", -7.8, 95.8, 1),
       ("pell", -5.4, 96.0, 1), ("grandpa", -2.8, 95.6, 1), ("kxyloc", 2.6, 95.4, 1)]
def SITTERS(face="blank", look=None, only=None, yaw=180):
    out = []
    for c, x, z, s in SIT:
        if only and c not in only: continue
        a = A(c, x, z, yaw, face, clips=[HELD("sitGround")] + ([("lookUp", look)] if look is not None else []), scale=s, y=24.0)
        out.append(a)
    return out
HILL_SKY = BUBBLES(sky={"count": 80, "area": [[-60, 30, -160], [60, 70, 90]], "glow": 1})
HILL_SKY_FAR = BUBBLES(sky={"count": 60, "area": [[-60, 34, 100], [60, 70, 220]], "glow": 1})   # moons only beyond the row: none drifts past a low camera
S("hill", at(347), "hill", SITTERS(), cam([-2.0, 24.8, 96], [-2.0, 27.6, 73.5], push=0.12, fov=52), vfx=[RAIN(1.0), FLOOD(NIGHT_WATER), HILL_SKY_FAR],
  crowds=[crowd([-14, 97, 14, 104], 30, "town", 180, 0, 31, mood="blank", y=24.0)], sfx=[SFX("transition", at_=0), SFX("rain_light", at_=0, dur="shot", gain=-6)])
S("staring", at(356), "hill", SITTERS(look=357), cam([-0.5, 26.4, 96], [-0.5, 27.5, 82.0], push=0.08), vfx=[RAIN(1.0), HILL_SKY], sfx=[SFX("pop_soft", 357)])
S("moonsky", at(358), "hill", SITTERS(look=-995), cam([0, 42, -40], [-1.0, 31.0, 110.0], to=[-0.8, 31.5, 108.0], fov=55), vfx=[RAIN(0.8), FLOOD(NIGHT_WATER), HILL_SKY],
  crowds=[crowd([-14, 97, 14, 100.5], 22, "town", 180, 0, 31, mood="blank", y=24.0)], sfx=[SFX("loading_anim", 358, gain=-10)])
S("quiet", at(365), "hill", [A("hugo", -10.0, 96.5, 180, "blank", faces=[(368, "worried")], clips=[HELD("sitGround")], scale=KID, y=24.0)],
  close(-10.0, 96.5, side=1.0, dist=-7.2, ty=1.3, h=2.6, y=24.0), vfx=[RAIN(0.8), HILL_SKY])
# the bow runs across the cut: it starts on "dragon" (lowered) and the snout lands beside Pip on "down" (topip);
# the camera tilts down with the head; Pip stays on the narrator's left shoulder, the side the snout comes to
BOW_DUR = 60
S("lowered", at(369), "hill", [A("kxyloc", 2.6, 95.4, 180, "blank", faces=[(373, "hollowShock")], clips=[HELD("sitGround"), ("lookUp", 372)], y=24.0),
                              A("grandpa", -2.8, 95.6, 180, "blank", faces=[(374, "hollowShock")], clips=[HELD("sitGround"), ("lookUp", 373)], y=24.0)],
  keys((0, [1.4, 27.6, 81.0], [-0.4, 30.0, 97.5]), (1, [0.9, 27.4, 83.0], [0.6, 27.6, 96.8], "easeInOutSine"), fov=52),
  vfx=[RAIN(0.8), HILL_SKY, DRAGON("hugo", [-9.86, 24, 105.84], 130, "stand", acts=[ACT("bow", L(372), dur=BOW_DUR)]),
       PIP_ON(0, "shoulder", acts=[ACT("shiver", 0)])],
  sfx=[SFX("rumble_step", 373, gain=-10), SFX("riser", 381, lead=1.84, gain=-8)])
S("topip", at(376), "hill", [A("kxyloc", 2.6, 95.4, 180, "hollowShock", faces=[(380, "happyArcs")], clips=[HELD("sitGround")], y=24.0)],
  cam([1.3, 26.0, 96.4], [2.6, 27.6, 88.0], push=0.06, fov=44),
  vfx=[RAIN(0.6), DRAGON("hugo", [-9.86, 24, 105.84], 130, "stand", acts=[ACT("bow", (fr(372) - fr(376)), dur=BOW_DUR)]),
       PIP_ON(0, "shoulder", acts=[ACT("look", 0, at=[0.2, 26.5, 97.4]), ACT("sneeze", L(381))]),
       BUBBLES(burst={"f0": L(381) + 4, "from": "pip", "count": 1, "sizes": [0.3, 0.3]})],
  sfx=[SFX("bell_pop", 381)])

# ================================================================ J. coda (382-409)
S("newpainting", at(382), "hall", [A("kxyloc", -2.2, -3.0, 172, "happyArcs"), A("grandpa", 2.4, -3.4, 188, "dotSmile"), A("hugo", -4.6, -4.0, 195, "blank", scale=KID)],
  cam([0, 7.5, -11], [1.0, 6.8, 8.0], push=0.18), setParams={"room": "townHall", "hide": ["floodPainting"], "dressingExtra": [{"model": "pipPainting", "pos": [0, 7.5, -11.0]}]},
  vfx=[PIP_ON(0, "shoulder")], sfx=[SFX("transition", at_=0)])
S("middle", at(391), "hall", [], cam([0, 7.3, -11], [0, 7.3, -4.5], push=0.15), setParams={"room": "townHall", "hide": ["floodPainting"], "dressingExtra": [{"model": "pipPainting", "pos": [0, 7.5, -11.0]}]})
S("verysmall", at(396), "hall", [], cam([0, 7.0, -11], [0, 7.0, -8.0], push=0.1), setParams={"room": "townHall", "hide": ["floodPainting"], "dressingExtra": [{"model": "pipPainting", "pos": [0, 7.5, -11.0]}]},
  sfx=[SFX("pop_soft_in", 398)])
S("swap", at(400), "coda", [A("hugo", -2.0, -6, 50, "worried", clips=[("plead", 401)], scale=KID), A("kxyloc", 2.0, -5.4, -60, "smug")],
  cam([0, 3.6, -6], [1.0, 4.4, 4.5], push=0.18), vfx=[PIP_ON(1, "shoulder", acts=[ACT("look", 0, at=[-2, 3.5, -6])]), DRAGON("hugo", [-3.0, 0, -42], 15, "sit", acts=[ACT("look", 0, at=[2, 5, -5])])],
  crowds=TOWN(41, z0=-80, z1=-26), sfx=[SFX("pop_soft", 403)])
S("stillno", at(406), "coda", [A("kxyloc", 0, -5, 10, "smug", faces=[(409, "happyArcs")])], close(0, -5, side=-1.2, dist=7.4),
  vfx=[PIP_ON(0, "shoulder", acts=[ACT("sneeze", L(408))]), BUBBLES(burst={"f0": L(408) + 4, "from": "pip", "count": 3, "sizes": [0.15, 0.35]})],
  sfx=[SFX("pop_b", 407), SFX("bloop", 408)])
