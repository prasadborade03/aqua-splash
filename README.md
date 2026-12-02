# Aqua Splash

An interactive 3D ocean experience inspired by **PANTONE 14-4812 (Aqua Splash)**, the 2027 Color of the Year. Sail across a tranquil aqua sea, discover floating photographs, and explore a calm, sunlit ocean world built with Three.js and Vite.

## Tech Stack

- **Three.js** — Real-time WebGL 3D scene, lighting, ocean shaders/geometry, and camera rig
- **Vite** — Fast ES module dev server and production bundler
- **Vanilla ES Modules** — Modular architecture under `src/experience/`

## Project Structure

```text
.
├── index.html              # Document entry, SEO & Open Graph metadata, minimal UI overlay
├── package.json            # Dependencies and npm scripts
├── vite.config.js          # Vite configuration
├── public/
│   ├── fonts/              # Static font assets
│   ├── models/             # Static 3D model assets
│   └── textures/           # Static texture assets
└── src/
    ├── main.js             # Application entry point
    ├── assets/             # Bundled source assets
    ├── styles/
    │   └── main.css        # Full-screen WebGL canvas and calm overlay styles
    ├── ui/                 # Future interactive UI components
    └── experience/         # Core Three.js engine, camera, renderer, and world modules
```

## Getting Started

Install dependencies:

```bash
npm install
```

Start the local development server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```

Preview the production build locally:

```bash
npm run preview
```

## Controls

- **W / ↑** — Sail forward
- **S / ↓** — Reverse / slow down
- **A / ←** — Steer left
- **D / →** — Steer right
