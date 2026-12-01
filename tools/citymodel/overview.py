# Index every tile (bounds) and splat a top-down height picture of the whole model.
import sys, json, zlib, struct
sys.path.insert(0, sys.argv[sys.argv.index('--') + 3])
import numpy as np
from fbxlib import Fbx
src, out = sys.argv[sys.argv.index('--') + 1], sys.argv[sys.argv.index('--') + 2]
fb = Fbx(src); W = 2755; SC = 50.0  # 50 px per model unit
Hh = int(49.3 * SC) + 1
img = np.zeros((Hh, W), np.float32); index = []
for name, c, e in fb.geometries():
    v, tri = fb.mesh(c, e)
    index.append({'name': name, 'c': c, 'e': e, 'nv': len(v), 'nt': len(tri), 'min': v.min(0).tolist(), 'max': v.max(0).tolist()})
    px = np.clip(((v[:, 0] + 27.55) * SC).astype(int), 0, W - 1); py = np.clip(((v[:, 2] + 24.65) * SC).astype(int), 0, Hh - 1)
    np.maximum.at(img, (py, px), v[:, 1])
json.dump(index, open(out + '/index.json', 'w'))
np.save(out + '/height.npy', img)
lo, hi = 0.5, 2.4
g = (np.clip((img - lo) / (hi - lo), 0, 1) ** 0.5 * 255).astype(np.uint8)
raw = b''.join(b'\x00' + g[y].tobytes() for y in range(Hh))
def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
open(out + '/height.png', 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', W, Hh, 8, 0, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
ys = np.array([t['max'][1] for t in index]); print('tiles', len(index), 'tallest tiles', [(index[i]['name'], round(float(ys[i]), 2), [round(x, 1) for x in index[i]['min']]) for i in np.argsort(-ys)[:8]])
print('ground median', float(np.median(img[img > 0])))
