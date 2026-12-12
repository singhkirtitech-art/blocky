"""Shared helpers for the Blender model scripts (run with .venv-blender/bin/python blender/<model>.py).
Blender is z-up; the glTF export turns that into the engine's y-up: Blender (x, y, z) -> engine (x, z, -y).
So a model whose engine front faces +z must face -y in Blender, and its headboard/back (engine -z) sits at Blender +y."""
import json, os
import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "models")


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def image(name, rgb, non_color=False):
    """rgb: float array (h, w, 3 or 4) in 0..1, row 0 at the TOP. Returns a packed Blender image."""
    h, w = rgb.shape[:2]
    a = np.ones((h, w, 4), np.float32)
    a[..., : rgb.shape[2]] = rgb
    img = bpy.data.images.new(name, w, h, alpha=False)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(a[::-1].ravel())  # Blender rows run bottom-up
    img.pack()
    return img


def normal_from_height(hgt, strength):
    """tangent-space (OpenGL, +y up) normal map from a height field whose row 0 is the top of the image."""
    dy, dx = np.gradient(hgt)
    n = np.stack([-dx * strength, dy * strength, np.ones_like(hgt)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def material(name, base=None, color=(0.8, 0.8, 0.8), normal=None, normal_strength=1.0, rough=0.8, sheen=0.0, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if sheen:
        b.inputs["Sheen Weight"].default_value = sheen
        b.inputs["Sheen Roughness"].default_value = 0.6
    if base is not None:
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = base
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    else:
        b.inputs["Base Color"].default_value = (*color, 1)
    if normal is not None:
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = normal
        nm = nt.nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(t.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    return m


def export(name, objects):
    """write public/models/<name>.glb holding only `objects` (modifiers applied) and list it in the manifest."""
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True,
                              export_image_format="AUTO", export_yup=True)
    mf = os.path.join(OUT, "manifest.json")
    names = json.load(open(mf)) if os.path.exists(mf) else []
    if name not in names:
        names.append(name)
    json.dump(sorted(names), open(mf, "w"))
    print(f"wrote {path} ({os.path.getsize(path) // 1024} KB)")
