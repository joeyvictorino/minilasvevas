# Mini Las Vegas art guide

How to model a landmark so that forty of them, by different hands, look as if one hand drew them.
Read this before you write a model. It is adapted from
[littlecity.io's art guide](https://github.com/yaoderek/littlecity.io/blob/main/docs/swarm/ART.md)
(Derek Yao, MIT), whose renderer this project uses; the rules about ink and palette are his, the
Vegas patterns and the night are new.

The look is **an ink-and-coloured-pencil drawing on cream paper**: flat colour in three or four
stepped tones, a dark pen line round every object, soft pencil hatching in the shade, pencil marks
for materials, paper grain over everything. It is not lit 3D. At night the same drawing is on dark
blue paper, and whatever shines (rooms, signs, screens) keeps its own colour and blooms.

Worked examples: `src/vegas/models/bellagio.ts` (a tower on its real footprint, fountains that move),
`luxor.ts` (sloped glass, a shaft of light), `welcome-sign.ts` (lettering, neon), `high-roller.ts`
(a part that turns), `sphere.ts` (a screen), `strat.ts` (a lathe-built tower, a pylon sign).

## 1. The workflow

```sh
# 1. See what is really there: a plan of the site in your model's own coordinates
node tools/site.mjs <lat> <lon> <bearing> [radius] out.svg [--outline "<building name>"]

# 2. Write src/vegas/models/<id>.ts (it is found by its file name; nothing else to register)

# 3. Look at it: on its site, by day and by night, from two sides, close and from far off
node tools/shots.mjs --out <dir> --jpg --w 900 --h 640 \
  d="preview.html?model=<id>&t=10&still=12&span=7&yaw=55&pitch=30&y=1" \
  n="preview.html?model=<id>&t=21&still=12&span=7&yaw=55&pitch=30&y=1" \
  back="preview.html?model=<id>&t=15&still=12&span=7&yaw=235&pitch=30&y=1" \
  far="preview.html?model=<id>&t=10&still=12&span=28&yaw=40&pitch=34"
```

`span` is how many world units across the view is; `y` is the height the camera looks at; `yaw` 40
looks north-west (the page's default), `t` is the hour in Las Vegas. Look at the pictures. A model is
done when it is recognisable from far off (`span` 28) by its silhouette and colour alone, and rewards
a close look (`span` 5).

## 2. Scale and space

- **1 world unit is 100 m** on the ground. A model is built in its own space: its origin on the
  ground at the latitude and longitude it gives, **+z its front**, **+x to the right of someone
  facing the front**, y up. `bearing` says which compass way the front faces (90 east, 270 west).
  On the Strip a resort's front faces the Boulevard: 90 on the west side, 270 on the east.
- **Height is stretched**: use `tall(metres)` (`src/vegas/geo.ts`) for every height, which is 1.8
  times the map's scale. A 150 m hotel is `tall(150)` = 2.7 units. Footprints are NOT stretched: use
  the real outline (`ctx.footprint(/name/)`), grown by 5 to 15 % at most.
- Things whose **shape** is the point (the Luxor's pyramid, the Sphere, the High Roller's circle, the
  Eiffel Tower) are scaled evenly instead, by about 1.3 to 1.5, so they keep their proportions.
- Tiny icons (the Welcome sign) may be many times life size. Say so in the file's header.
- **Claim your site** (`claim`): rectangles in your own space. No generic building or block is put
  there, so model everything that matters inside it, and do not claim your neighbour's ground.
  `tools/site.mjs` shows who the neighbours are.
- One pixel at the page's usual zoom is about 0.03 units; from far off, 0.1. Anything thinner than
  0.02 is noise. A floor is 0.15 tall in the window patterns; do not model single windows.

## 3. What you control

You emit triangles with a colour, a pattern and an ink group; the renderer does the rest, the same
way for every model. You do **not** shade, outline, hatch, light or darken anything yourself: never
pick a darker colour for "the side in shade", never add a dark box to fake an outline or a shadow.
Give it correct normals (the builder does) and it draws.

| You set | With | It decides |
|---|---|---|
| colour | `PALETTE.x`, `NEON_COLORS.x` (`src/vegas/palette.ts`) | the flat base colour. **No hex literals in models.** |
| pattern | `PATTERN.x` (`src/engine/mesh.ts`) | the material: its pencil marks by day, its light by night |
| ink group | `ink: 'name'` | where pen lines fall (section 4) |
| edge | `edge:` | a per-pattern number: how neon moves (`NEON.x`), what a screen shows (`SCREEN.x`), a wall's window style |

## 4. Ink lines

The renderer draws a pen line where one thing is in front of another, where the **ink group
changes**, and where a surface turns sharply. So you place lines by choosing ink groups.

- **One object, one group.** A tower's walls are one group; its roof another; a sign another.
- **Do not outline small things one by one.** Letters, bulbs, window frames, stripes: give them the
  **same group as the thing they are on**, so they read by colour. (Every kit helper takes `ink` and
  does this.)
- Round things use smooth normals (`lathe`, `blob`, `extrude(..., { smooth: true })`); things that
  really have edges are faceted.
- Leave out faces nobody can see (bottoms on the ground: `{ skip: ['bottom'] }`).
- Background (ground, plain houses) is drawn in a softer line: `new MeshBuilder({ soft: true })`.
  A landmark's own builder (`ctx.mesh()`) is firm; its palms and garden pads may be soft.
- Water in the air (a fountain's jet) takes no line at all: `inkId: NO_INK` (the kit's `jet`).

## 5. Patterns

By day a pattern is pencil marks; by night the ones that shine come on by themselves. Use `none`
when in doubt.

| Pattern | Use it for | By night |
|---|---|---|
| `windows` | hotel towers in stucco: rows of windows in a wall of your colour. `edge` 1 ribbons, 2 tall bays, 3 big grid | rooms light one by one |
| `curtain` | glass towers: your colour is the glass. Works on leaning faces too | dimmer rooms behind the glass |
| `facade` | low halls, shops, casinos at street level | a lit shopfront band at the foot |
| `roofing` | flat roofs: air handlers drawn for you | - |
| `shingles` | tiled, pitched roofs (terracotta) | - |
| `plaster`, `stone`, `marble`, `brick` | walls with no windows worth drawing | - |
| `glass` | one pane, one skylight, a cabin: give each its own ink group | each lights on its own |
| `metal` | steel, masts, legs | - |
| `neon` | signs, tubes, outlines, lettering. Your colour is the light's. `edge: NEON.chase / twinkle / hue / breathe / sweep / blink / flicker` | **burns, and blooms** |
| `screen` | LED walls and billboards. `edge: SCREEN.adverts / bands / plasma / bursts`; `globe` is the Sphere's | shines, day and night |
| `glow` | lamps, bulbs, lit doorways, the underside of a canopy | shines |
| `water` | pools, lakes, canals (use the kit's `pool`) | - |
| `foam` | fountain jets (the kit's `jet`) | lit white |
| `grass`, `leaves`, `bark` | lawns, crowns, trunks (use `kit/plants.ts`) | - |
| `paving`, `sand`, `dirt`, `desert` | ground | - |
| `stripes`, `cloth` | awnings, tents, flags | - |
| `beam` | a shaft of light (see `luxor.ts`): a part with `{ air: true }` | visible |

**Night is the point of this city.** Every landmark needs light of its own, in its own colours:

- its **name** in neon (`wallName`, or a `pylonSign` at the kerb);
- a **crown or outline** in neon (`neonCrown`, `neonBar`) in the resort's colour;
- **floodlights**: `ctx.light(x, z, colour, power)` at the foot of each face that should stand in
  light (power 1 to 2); the city's light map then washes the wall and the ground in that colour;
- a screen if it has one. Do not make whole walls of neon: a sign is small and bright.

Check it at `t=21`. If the model is a dark box with yellow dots, it is not finished.

## 6. The kit (`src/vegas/kit/`)

`build.ts`: `walls`, `flatRoof`, `tower`, `hall`, `loft` (tapered walls), `hipRoof`, `gableRoof`,
`band` (a cornice), `boxAt`, `neonBar`, `neonCrown`, `wallName`, `pylonSign`, `screenPanel`,
`palmRow`, `canopy`, `colonnade`, `tent`, `crane`, `pad`, `pool`, `jet`, `scaled`, `frontOf`.
`shapes.ts`: `blob`, `bead`, `dome`, `cylinder`, `cone`, `torus`, `bar`, `pipe`, `plate` (an upright
sheet from an [x, y] outline), `panel`, and outlines: `rect`, `roundRect`, `circle`, `arcBand`.
`letters.ts`: `text`. `plants.ts`: `palm`, `roundTree`, `cypress`, `shrub`. `paths.ts`: `ribbon`.

If you need a shape the kit lacks, write it as a function in your own model file.

The model's context (`src/vegas/landmark.ts`): `ctx.mesh()` a builder; `ctx.add(mesh)` puts fixed
geometry on the table; `ctx.part(name, mesh, matrix)` a piece that moves or has its own lights;
`ctx.animate(fn)`; `ctx.light(...)`; `ctx.footprint(/name/)` and `ctx.water(/name/)` real outlines
from the map; `ctx.rand(...)` seeded chance (never `Math.random`).

## 7. The hand

- Build each mass from the real footprint where the map has one; add character with **objects**
  (a cupola, a porte-cochère, a row of palms, a sign), not with noise.
- Every resort gets palms (`palmRow`) on its Strip side, a pad under it, and a pool if it has one.
- Vary by `ctx.rand`, a little: heights of small things ±10 %, never the outline.
- Colours: a body, a roof clearly different in value, white trim between them, one accent.
  Neighbouring surfaces should differ in **value**, because at night hue fades.
- Readable from all four sides: the camera turns.

## 8. Budget

About 3,000 to 8,000 triangles for a resort; 500 for a sign. Lettering is the costly thing: keep
names short. A model that needs more than 12,000 is doing something the patterns should do.

## 9. Truth

This is a teaching model for an audience that includes people who know the place. Put things where
they are; get the shape, the colour and the count of towers right; and if you simplify or exaggerate
(you will), say what and why in the file's header comment. Use names of places plainly, as a map
does; do not draw anyone's logo.
