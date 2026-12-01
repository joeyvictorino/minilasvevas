# Render a window of the city model from a fixed isometric camera (orthographic, azimuth/elevation as Isometric NYC).
#   blender -b --python iso.py -- <fbx> <index.json> <libdir> <out.png> cx cz span_units px [az el]
import sys, json, math
a = sys.argv[sys.argv.index('--') + 1:]
sys.path.insert(0, a[2])
import bpy, numpy as np
from mathutils import Vector, Matrix
from fbxlib import Fbx
src, index, out = a[0], json.load(open(a[1])), a[3]
cx, cz, span, px = float(a[4]), float(a[5]), float(a[6]), int(a[7])
az, el = (float(a[8]), float(a[9])) if len(a) > 9 else (-15.0, 45.0)
bpy.ops.wm.read_factory_settings(use_empty=True)
fb = Fbx(src); pad = span * 0.75 + 2.5; n = 0
for t in index:
    if t['max'][0] < cx - pad or t['min'][0] > cx + pad or t['max'][2] < cz - pad or t['min'][2] > cz + pad: continue
    v, tri = fb.mesh(t['c'], t['e'])
    # FBX (x east, y up, z south) -> Blender (x east, y north, z up)
    co = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).astype(np.float32)
    me = bpy.data.meshes.new(t['name']); me.vertices.add(len(co)); me.loops.add(tri.size); me.polygons.add(len(tri))
    me.vertices.foreach_set('co', co.ravel()); me.loops.foreach_set('vertex_index', tri.ravel().astype(np.int32))
    me.polygons.foreach_set('loop_start', np.arange(0, tri.size, 3, dtype=np.int32)); me.polygons.foreach_set('loop_total', np.full(len(tri), 3, np.int32))
    me.update(); me.validate()
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(t['name'], me)); n += 1
print('tiles loaded', n)
sc = bpy.context.scene
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = span; cam.clip_start = 0.1; cam.clip_end = 500
ob = bpy.data.objects.new('c', cam); sc.collection.objects.link(ob); sc.camera = ob
# camera looks down at `el` degrees, from the south turned `az` degrees
d = Vector((math.sin(math.radians(az)) * math.cos(math.radians(el)), -math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el))))
target = Vector((cx, -cz, 0.6)); ob.location = target + d * 200
ob.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
sc.render.engine = 'BLENDER_WORKBENCH'; sh = sc.display.shading
sh.light = 'STUDIO'; sh.color_type = 'SINGLE'; sh.single_color = (0.82, 0.8, 0.76); sh.show_cavity = True; sh.cavity_type = 'BOTH'
sh.show_shadows = True; sh.shadow_intensity = 0.45; sc.display.light_direction = (0.5, 0.35, 0.8)
sh.show_object_outline = False; sc.display.render_aa = '8'
sc.render.resolution_x = px; sc.render.resolution_y = px; sc.render.film_transparent = False
sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.05, 0.05, 0.06)
sc.render.image_settings.file_format = 'PNG'; sc.render.filepath = out
bpy.ops.render.render(write_still=True)
