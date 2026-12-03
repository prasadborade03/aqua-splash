# Aqua Splash — Manual Tuning & Customization Guide

All visual, color, physics, plant clustering, and UI controls are organized into top-of-file configuration blocks (`*_TUNING`, `*_COLORS`, `*_CONFIG`, and CSS `:root` variables). Edit any value and save—Vite hot-reloads most changes immediately (refresh the page for startup geometry/mesh colors or shader constants).

---

## 1. HUD, Color Card & Preview Badge (`src/styles/main.css`)

Located in `:root` at the top of `src/styles/main.css` (plus responsive overrides inside `@media (max-width: 540px)`):

| CSS Variable | Current Value | What it controls |
|---|---|---|
| `--aqua-bg` | `#85ced1` | Page fallback background behind the WebGL canvas |
| `--card-radius` | `22px` | Corner rounding for the top-right Color Card and bottom preview caption bar |
| `--card-shadow` | `0 14px 36px ...` | Drop shadow under the top-right Color Card |
| `--pantone-card-width` | `152px` | Width of the top-right Color Card (`124px` on mobile) |
| `--pantone-card-padding` | `11px` | White frame padding around the Color Card |
| `--pantone-swatch-radius` | `11px` | Inner `#85CED1` swatch square corner rounding |
| `--hud-display-size` | `1.5rem` | Shared font size for `Aqua Splash` and `Color of the Year 2027` |
| `--pantone-code-size` | `0.65rem` | Font size for `PANTONE: 14-4812 / #85CED1` |
| `--modal-swatch-size` | `0.95rem` | **Size of the color dot next to the hex code** in the card preview bar |
| `--font-display` | `'Bison', 'Barlow Condensed', 'Oswald', sans-serif` | Condensed display font used on the Color Card |
| `--font-sans` | `'Bio Plas', 'Quicksand', 'Plus Jakarta Sans', ...` | Clean rounded UI body font |

---

## 2. 3D Image Cards, Card Depth, Weight, Controls & Title Cards

### A. 3D Image Card Size, Depth & Padding (`CARD_CONFIG` in `src/experience/world/FloatingCards.js`)

Every card automatically matches its image's exact aspect ratio (`width / height`) with zero clipping. Edit `CARD_CONFIG`:

| Property | Current Value | What it controls |
|---|---|---|
| `cardScale` | `2.5` | Overall size of every floating image card (`1.0` = original 2.2m size) |
| `basePhotoArea` | `2.8` | Base photo area (`m²`) before `cardScale` so portrait/square/landscape cards feel equal in size |
| `cardDepth` | `0.2` | **3D thickness / extrusion depth** of every image card (meters) |
| `bevelThickness` / `bevelSize` | `0.1` / `0.5` | Rounded 3D edge bevel thickness and width |
| `borderPadding` | `0.05` | **White frame border padding** around each photo (meters) |
| `cornerRadius` | `0.25` | Corner rounding of the 3D card frame |
| `minAspect` / `maxAspect` | `0.52` / `2.15` | Aspect ratio clamp for extreme tall portraits / wide panoramas |
| `hoverLiftHeight` / `hoverScale` | `0.44` / `1.07` | Pointer hover lift height and scale boost |

Also in `src/experience/world/FloatingCards.js`:
- `POOL_SIZE` (`60`): Total active photo cards recycled around the boat.
- `ACTIVE_RADIUS` (`56`) / `RECYCLE_RADIUS` (`62`): Distance at which photo cards spawn and retire.

### B. Card Weight & Boat Collision Physics (`CARD_PHYSICS_CONFIG` in `src/experience/world/FloatingCards.js`)

| Property | Current Value | What it controls |
|---|---|---|
| `invMass` | `0.42` | Card inverse mass against boat impacts (**lower = heavier card**, `1.0` = light) |
| `invInertia` | `0.55` | Card rotational spin resistance when clipped on a corner (**lower = heavier**) |
| `restitution` | `1.06` | Impact bounce factor (`1.0` = solid, `>1.0` = bouncier) |
| `separationShare` | `0.56` | How much overlap the card absorbs vs. pushing back on the boat |
| `staticPush` | `0.20` | Gentle push force when pressing slowly against a card |
| `linearWaterDrag` / `angularWaterDrag` | `3.4` / `4.2` | Water resistance slowing card drift and spin |

### C. 3D Floating Controls Card & Individual 3D `AQUA SPLASH` Letters

- **Controls Card (`CONTROLS_CARD_CONFIG` in `src/experience/world/FloatingCards.js`)**:

