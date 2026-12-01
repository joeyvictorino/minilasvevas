# City model: isometric renders from the FBX

Work in progress on the branch `fbx-isometric-render`. The aim is for the exhibit to look like
<https://tinyvalencia.com> and <https://isometric.nyc>: real 3D city data rendered from a fixed isometric
camera, then repainted as pixel art tile by tile by an image model, and shown in a deep-zoom viewer.
Only the first step (the render) exists here. The page itself is unchanged.

## The model

`las_vegas.fbx` is **not in this repository** (989 MB, over GitHub's 100 MB limit, and a licensed file).
It is on the owner's Mac at `~/Downloads/las_vegas.fbx`.

- Binary FBX 7.4, exported from Blender 2.91 in December 2020.
- 183 meshes named `las_vegas_the_strip_nv_usa_<n>`, 22.6 million triangles, 22.5 million vertices.
- Axes: x east, y up, z south. One unit is about 100 m. Extent x ±27.55, z ±24.61, y 0 to 2.33.
- Each mesh has UVs and one material pointing at `las_vegas_the_strip_nv_usa_<n>.jpg`. The images are
  **not embedded** and are not yet to hand, so renders are uncoloured.

## The tools

They need numpy, so run them with Blender's Python (written against Blender 5.2).

- `fbxlib.py`: a small streaming reader for the FBX's meshes. It never loads the whole file; importing
  the FBX with Blender's own importer needs more memory than an 8 GB machine has.
- `overview.py`: indexes every tile and writes a top-down height picture.
  `blender -b --python overview.py -- <fbx> <out dir> <this dir>`
- `index.json`: that index (name, byte range in the FBX, counts, bounds per tile). It is only valid for
  the same FBX file.
- `iso.py`: renders a window of the model with an orthographic camera (azimuth -15°, elevation 45°, as
  Isometric NYC), loading only the tiles the window needs.
  `blender -b --python iso.py -- <fbx> index.json <this dir> <out.png> <cx> <cz> <span> <px> [az el]`
  A 14-unit window at 1600 px takes about 40 s and 1.3 GB.

`preview/` at the repository root holds three results: `height_s.png`, `iso_wide.png`, `iso_close.png`.

## What is still to do

1. Get the 183 texture images and render in colour (`fbxlib.py` already reads UVs with `uv=True`).
2. Georeference the model against OpenStreetMap so places and labels line up.
3. Render the whole area as overlapping tiles at a fixed scale.
4. Repaint the tiles with an image model. This needs an account and is not chosen yet.
5. Cut deep-zoom tiles and rebuild the page around a tile viewer, with the aircraft and clock on top.
6. Record the model's seller and license in `CREDITS.md` and `src/content/about.ts` before any of it is
   published on the live site.
