# Minimal reader for binary FBX 7.4 meshes (read-only, nothing from the file is executed).
import mmap, struct, zlib
import numpy as np
class Fbx:
    def __init__(self, path):
        self.f = open(path, 'rb'); self.m = mmap.mmap(self.f.fileno(), 0, access=mmap.ACCESS_READ)
    def node(self, off):
        m = self.m; end, nprops, plen = struct.unpack_from('<III', m, off); p = off + 12
        nl = m[p]; return end, nprops, plen, m[p+1:p+1+nl].decode('latin1'), p + 1 + nl
    def children(self, off, limit):
        while off < limit:
            end, nprops, plen, name, p = self.node(off)
            if end == 0: return
            yield name, p, nprops, p + plen, end
            off = end
    def props(self, p, n):
        m = self.m; out = []
        for _ in range(n):
            t = chr(m[p]); p += 1
            if t in 'YCIFDL':
                fmt = {'Y':'<h','C':'<b','I':'<i','F':'<f','D':'<d','L':'<q'}[t]
                out.append(struct.unpack_from(fmt, m, p)[0]); p += struct.calcsize(fmt)
            elif t in 'SR':
                ln = struct.unpack_from('<I', m, p)[0]; p += 4
                out.append(m[p:p+ln].decode('utf8', 'replace') if t == 'S' else None); p += ln
            else:
                cnt, enc, clen = struct.unpack_from('<III', m, p); p += 12
                out.append((t, cnt, enc, clen, p)); p += clen
        return out
    def arr(self, a):
        t, cnt, enc, clen, p = a
        raw = self.m[p:p+clen]
        if enc: raw = zlib.decompress(raw)
        return np.frombuffer(raw, dtype={'f':'<f4','d':'<f8','l':'<i8','i':'<i4','b':'i1'}[t], count=cnt)
    def geometries(self):
        """Yield (name, offset range) of every mesh."""
        top = {n: (c, e) for n, p, k, c, e in self.children(27, len(self.m))}
        c, e = top['Objects']
        for name, p, k, c2, e2 in self.children(c, e):
            if name == 'Geometry':
                yield self.props(p, k)[1].split('\x00')[0], c2, e2
    def mesh(self, c2, e2, uv=False):
        """Vertices (n,3 float32, FBX axes: y up) and triangles (n,3 int32)."""
        v = tri = uvs = uvi = None
        for n3, p3, k3, c3, e3 in self.children(c2, e2):
            if n3 == 'Vertices': v = self.arr(self.props(p3, k3)[0]).astype(np.float32).reshape(-1, 3)
            elif n3 == 'PolygonVertexIndex':
                i = self.arr(self.props(p3, k3)[0]).reshape(-1, 3).copy(); i[:, 2] = -i[:, 2] - 1; tri = i
            elif n3 == 'LayerElementUV' and uv:
                for n4, p4, k4, c4, e4 in self.children(c3, e3):
                    if n4 == 'UV': uvs = self.arr(self.props(p4, k4)[0]).astype(np.float32).reshape(-1, 2)
                    elif n4 == 'UVIndex': uvi = self.arr(self.props(p4, k4)[0])
        return (v, tri, uvs, uvi) if uv else (v, tri)