| Property | Current Value | What it controls |
|---|---|---|
| `x`, `z` | `-6.4`, `-3.00` | World XZ spawn position centered above `AQUA SPLASH` in the lower-left dark-water trench |
| `yaw` | `0` | Initial rotation angle (radians, parallel to `AQUA SPLASH`) |
| `width`, `height` | `4.85`, `1.66` | Rectangular outer frame size in meters |
| `depth` | `0.08` | **3D thickness / extrusion depth** of the Controls Card |
| `line1FontPx` / `line2FontPx` | `102` / `76` | Bold font sizes for `WASD / Arrows to sail` and `Shift / Space to boost · Click any card` |

- **3D `AQUA SPLASH` Letters (`TITLE_LETTERS_CONFIG` in `src/experience/world/FloatingTitleLetters.js`)**:

Each of the 10 letters (`A Q U A S P L A S H`) is its own buoyant, boat-reactive 3D extruded component:

| Property | Current Value | What it controls |
|---|---|---|
| `x`, `z` | `-6.4`, `-0.20` | Center XZ position over the dark-water trench directly above the boat, clear of mast/sail and Controls Card |
| `yaw` | `0` | Initial rotation angle (radians, crisp straight horizontal line) |
| `heightRatio` | `0.80` | Letter height as a fraction of Controls Card height (`1.66 × 0.80 = 1.328m`) |
| `widthRatio` | `0.54` | Condensed bold width ratio matching the Color Card's display typography |
| `letterDepth` | `0.11` | **3D extrusion depth / thickness** of each letter (meters) |
| `letterSpacing` / `wordGap` | `0.095` / `0.34` | Spacing between letters and between `AQUA` and `SPLASH` |
| `invMass` / `invInertia` | `0.52` / `0.82` | Letter collision weight & spin resistance against the boat |
| `linearWaterDrag` / `angularWaterDrag` | `3.1` / `3.8` | Water drag slowing letter drift & spin |

### D. Live 3D Card Preview & Flip Animation (`FLIP_ANIMATOR_CONFIG` in `src/experience/world/cards/CardFlipAnimator.js`)

| Property | Current Value | What it controls |
|---|---|---|
| `flipToCameraDuration` | `0.56` | Seconds to fly & complete 1 full `360°` spin into the live 3D camera preview |
| `flipToWaterDuration` | `0.48` | Seconds to smoothly return to the water (`0` extra flip rotation) |
| `holdDistance` | `4.5` | Distance in front of camera while inspecting |
| `viewportFillWidth` / `viewportFillHeight` | `0.66` / `0.56` | Max fraction of viewport width/height filled by the live 3D preview card |
| `verticalOffsetRatio` | `0.06` | Slight upward shift so the caption bar sits cleanly underneath |
| `arcHeightToCamera` / `arcHeightToWater` | `0.45` / `0.36` | Gentle vertical flight arc height on open / close |
| `flipSpins` | `1` | Full `360°` rotation count on open (`0` spin on close) |

### E. Keyboard Boost Controls (`src/experience/utils/Input.js`)
- `ShiftLeft`, `ShiftRight`, and **`Space`** all activate `input.boost` (`2×` boat speed). Edit `KEY_BINDINGS` in `src/experience/utils/Input.js` to remap keys.

---

## 3. Ocean Colors, Gradient & Transparency (`src/experience/world/ocean/OceanMaterial.js` & `SeabedModel.js`)

### Ocean Surface (`OCEAN_TUNING` in `src/experience/world/ocean/OceanMaterial.js`)

| Property | Current Value | What it controls |
|---|---|---|
| `shallowCrestColor` | `'#A6ECE5'` | Brightest aqua tint in ultra-shallow water & wave crests |
| `baseColor` | `'#85CED1'` | Core Pantone 14-4812 Aqua Splash water color |
| `midColor` | `'#5CC6D0'` | Smooth mid-depth turquoise-aqua |
| `deepColor` | `'#3B9CB3'` | Deeper sunlit aqua |
| `abyssColor` | `'#2E839B'` | Deepest trench aqua |
| `shallowAlpha` | `0.52` | Opacity in shallow water (`0.0` = crystal clear, `1.0` = opaque) |
| `midAlpha` | `0.38` | Opacity at mid-depth |
| `deepAlpha` | `0.56` | Opacity in deep trenches (lower = fish & seabed show more clearly) |
| `maxGradientDepth` | `10.5` | Depth span in meters for the light-to-dark gradient (larger = smoother fade) |
| `causticStrength` | `0.26` | Intensity of animated Voronoi aqua-mint surface caustics |
| `sparkleStrength` | `0.72` | Brightness of twinkling sun sparkles on wave crests |

