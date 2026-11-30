# Mini Las Vegas

**The real Las Vegas as living isometric pixel art.** About 28,000 real buildings on real streets, lit by
the real sky over the city right now, with the aircraft that are really overhead. It is drawn live in the
browser, frame by frame, from a map: no server, no tracking, nothing pre-rendered.

![Day turning to night over the Strip](docs/timelapse.gif)

[How it works](docs/HOW-IT-WORKS.md) · [Credits](CREDITS.md) · made for the **World Affairs Council of Las
Vegas** ([waclv.org](https://www.waclv.org/))

The look follows the city-building games of the late 1990s and
[Isometric NYC](https://github.com/cannoneyed/isometric-nyc); the difference is that nothing here is a
finished image. The sun is where it is over Las Vegas this minute, the High Roller turns once in half an
hour, and the Bellagio's fountains play when the real ones do.

It is a finished model to look at, like one in a museum. Nothing can be built, moved or removed. A visitor can:

- **move over it**: drag to slide, scroll or pinch to zoom, and turn it a quarter turn at a time (`Q` `E`,
  the compass button, a right-drag or a two-finger twist) to see it from each of its four corners;
- **choose any of 46 places** (landmarks, districts, the airport, the mountains) and read a short panel
  about it: what it is, things worth knowing, and how it ties Las Vegas to the rest of the world;
- **watch it keep Las Vegas time**: the sun, shadows, sky, moon, neon, windows and street lights follow
  the real hour in `America/Los_Angeles`, wherever the visitor is; the time control looks at any other
  hour of today and returns to now;
- **see live aircraft** around Harry Reid International, from the OpenSky Network, and choose one to see
  its airline, height, speed and heading;
- **share what they are looking at**: the address follows the view, so copying it (or `C`) links to
  exactly this spot at this hour, and `S` saves the picture as an image with every pixel whole.

| By night | A place chosen |
| --- | --- |
| ![Night](docs/night.jpg) | ![Panel](docs/panel.jpg) |

![Up close: the LINQ and the High Roller](docs/close.jpg)

> **Strictly non-commercial and educational.** No advertising, nothing for sale, no tracking. The exhibit
> is not affiliated with or endorsed by any of the places it shows. See [CREDITS.md](CREDITS.md) for
> everything it stands on, and the licenses that come with it.

## Run it

Needs Node 22.12 or newer.

```sh
npm install
npm run dev        # the exhibit at http://127.0.0.1:5173
npm run build      # a static site in ./dist
npm run preview    # serve ./dist to check it
npm run check      # type-check and tests
```

`dist/` is plain static files with relative addresses: put it on any static host (GitHub Pages,
Cloudflare Pages, Netlify, an S3 bucket, a kiosk's local web server), at a domain's root or under a path.
There is no server side.

Build with the address it will live at, `SITE_URL=https://example.org/las-vegas/ npm run build`, and links
to it unfurl with a picture and a title (`public/og.png`). `.github/workflows/pages.yml` publishes to GitHub
Pages that way: set Settings → Pages → Source to "GitHub Actions" and run the workflow.

### Options in the address

| | |
| --- | --- |
| `#bellagio` | open with that place chosen (every place has a link: its id is in `src/content/places.ts`) |
| `?t=21.5` | open looking at that hour of today in Las Vegas |
| `?air=sim` / `?air=off` | simulated aircraft only / no aircraft |
| `?intro=0` | no opening glide |
| `?labels=0` | start with the names on the map off |
| `?ui=0` | just the picture, no interface (`F` brings it back): for a spare screen or a wall |
| `?x=&z=&span=&yaw=` | a view: where the camera is (in 100 m units from the map's origin), how much it shows, which corner it looks from. The page writes these itself as you move |
| `?kiosk=1` | an unattended screen: no links that lead away; after two idle minutes it closes its panels and returns to the opening view |
| `?px=3` | how many screen (CSS) pixels one pixel of the drawing is across: 1 to 3 by the screen's width unless said |
| `?pr=1.5` | no pixel art: the same page drawn smooth at that pixel ratio, for comparison |

Keys: arrows slide, `+` `−` zoom, `Q` `E` turn a quarter turn, `Home` the opening view, `N` the opening
bearing, `P` places, `T` time, `L` names, `,` `.` previous and next place, `C` copy a link to this view,
`S` save a picture, `F` hide the interface, `Esc` close.

## The look

The page is drawn the way Isometric NYC describes its own: *isometric pixel art in the style of SimCity
3000*. Concretely (`src/engine/look.ts` has the dials):

- **A fixed isometric view.** The camera looks down at 45° from one of the four corners, never from
  between them, and has no perspective.
- **Real pixels.** The whole picture is drawn at a fraction of the screen's size (about 700 pixels across)
  and shown enlarged with no smoothing. The camera moves in whole pixels, so nothing shimmers.
- **A hard outline one pixel wide** round everything that stands in front of something else and in every
  inner corner; and **a pale line round the top of every roof**, as that style of drawing has.
- **A reduced palette and an ordered (Bayer) dither.** Each color is one of a few levels; broad plain
  surfaces show the dither between two of them, details are solid. There are no smooth gradients.
- **Windows as grids of pixel tiles, cars as tiny sprites**, air handlers on the flat roofs, trees as
  round crowns with a shadow: all painted by the surface shader (`src/engine/shaders/surface.ts`), each at
  a real size, so they appear as you come closer.
- **Hard shadows** that fall where the sun over Las Vegas really is, and a night that is the same picture
  with its lamps lit.

![The opening view by day](docs/day.jpg)

It is not a copy, and cannot be an exact one. Isometric NYC's picture was generated tile by tile by an
image model from 3D renders, then kept as a finished image: every building has hand-finished-looking
detail (cornices, water tanks, brickwork) that no outline-and-height model contains. This page draws live,
from the map, frame by frame: it gives up that detail and gets the hour of the day, moving traffic
and live aircraft in return. No code or imagery from Isometric NYC is used.

## What the table is made of

**The buildings are a real city model.** The Strip corridor is the 3D city model supplied for the exhibit
(`las-vegas-nevada-usa`, an OpenStreetMap export made with Blender and BlenderGIS in July 2021: 3,644
buildings). `tools/citymodel.mjs` reads its OBJ file and keeps exactly what it holds, each building's outline
and height (`src/vegas/data/citymodel.json`); the page raises the same shapes again and draws them in its
own line. Three things are done to it, and no more (`src/vegas/buildings.ts`):

1. *Names.* The model has none. Each building takes the name of the building at that spot on today's map,
   which is how the Wynn is bronze and the MGM Grand green, and how a click knows which resort it is on.
2. *Heights corrected since.* Where today's map gives the same building a different height, today's is
   used. One tower that both have at its half-built height of 2021, Resorts World, is put right by hand.
   A building whose height nobody recorded (nine in ten of the model's) is given one by the size of its
   footprint; `BUILDINGS.plainHeights = 'model'` restores the file's own default of 20 m for all of them.
3. *What is not in it.* The model stops north of the Strat and east of Paradise Road, and is of 2021. Outside
   its edges (Downtown, the airport, the university) and for what has been built or mapped since
   (Allegiant Stadium, Excalibur, 20,000 houses), the table continues the same plain way from today's
   OpenStreetMap: about 28,000 building outlines in all (`src/vegas/data/buildings.json`). What has been
   pulled down since (the Tropicana) is left out.

**Seven things are not buildings pulled straight up**, and are drawn as what they are
(`src/vegas/icons.ts`): the Luxor's pyramid and beam, Sphere, the High Roller's wheel, the Eiffel Tower, the
Strat's shaft and pod, the fountains on the Bellagio's lake, and the Welcome sign. Each takes its place,
outline and height from the model's own building where there is one. `ICONS.on = false` shows the model
with none of them.

**A landmark is a piece of ground** (`src/vegas/sites.ts`): the model's buildings standing on it light up
together and open the same panel.

**The streets and the ground are real too.** The freeways and main streets are drawn wider than life so
they can be read; some 1,800 smaller streets are drawn at their true width. Between them the ground is laid
in square tiles 50 m a side, each drawn as what stands on it (`lotKinds` in `src/vegas/terrain.ts`): paving
on a resort's own ground, a car park under and beside every other large building, back yards with a lawn
or a pool where the houses are, bare desert lots where there is nothing.

**Everything is where it really is.** One unit is 100 m; `src/vegas/geo.ts` is the one projection that
streets, runways, buildings and live aircraft all go through. Heights are 1.29 times the map's scale (the
city model's own proportion). The mountains, 10 to 30 miles off in life, are drawn in to the rim.

To refresh the map from OpenStreetMap, see the head of `tools/geodata.mjs` (it lists the Overpass queries,
the smaller streets among them);
to re-read the city model, `node tools/citymodel.mjs <path to the .obj>`.

## The sky

`src/sky/` works out the sun's and the moon's place over Las Vegas for the instant shown (NOAA's solar
equations; a short lunar series), reads the city's clock through the browser's own time-zone database
(`Intl`, `America/Los_Angeles`, daylight saving included), and turns the sun's height into one continuous
"grade" for the page: light direction, tints, how dark the shade is, how much the lamps, windows and neon
burn, stars, the moon's phase. Nothing depends on the viewer's own time zone. The lights lead the darkness
a little, as a city's do.

## Live aircraft

The page asks the [OpenSky Network](https://opensky-network.org) for the aircraft in a box around the
valley (`src/air/opensky.ts`): one request every 20 seconds while someone is looking, none while the tab is
hidden, fewer on an unattended screen, and it waits as long as it is told when it is told to wait. Each
aircraft is drawn between its last two reports, about half a minute behind, so nothing overshoots
(`src/air/tracks.ts`). Over the city it is drawn exactly where it is, so an arrival comes down the real
approach onto the runway that is drawn; farther out, distance and height are squeezed so that the whole
approach fits on the table (`src/air/projection.ts`).

Without an account, OpenSky allows 400 requests a day from one address, with positions ten seconds apart.
That is plenty for visitors at home (a five-minute visit is 15 requests) and not enough for one screen
running all day.

**When the feed cannot be reached** (no network, the day's allowance spent, or a browser that will not let
the request through) the table shows a simulated pattern of typical traffic and says so plainly, in the
plate at the corner and in every aircraft's panel. It invents no flight numbers.

> **To check before you publish.** The live request could not be tested from the machine this was built
> on (OpenSky drops connections from cloud data centres), so whether browsers are allowed to call it
> directly from your site is unverified. Open the published page and look at the plate in the corner: "Live · OpenSky
> Network" means it works. If it stays on "Simulated traffic", use the relay.

**The relay** (`tools/relay/worker.js`) is a small Cloudflare Worker, not deployed for you, that asks
OpenSky on the page's behalf: it fixes cross-origin refusals, lets any number of visitors share one request
every ten seconds, and can sign in with an OpenSky account for ten times the allowance. Build the site with
`VITE_AIR_URL=https://your-relay.example.workers.dev npm run build` to use it. Instructions are at its head.

## Where things are

```
index.html            the page: a canvas, and the opening screen
src/main.ts           starts it
src/app/              the exhibit: one loop that keeps time, moves the camera, chooses, draws aircraft
src/content/          the words: every place's panel (places.ts), About and credits (about.ts)
src/ui/               the interface: panel, names on the map, time control, lists, styles
src/sky/              Las Vegas time, the sun and moon, and what each hour looks like
src/air/              aircraft: the feed, tracks, the far sky's projection, the stand-in pattern, the models
src/vegas/            the table: projection, ground, streets, airport, buildings, landmarks, the seven shapes
src/vegas/data/       the city model and the map, as data (generated; do not edit by hand)
src/engine/           the renderer, adapted from littlecity.io: surfaces, outlines, the pixel-art page, night, bloom, camera
src/dev/, preview.html  a workbench for looking at one place or one hour (not part of the built site)
tools/                the data tools, a headless photographer (shots.mjs, ui-shots.mjs), the relay
docs/SOURCES.md       where the facts in the panels come from
```

**To change what a panel says**, edit `src/content/places.ts`: it is plain text, one entry per place.
**To add a place**, add an entry there and its ground in `src/vegas/sites.ts`.

**Branding.** The Council's name appears as text, top left, on the opening screen and in About; its mission
and motto are quoted from waclv.org. No logo file is included: to add the Council's own mark, put it in
`public/` and place it in `createChrome` (`src/ui/chrome.ts`). Colors are in `src/ui/style.css`.

## Honest notes

- **The city model's author and license are not recorded here.** The archive carries neither. It is credited
  as "supplied by the Council" and marked "to be confirmed" in About and CREDITS.md: please fill in its source.
- The model is of July 2021. Where the city has changed since, the table follows today's OpenStreetMap, which
  is itself only as current as its volunteers: the Athletics' ballpark and Hard Rock's guitar tower, both
  under construction, are not drawn.
- The facts in the panels were checked against public sources in November 2026 (`docs/SOURCES.md`). Figures
  such as visitor counts go out of date; a few claims that could not be confirmed were reworded or removed.
- It was developed and photographed on a machine with no graphics card. Pixel art is light to draw (the
  picture is a quarter to a ninth of the screen's pixels), but performance on real phones and on Windows
  (Direct3D) has not been measured: the table is about 800,000 triangles. Please try it on the devices you
  mean to show it on.
- The art style follows Isometric NYC as closely as a picture drawn live can (see "The look"); it is not,
  and cannot be, identical to its generated tiles.

## Credits and license

The rendering system and the feel of the camera are adapted from
[littlecity.io](https://github.com/yaoderek/littlecity.io) by **Derek Yao** and contributors (MIT). The art
style, and the idea of presenting a whole real city from map data as one piece of isometric pixel art,
follow [Isometric NYC](https://github.com/cannoneyed/isometric-nyc) by **Andy Coenen** (MIT); no code or
imagery from it is included. Live aircraft are from
**The OpenSky Network**. Map data is © **OpenStreetMap** contributors (ODbL). Full credits, citations and
terms: [CREDITS.md](CREDITS.md).

The code of this project is under the MIT License ([LICENSE](LICENSE)); the map data in `src/vegas/data/`
is under the Open Database License. Made for the World Affairs Council of Las Vegas, an independent,
nonpartisan 501(c)(3) nonprofit: *“What Happens in Vegas Can Change the World.”*
