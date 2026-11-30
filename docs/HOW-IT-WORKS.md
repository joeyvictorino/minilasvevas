# How it works

Mini Las Vegas is a static web page. There is no server, no tile set and no pre-rendered image: the
picture is drawn in the browser, every frame, from a map. This is how. (Names in `code` are files in this
repository.)

![The LINQ and the High Roller, up close](close.jpg)

## 1. The map

**Buildings.** About 28,000 building outlines, each with a height, stand where they really are. All of
them come from OpenStreetMap through the Overpass API (`tools/geodata.mjs`).

- Nine buildings in ten have no recorded height. They get one from what they are and how much ground they
  cover (`guessHeight` in `src/vegas/buildings.ts`); the page says so rather than pretend.
- The skyline's real heights come from *building parts*. Where volunteers have mapped a resort in three
  dimensions, each tower and wing is an outline of its own, with its own height, inside the resort's
  outline: about 460 of them on this table. The parts are what stand there. The outline under them is
  drawn as the low floor they rise from, or left out if they cover it; an outline as tall as its own
  towers is the towers' height written on the whole resort, and would bury them, so it is not believed.
- A tower takes the name of the outline it stands in. That is how a click knows it is on the Wynn, and
  why the Wynn is bronze.
- The High Roller is no building. The map gives the strip of ground under its rim and its height; the page
  makes a wheel of that. Six other shapes that an outline pulled straight up cannot make (a pyramid, a
  sphere, a tapering tower) are made the same way from the map's own building (`src/vegas/icons.ts`).

**Streets.** The freeways and main streets are drawn wider than life so they read; about 1,800 smaller
streets are drawn at their true width.

**Ground.** Between the streets the ground is laid in 50 m squares, each classed by what stands on it
(`lotKinds` in `src/vegas/terrain.ts`): paving on a resort's own ground, a car park under and beside any
other large building, back yards where the houses are, bare lots where there is nothing. It is the trick of
every city game, applied to a real city.

**Scale.** One unit is 100 m. One small projection (`src/vegas/geo.ts`) puts streets, runways, buildings
and aircraft in the same place. Heights are 1.29 times true; the mountains, 15 to 30 km away in life, are
drawn in to the rim, as a model-maker would.

The whole map ships inside the JavaScript as packed integers (tenths of a metre, delta-coded): about three
quarters of the 3.2 MB bundle, which is 1.1 MB over the wire.

## 2. One shader paints everything

There are no textures of walls, roofs or roads. `src/engine/shaders/surface.ts` is one fragment shader
that every surface runs, and a number on each triangle says what to paint: a wall of windows, a glass
curtain wall, a road, a flat roof, a lawn, water.

Everything is painted in world coordinates, at its real size, from hashes:

- **Windows** are a grid of cells along the wall; each cell's hash decides whether its room is lit tonight.
- **Cars** are cells along a road's length and across its lanes, sliding with time; a car is a box in one
  of seven paints with a darker band of glass. At night the same cell is a white point one way and a red
  point the other.
- **Car parks** are rows of stalls 3 m wide with a hash per stall for whether a car is in it.
- **Roof units** are painted, not built. A box "stands up" from the roof by sliding its top along the
  direction the camera looks, and its two near sides are shaded like any wall.
- **Trees** are a round crown lifted the same way, with a shadow lying away from the sun.

Each of these knows how many pixels it covers and steps aside when that is too few: stalls become a grain,
windows merge two by two. Coming closer brings them in.

## 3. Pixel art from a 3D scene

