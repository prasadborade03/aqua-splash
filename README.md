<h1 align="center">Aqua Splash</h1>

<p align="center">
  <em>An interactive 3D ocean gallery inspired by <strong>PANTONE 14-4812 (Aqua Splash)</strong>, the 2027 Color of the Year (<code>#85CED1</code>).</em>
</p>

<p align="center">
  <a href="https://aqua-splashh.vercel.app/"><strong>Explore Live on Vercel → <code>https://aqua-splashh.vercel.app/</code></strong></a>
</p>

<p align="center">
  <a href="https://aqua-splashh.vercel.app/"><img src="https://img.shields.io/badge/Live%20Demo-Vercel-000000?logo=vercel&logoColor=white" alt="Live Demo on Vercel"></a>
  <img src="https://img.shields.io/badge/Three.js-v0.187%2B-000000?logo=threedotjs&logoColor=white" alt="Three.js v0.187+">
  <img src="https://img.shields.io/badge/Vite-v8-646CFF?logo=vite&logoColor=white" alt="Vite v8">
  <img src="https://img.shields.io/badge/PANTONE%2014--4812-%2385CED1-85CED1" alt="PANTONE 14-4812 Aqua Splash #85CED1">
</p>

![Aqua Splash — Interactive 3D Ocean Gallery](./public/og-image.jpg)

## Concept & Experience

Aqua Splash turns the image gallery into a place to explore. Instead of scrolling a traditional vertical feed, pilot a stylized low-poly sailboat across a sunlit, tranquil aqua sea, surrounded by floating 3D-framed photographs curated around Pantone's Aqua Splash palette.

### Experience highlights

- **Navigable ocean & sailboat** — `Boat.js`, `Ocean.js`, and `OceanMaterial.js` bring together buoyant boat motion, wave-driven pitch and roll, throttle squat, and turning heel. `WakeField.js` and `WakeParticles.js` add a moving foam trail; the diorama-style spring-follow camera in `Camera.js` supports pointer-drag orbit.
- **Custom water & underwater life** — GLSL ocean shaders add depth-based color absorption. `Seabed.js`, `UnderwaterFlora.js`, and `UnderwaterLife.js` animate the seabed, plants, and marine life beneath the shallows. `PostProcessing.js` adds a tilt-shift miniature depth-of-field effect.
- **Floating 3D cards** — `FloatingCards.js` streams and recycles framed photographs around the boat, with beveled frames, water-reaction rings, and boat-collision nudges. `CardFlipAnimator.js` flies a selected card toward the camera for inspection, with its photographer credit, category, and source links.
- **Full-screen gallery** — **Explore All Cards** opens an uncropped masonry browser with category filters. The gallery progressively loads catalog shards and spans 463 curated visual taxonomy classes.
- **Desktop & mobile** — `Input.js` handles keyboard sailing. On touch screens, an on-screen joystick steers and sails, with a separate boost button. Camera framing adapts for narrower screens; a small-screen notice recommends a bigger display and auto-closes after five seconds.
- **Graphics presets** — Choose **High**, **Medium**, or **Low** in `QualityControl.js` to adjust rendering resolution, scene detail, and post-processing.

## Color identity

| Color | Hex |
|---|---|
| **PANTONE 14-4812 Aqua Splash (Primary)** | `#85CED1` |
| **Companion Aqua** | `#83CFD2` |
| **Deep Ocean Ink** | `#0B1F24` / `#0B2C35` |

## Controls

| Action | Desktop | Mobile |
|---|---|---|
| Sail forward | `W` or `↑` | Drag the joystick upward |
| Reverse / brake | `S` or `↓` | Drag the joystick downward |
| Steer left / right | `A` / `D` or `←` / `→` | Drag the joystick left / right |
| Speed boost | Hold `Shift` or `Space` | Hold the on-screen Boost button |
| Inspect a floating card | Click a card | Tap a card |
| Close card inspection | `Esc` or click outside | `Esc` or tap outside |
| Orbit camera | Click and drag on the water | Touch and drag on the water |

> On mobile, the implemented sailing control is a virtual joystick rather than separate directional arrow buttons. Joystick movement combines steering and forward/reverse throttle.

## Tech stack & project structure

The experience is built with Three.js, WebGL, custom GLSL, and native JavaScript ES modules, with Vite for development and production builds.

```text
.
├── index.html                         # App shell, overlays, SEO and social metadata
├── package.json                       # Dependencies and npm scripts
├── .env.example                       # Local CDN and optional harvester settings
├── vite.config.js                     # Vite build and local dataset-admin middleware
├── TUNING_GUIDE.md                    # Boat, card, ocean, camera and UI tuning reference
├── for-adding-new-images.txt           # Dataset publishing and CDN refresh instructions
├── dataset-dist/                      # Generated dataset; separate aqua-splash-data Git repository
├── public/
│   ├── ai.html                        # Project and archive information
│   ├── fonts/                          # Static fonts
│   ├── llms.txt                       # Machine-readable project overview
│   ├── models/                         # Static 3D models
│   ├── og-image.jpg                   # Open Graph preview image
│   ├── robots.txt
│   ├── sitemap.xml
│   ├── textures/                       # Static textures
│   └── user1.jpeg                     # About-card profile image
├── scripts/
│   ├── harvest-aqua.mjs               # Image discovery, filtering and dataset build
│   ├── merge-legacy-dataset.mjs
│   └── lib/                            # Sources, filtering, storage and WebP pipeline
└── src/
    ├── main.js                         # Application entry point
    ├── assets/aquaCatalog.json         # Local catalog seed/fallback
    ├── experience/
    │   ├── camera/Camera.js
    │   ├── postprocessing/PostProcessing.js
    │   ├── renderer/Renderer.js
    │   ├── utils/Input.js
    │   └── world/                      # Boat, ocean, cards and underwater scene
    │       ├── cards/                   # Card flip and wake behavior
    │       └── ocean/                   # Water materials, waves and wake field
    ├── services/ImageCatalogService.js # Local/CDN catalog and texture loading
    ├── styles/main.css                # Layout, overlays and responsive styling
    └── ui/                             # OverlayUI, QualityControl and admin UI
```

Boat handling, card scale, ocean shader parameters, camera framing, and other visual controls are documented in [`TUNING_GUIDE.md`](./TUNING_GUIDE.md).

## Local development

Install dependencies, create a local environment file from the example, and set the catalog CDN URL:

```sh
npm install
cp .env.example .env
```

Set this value in `.env` (it is already the example value):

```dotenv
VITE_CDN_BASE_URL=https://cdn.jsdelivr.net/gh/prasadborade03/aqua-splash-data@main
```

Start the development server, build the production bundle, or serve that build locally:

```sh
npm run dev
npm run build
npm run preview
```

## Image dataset & curation

[`scripts/harvest-aqua.mjs`](./scripts/harvest-aqua.mjs) builds the color-filtered visual archive. By default, it searches **Unsplash**, **Openverse**, **Wikimedia Commons**, **NASA Image Library**, and **The Met Open Access**. Candidates are screened for the Aqua Splash color palette and deduplicated; downloaded assets are transcoded to WebP, while eligible Unsplash records can use provider image URLs. Catalog metadata is published as a manifest and sharded JSON dataset.

| Command | Purpose |
|---|---|
| `npm run harvest:dry` | Preview a limited run (30 candidates) without publishing a full dataset |
| `npm run harvest` | Harvest and write dataset output |
| `npm run audit:dataset` | Report the catalog's class distribution and source breakdown |

Harvest output is written to `dataset-dist/`, a separate Git repository for `prasadborade03/aqua-splash-data`. The client uses the local catalog as a seed/fallback and loads configured CDN shards for the full gallery. Opening the gallery fetches remaining shards so category filters cover the catalog. In development, add `?admin=1` to open the local dataset admin UI. For dataset publishing and jsDelivr cache refresh steps, see [`for-adding-new-images.txt`](./for-adding-new-images.txt).

## Open archive & attribution

The archive brings together open and public-domain visual material. Individual cards retain available creator credits, source links, and license details; check those details when reusing an image.

> Aqua Splash is an independent creative technology project inspired by Pantone Color of the Year 2027 and is not affiliated with or endorsed by Pantone.

**Live Experience:** [https://aqua-splashh.vercel.app/](https://aqua-splashh.vercel.app/)
