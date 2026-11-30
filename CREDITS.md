# Credits

Mini Las Vegas is a non-commercial, educational exhibit made for the World Affairs Council of Las Vegas.
It stands on the work listed here. The same credits are shown in the exhibit itself, under **About**
(`src/content/about.ts`); please keep the two in step.

## Source projects

### littlecity.io — Derek Yao and contributors

<https://github.com/yaoderek/littlecity.io> · MIT License · Copyright (c) 2026 Derek Yao and contributors

The rendering system and the feel of the camera are adapted from littlecity.io: the surface shader with
its stepped tones and patterns; the lines found from depth, normals and ink groups; the vertex pools and
slot table; the quality governor; the orbit camera and the gesture recogniser. (littlecity.io draws in ink
and colored pencil on paper. That look is still in the code, with its values turned down to nothing in
`src/engine/look.ts`; the exhibit is shown as pixel art, below.) Every file in `src/engine/` that began as one of littlecity.io's
says so at its head, names the original file and lists what was changed. littlecity.io is a city *builder*;
this exhibit removes everything to do with building, growth and simulation and keeps the way it draws. What
is new here is the night (windows, neon, screens, bloom, the city's own light on its streets), the real map,
the real sky and the aircraft. Its art guide also shaped how the shapes in `src/vegas/icons.ts` are made.

### Isometric NYC — Andy Coenen

<https://github.com/cannoneyed/isometric-nyc> · MIT License · Copyright (c) 2025 Andy Coenen

The exhibit's art style follows Isometric NYC: a whole real city, laid out from map data, shown as one
continuous piece of isometric pixel art in the manner of SimCity 3000. Its README and the prompts in its
repository describe that style, and the page here is built to the same description: a fixed isometric
view; a hard, single-pixel outline round everything; a reduced palette with an ordered (Bayer) dither and
no smooth gradients; windows as grids of pixel tiles; cars as tiny sprites; hard shadows; neutral colours.

**No code or imagery from it is included**, and the two are made differently. Isometric NYC's picture was
generated tile by tile by an image model working from 3D renders, and is a finished image. This page draws
its own picture live, in shaders, from the map: it can therefore change with the hour and carry moving
aircraft, and it cannot match the generated tiles' hand-finished detail (see README.md, "The look").

## Data

### The city model of the Strip corridor

Supplied for this exhibit by the World Affairs Council of Las Vegas: a Wavefront OBJ named
`las-vegas-nevada-usa`, exported from Blender 2.92 with the BlenderGIS add-on in July 2021, holding 3,644
buildings (OpenStreetMap outlines pulled up to a height), the streets, and a base plane. The exhibit uses
its buildings: `tools/citymodel.mjs` → `src/vegas/data/citymodel.json`.

**Its author and license are not known to this repository and must be confirmed.** The archive carries no
name and no license. If it was downloaded from a model library, its page will say who made it and on what
terms it may be used; please add that here and in `src/content/about.ts`, and check that the terms allow
this use. The data inside it is OpenStreetMap's (below), whatever the terms of the model as a whole.

### OpenStreetMap — © OpenStreetMap contributors

<https://www.openstreetmap.org/copyright> · Open Database License (ODbL) 1.0

Streets, building outlines and heights, names, the airport's taxiways, aprons and gates, golf courses,
parks, water, the monorail and the railway (extracted through the Overpass API on 30 November 2026), and
the contents of the city model above. `src/vegas/data/map.json`, `src/vegas/data/buildings.json` and
`src/vegas/data/citymodel.json` are databases derived from OpenStreetMap and are offered under the same
license; `tools/geodata.mjs` and `tools/citymodel.mjs` make them.

### The OpenSky Network

<https://opensky-network.org> · for research and non-commercial use; see its
[terms of use](https://opensky-network.org/about/terms-of-use)

Live aircraft positions, received by volunteers' ADS-B receivers.

> Matthias Schäfer, Martin Strohmeier, Vincent Lenders, Ivan Martinovic and Matthias Wilhelm.
> “Bringing Up OpenSky: A Large-scale ADS-B Sensor Network for Research.” In *Proceedings of the 13th
> IEEE/ACM International Symposium on Information Processing in Sensor Networks (IPSN)*, pages 83–94,
> April 2014.

### OurAirports — David Megginson and contributors

<https://ourairports.com/data/> · public domain

The surveyed ends of the four runways of Harry Reid International (`src/vegas/airport.ts`).

### Natural Earth

<https://www.naturalearthdata.com/> · public domain

The outline of the continents on the model of Sphere (`tools/earth-mask.mjs` → `src/vegas/data/earth.ts`).

## Software

- [three.js](https://threejs.org/) (MIT): the WebGL library the renderer is built on.
- [Vite](https://vite.dev/), [TypeScript](https://www.typescriptlang.org/), [Vitest](https://vitest.dev/) (MIT, Apache-2.0, MIT): to build and test it.
- The sun's position follows the equations published by NOAA's Global Monitoring Laboratory, after Jean
  Meeus, *Astronomical Algorithms*.

## The words

The text of the panels (`src/content/places.ts`) was written for this exhibit and checked against public
sources in November 2026; `docs/SOURCES.md` lists them. The Council's description, mission and motto are
quoted from <https://www.waclv.org/>.

## Names and marks

Hotels, venues, teams and companies are named as a map names them, to say what stands where. Their names
and marks belong to their owners. No logo is reproduced. The exhibit is not affiliated with, sponsored by
or endorsed by any of them, nor by the projects and data sources credited above.

The “Welcome to Fabulous Las Vegas” sign was designed by Betty Willis in 1959 and was never copyrighted.

## This project

Code: MIT License (`LICENSE`). Made for the World Affairs Council of Las Vegas, an independent, nonpartisan
501(c)(3) nonprofit. Strictly non-commercial and educational: no advertising, no sales, no tracking.