The look follows [Isometric NYC](https://github.com/cannoneyed/isometric-nyc), which describes itself as
isometric pixel art in the style of SimCity 3000. Here that is done to a live 3D scene
(`src/engine/view.ts`, `src/engine/shaders/composite.ts`):

1. **Draw small.** The scene is rendered a few hundred pixels across (about 700 on a laptop, 400 on a
   phone) and the canvas is enlarged with `image-rendering: pixelated`. One pixel of the drawing is one to
   three screen pixels.
2. **No perspective, four views.** An orthographic camera looks down at 45° from a corner and turns only
   by quarter turns.
3. **Snap the camera.** Its position is rounded to whole drawing-pixels along the screen's two axes, so
   panning moves the picture by whole pixels and nothing crawls.
4. **Few tones.** A surface is one of four tones by how it faces the sun. Nothing is smoothly lit.
5. **A small palette, dithered.** The finished frame is reduced to 18 levels a channel with a 4×4 Bayer
   pattern standing in for the shades between. Dither on a one-pixel line turns it into dots, so the
   shader dithers only where a pixel looks like its neighbours: roofs and roads get the grain, windows and
   cars stay solid.

## 4. Outlines without drawing any

The scene pass writes three things per pixel: colour, depth, and a second target holding the surface's
normal and a 16-bit "ink id" (which object it belongs to). The composite pass finds every line from those:

- **Silhouettes** come from the *second difference* of depth. A flat surface, however steeply seen, has a
  constant slope in depth, so its second difference is zero; a jump from a roof to the street behind is
  not. The line is one pixel wide because only the nearer of the two pixels is darkened.
- **Inner and outer corners** look alike to a normal test, but not to depth. Seen from outside, depth
  bends one way across an outer corner (a roof's edge over its own wall) and the other way across an inner
  one (a wall's foot on the ground). Inner corners get a dark line. Outer corners get none.
- **The pale rim** round every roof, the mark of this style, is the roof pixel next to that outer corner,
  or next to the roof's own dark outline, lightened. It is skipped on roofs too narrow to hold one.

No outline is geometry, so 28,000 buildings cost nothing extra to outline.

## 5. Shadows from one picture taken from above

There is no shadow map and no light camera (`src/engine/shaders/ground.ts`, adapted from littlecity.io).
The table is drawn once from straight above into a height map. A second pass turns it into two numbers per
point: how hemmed-in the point is, and how high the skyline stands in the direction of the sun. A point is
in shadow when the sun is lower than its skyline. The second pass runs again only when the sun has moved.
Nothing depends on the camera, so shadows cannot swim when the view pans.

## 6. The real sky

`src/sky/` computes where the sun and moon are over Las Vegas at the instant shown (NOAA's solar
equations, a short lunar series) and reads the city's clock from the browser's own time-zone database, so
the page keeps Las Vegas time wherever the visitor is. The sun's height becomes one continuous "grade":
the direction and colour of the light, how dark the shade is, how many rooms are lit, how hard the neon
burns, how many stars show. Lights lead the darkness a little, as a city's do.

At night two more things run:

- **The city lights itself.** When the table is built, every shining triangle adds light in its own colour
  to a small map of the ground, blurred twice (`src/engine/lightbake.ts`). The surface shader reads it, so
  a sign colours the pavement under it and the Strip lies in a river of light.
- **Bloom.** Whatever shines is lifted out, shrunk and spread back over the frame, then dithered with the
  rest, which is why glows are speckled rather than soft.

## 7. Aircraft

The page asks [the OpenSky Network](https://opensky-network.org) for aircraft in a box round the valley
every 20 seconds, and not at all while the tab is hidden (`src/air/`).

- A report every 20 seconds is not something that flies. The page draws about one report behind, so it is
  nearly always drawing *between* two positions it already has, along a curve that leaves the first in the
  direction the aircraft was heading and arrives at the second the same way. Nothing overshoots a runway.
- An approach begins 40 km out and the table is 8 km by 14. Over the city an aircraft is drawn exactly
  where it is, so it lands on the runway that is drawn; beyond the city, distance and height are squeezed
  more and more, so the whole approach fits.
- If the feed cannot be reached, the table shows a simulated pattern of typical traffic and says so, in
  the corner and in every aircraft's panel. It invents no flight numbers.

## 8. What keeps the real clock

- The sun, the moon and its phase, the shadows, the hour the lights come on.
- The aircraft, when the feed is live.
- The High Roller turns once in 30 minutes, as the real one does (its pace is real; where the real wheel
  stands at a given minute is not known to the page).
- The Bellagio's fountains play on their published timetable (`src/vegas/shows.ts`): every half hour
  through the afternoon, every 15 minutes from 8 p.m. to midnight. The real ones are also called off in
  high wind; the page's are not.
- Traffic is heavier at the hours when it is.

## 9. What it costs, and what is not known

- About 800,000 triangles, held in a few large vertex pools. Things that move (the wheel, the fountain's
  jets, aircraft) are slots in a small texture of matrices, so nothing is re-uploaded to move them.
- Because the scene is drawn small, the fragment work on a laptop is a quarter to a ninth of the screen's
  pixels.
- It was built and photographed on a machine with no graphics card. Frame rates on real phones, and on
  Windows through Direct3D, have not been measured.
- It needs WebGL 2.

## 10. What it is not

It is not Isometric NYC, and cannot look exactly like it. That picture was generated tile by tile by an
image model working from 3D renders, and kept as a finished image: its buildings have cornices, water tanks
and brickwork that no outline-and-height model holds. This one gives up that detail to be drawn live, and
gets the hour of the day, moving traffic and aircraft in return. No code or imagery from Isometric NYC is
used. The renderer's bones are [littlecity.io](https://github.com/yaoderek/littlecity.io)'s (MIT); see
[CREDITS.md](../CREDITS.md).