### Seabed Contour Softness (`src/experience/world/ocean/SeabedModel.js`)
- `mix(raw, terraced, 0.20)` (in both `SEABED_GLSL` and `sampleSeabedTerrace`): controls seabed shelf stepping (`0.0` = completely smooth slopes, `0.8` = strong stepped terraces).

---

## 4. Underwater Objects: Plants, Seabed & Fish

### A. Underwater Plants — Colors, Quantity & Real-Life Grouping (`FLORA_TUNING` in `src/experience/world/UnderwaterFlora.js`)

Plants grow in **organic reef clusters (patches)** with dense centers, radial falloff, species affinity, and occasional lone sand plants:

| Property | Current Value | What it controls |
|---|---|---|
| `patchesPerChunk` | `3` | Number of reef clusters per `10m × 10m` seabed chunk |
| `plantsPerPatchMin` | `2` | Minimum plants inside each cluster |
| `plantsPerPatchMax` | `6` | Maximum plants inside each cluster |
| `patchSpreadRadius` | `2.35` | Max spread radius (meters) of each cluster (smaller = tighter clumps) |
| `loneScatterSlots` | `2` | Extra isolated plants scattered in open sand per chunk |
| `densityMultiplier` | `1.0` | Global plant quantity multiplier (`0.5` = sparse, `1.5` = lush) |
| `minFloraY` / `maxFloraY` | `-5.8` / `-1.10` | Depth window where plants can grow |
| `scaleMin` / `scaleMax` | `0.72` / `1.32` | Random plant size range |
| `quality.high/medium/low` | `chunkRadius: 5/4/3`, `density: 1.0/0.70/0.45` | Draw distance & density per quality preset |
| `colors.coral` | `'#F29B8E'` | Coral mounds & sea-fans |
| `colors.lavender` | `'#9F9BE0'` | Lavender reef accents |
| `colors.seafoam` | `'#7ED9C2'` | Seafoam kelp & sea-fans |
| `colors.ochre` | `'#E8C882'` | Warm ochre starfish & accents |
| `colors.deepTeal` | `'#2D7D8A'` | Deep teal kelp fronds |
| `colors.submergeShallow` | `'#85CED1'` | Water tint blended onto shallow plants |
| `colors.submergeDeep` | `'#2E839B'` | Water tint blended onto deep plants |

### B. Seabed Colors & Caustics (`SEABED_TUNING` in `src/experience/world/Seabed.js`)

| Property | Current Value | What it controls |
|---|---|---|
| `shallowSandColor` | `'#E6D6AE'` | Warm sunlit sandbanks |
| `midReefLightColor` | `'#9FD6CE'` | Light aqua reef shelves |
| `midReefTealColor` | `'#6BBAC0'` | Mid-depth seabed slopes |
| `deepTrenchColor` | `'#2B6E87'` | Deepest seabed trench color |
| `causticColor` | `'#E9FBF7'` | Animated seabed caustic shimmer tint |
| `causticStrength` | `0.28` | Brightness of seabed caustics (`0.0` – `0.6`) |

### C. Underwater Fish & Boat Depth Shadow (`UNDERWATER_LIFE_TUNING` in `src/experience/world/UnderwaterLife.js`)

| Property | Current Value | What it controls |
|---|---|---|
| `fishShallowColor` | `'#104558'` | Primary fish silhouette color |
| `fishDeepTint` | `'#1B6E8C'` | Deeper-water tint blended onto lower fish |
| `fishMaxOpacity` | `0.92` | Fish visibility (`0.0` – `1.0`) |
| `fishCounts` | `high: 27, medium: 18, low: 12` | Active fish count per quality preset (max `27`) |
| `boatShadowColor` | `'#0B3B4E'` | Color of boat shadow cast on the seabed |
| `boatShadowMaxOpacity` / `MinOpacity` | `0.58` / `0.18` | Boat seabed shadow strength in shallow vs. deep water |

---

## 5. Boat Colors, Handling & Driving Tilts (`src/experience/world/Boat.js`)

### Boat Colors (`BOAT_COLORS`)

| Property | Current Value | What it controls |
|---|---|---|
| `hull` | `'#FDFAF3'` | Main cream boat hull & cabin walls |
| `coralTrim` | `'#F28B7D'` | Waterline stripe, cabin roof & mast pennant flag |
| `woodDeck` | `'#D9B38C'` | Wood deck, mast & boom |
| `sail` | `'#FFFDF8'` | Main sail & front jib |
| `tealAccent` | `'#3B7A82'` | Cabin porthole trim |

### Boat Speed & Wave-Tilt Physics (`BOAT_TUNING`)

| Property | Current Value | What it controls |
|---|---|---|
| `initialX` / `initialZ` | `-6.4` / `4.0` | World XZ spawn position inside the lower-left dark-water trench below `AQUA SPLASH` |
| `initialYawDeg` | `-45` | Initial boat heading in degrees (`-45°` = bow points up-right `+X / -Z`) |
| `maxForwardSpeed` / `maxReverseSpeed` | `20` / `9` | Base sailing speeds (`Shift` boosts forward/reverse by `2×`) |
| `heaveResponsiveness` | `9.0` | How fast the boat rises/falls on waves |
| `tiltResponsiveness` | `10` | How quickly pitch & roll settle |
| `wavePitchGain` / `waveRollGain` | `0.92` / `0.88` | How strongly ocean waves tilt the boat |
| `steadySpeedPitch` | `0.30` | Bow lift angle while cruising |
| `accelSquatGain` | `0.20` | Extra bow rise on throttle / dip on braking |
| `turnHeelBase` / `turnHeelSpeedGain` | `0.04` / `0.065` | Bank/heel angle when steering |
| `chopBounceGain` | `0.014` | Subtle high-speed wave-chop motion |

---

## 6. Card Water-Reaction Ripples & Sparkles (`CARD_WAKE_TUNING` in `src/experience/world/cards/CardWakeParticles.js`)

| Property | Current Value | What it controls |
|---|---|---|
| `maxParticles` | `280` | Pooled particle cap across all nearby cards |
| `ambientEmitBase` | `1.2` | Calm wave-riding ripple/sparkle rate per card |
| `ambientEmitMotion` | `5.4` | Extra ripples & foam when a card reacts to waves or the boat |
| `sparkleSizeMin` / `sparkleSizeMax` | `0.14` / `0.22` | Size of 4-point anime diamond sparkles |
| `rippleLengthMin` / `rippleLengthMax` | `0.5` / `1.0` | Length of curved water-reaction crescent arcs |
| `rippleThickness` | `0.75` | Line thickness of curved water ripples |
| `rippleExpansion` | `2.52` | How wide each crescent ripple expands outward |
| `rippleOpacity` / `dropletOpacity` | `0.94` / `0.96` | Brightness of white water ripples & foam blobs |
| `dropletSizeScale` | `1.32` | Size multiplier for whitewater foam droplets |

---

## 7. Starter Island Colors (`ISLAND_COLORS` in `src/experience/world/Island.js`)

| Property | Current Value | What it controls |
|---|---|---|
| `sand` / `wetSand` | `'#F4E3C1'` / `'#E6CFA4'` | Dry beach & wet shoreline sandbank |
| `grass` | `'#93CAA8'` | Grassy island hills |
| `palmTrunk` / `palmFrond` | `'#B68965'` / `'#74B58F'` | Curved palm tree trunk & leaves |
| `rock` | `'#B6C2C4'` | Shoreline pebble rocks |
| `beaconCream` / `beaconCoral` / `beaconGlow` | `'#FDFAF3'` / `'#F28B7D'` / `'#FFF5C9'` | Coastal lantern post, roof & warm glow |

---

## 8. Camera & Post-Processing (`src/experience/camera/Camera.js`, `src/experience/postprocessing/PostProcessing.js`)

- **Camera (`src/experience/camera/Camera.js`)**: `CAMERA_FOV` (`36`), `this.offset` (`(0, 16, 16.5)`), `this.followSpeed` (`6`), `SPAWN_FRAME_BIAS_X`/`Z` (`5.6` / `-3.8`, fading via `smoothstep` over `2.0m`–`8.0m` from spawn).
- **Post-Processing (`QUALITY_PRESETS` in `src/experience/postprocessing/PostProcessing.js`)**: `dprCap`, `bloom` (`UnrealBloomPass` strength `0.15`, radius `0.45`, threshold `0.88`), `focusBand` (`0.165`), `blurFalloff` (`0.38`), `maxBlur` (`11.5` / `9.0` / `7.5`), and `grainAmount` (`0.018` / `0.012` / `0.0`).
