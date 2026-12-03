import * as THREE from 'three';

const NOISE_SIZE = 256;
const GRID_SIZE = 32;
const SPRITE_SIZE = 128;

/**
 * Generates tileable procedural foam textures inspired by `sbobyn/avbd-ship-demo`:
 * - `foamTexture`: RGBA mip-filtered periodic noise + Voronoi cellular foam membranes.
 *   - R: smooth periodic value noise (breakup patches)
 *   - G: periodic cellular Voronoi ridges (lacy foam membranes & holes)
 *   - B: fine micro-bubble grain (dense fresh hull contact froth)
 *   - A: secondary coarse breakup noise
 * - `sprayTexture`: soft multi-lobe whitewater wisp + cellular rim texture for bow spray/mist.
 *
 * @returns {{
 *   foamTexture: THREE.DataTexture,
 *   sprayTexture: THREE.DataTexture,
 *   dispose: () => void
 * }}
 */
export function createFoamTextures() {
  // Deterministic PRNG matching avbd-ship-demo periodic lattice.
  let seed = 7319;
  const random = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };

  const grid = new Float32Array(GRID_SIZE * GRID_SIZE);
  const gridCoarse = new Float32Array(GRID_SIZE * GRID_SIZE);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = random();
    gridCoarse[i] = random();
  }

  const at = (arr, a, b) => arr[(b & 31) * 32 + (a & 31)];
  const at16 = (arr, a, b) => arr[(b & 15) * 32 + (a & 15)];

  const noiseData = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  for (let y = 0; y < NOISE_SIZE; y++) {
    for (let x = 0; x < NOISE_SIZE; x++) {
      const gx = x / 8;
      const gy = y / 8;
      const ix = Math.floor(gx);
      const iy = Math.floor(gy);
      const fx = gx - ix;
      const fy = gy - iy;
      const u = fx * fx * (3 - 2 * fx);
      const v = fy * fy * (3 - 2 * fy);

      const n =
        (at(grid, ix, iy) * (1 - u) + at(grid, ix + 1, iy) * u) * (1 - v) +
        (at(grid, ix, iy + 1) * (1 - u) + at(grid, ix + 1, iy + 1) * u) * v;

      // Secondary phase-shifted 16x16 periodic noise for seamless multi-octave patch breakup.
      const cx2 = x / 16;
      const cy2 = y / 16;
      const ix2 = Math.floor(cx2);
      const iy2 = Math.floor(cy2);
      const fx2 = cx2 - ix2;
      const fy2 = cy2 - iy2;
      const u2 = fx2 * fx2 * (3 - 2 * fx2);
      const v2 = fy2 * fy2 * (3 - 2 * fy2);
      const coarse =
        (at16(gridCoarse, ix2, iy2) * (1 - u2) +
          at16(gridCoarse, ix2 + 1, iy2) * u2) *
          (1 - v2) +
        (at16(gridCoarse, ix2, iy2 + 1) * (1 - u2) +
          at16(gridCoarse, ix2 + 1, iy2 + 1) * u2) *
          v2;

      // Periodic cellular Voronoi ridges in G give lacy foam membranes around irregular holes.
      let first = Infinity;
      let second = Infinity;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ax = ix + dx;
          const ay = iy + dy;
          const px = ax + 0.15 + at(grid, ax, ay) * 0.7;
          const py = ay + 0.15 + at(grid, ax + 11, ay + 7) * 0.7;
          const dist = Math.hypot(gx - px, gy - py);
          if (dist < first) {
            second = first;
            first = dist;
          } else if (dist < second) {
            second = dist;
          }
        }
      }

      const ridge = Math.max(0, 1 - (second - first) * 5);
      const softCaustic = Math.pow(Math.max(0, 1 - (second - first) * 2.6), 1.8);
      const offset = (y * NOISE_SIZE + x) * 4;
      noiseData[offset] = Math.round(n * 255);
      noiseData[offset + 1] = Math.round(ridge * 255);
      noiseData[offset + 2] = Math.round(softCaustic * 255);
      noiseData[offset + 3] = Math.round(coarse * 255);
    }
  }

  const foamTexture = new THREE.DataTexture(noiseData, NOISE_SIZE, NOISE_SIZE);
  foamTexture.wrapS = THREE.RepeatWrapping;
  foamTexture.wrapT = THREE.RepeatWrapping;
  foamTexture.magFilter = THREE.LinearFilter;
  foamTexture.minFilter = THREE.LinearMipmapLinearFilter;
  foamTexture.generateMipmaps = true;
  foamTexture.needsUpdate = true;

  // Soft uneven whitewater wisp sprite for bow/stern spray puffs.
  const spriteData = new Uint8Array(SPRITE_SIZE * SPRITE_SIZE * 4);
  const hash2 = (x, y, s) => {
    let h =
      Math.imul(x, 374761393) ^
      Math.imul(y, 668265263) ^
      Math.imul(s, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const valNoise = (x, y, s) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    return (
      (hash2(ix, iy, s) * (1 - u) + hash2(ix + 1, iy, s) * u) * (1 - v) +
      (hash2(ix, iy + 1, s) * (1 - u) + hash2(ix + 1, iy + 1, s) * u) * v
    );
  };

  for (let y = 0; y < SPRITE_SIZE; y++) {
    for (let x = 0; x < SPRITE_SIZE; x++) {
      const u = x / (SPRITE_SIZE - 1);
      const v = y / (SPRITE_SIZE - 1);
      const coarseN = valNoise(u * 4.7, v * 4.7, 7);
      const fineN = valNoise(u * 17.3, v * 17.3, 8);

      let billow = 0;
      for (let lobe = 0; lobe < 5; lobe++) {
        const cx = 0.26 + hash2(lobe, 3, 7) * 0.48;
        const cy = 0.24 + hash2(lobe, 5, 7) * 0.52;
        const rx = 0.14 + hash2(lobe, 9, 7) * 0.13;
        const ry = 0.12 + hash2(lobe, 11, 7) * 0.14;
        const dx = (u - cx) / rx;
        const dy = (v - cy) / ry;
        billow +=
          Math.exp(-(dx * dx + dy * dy)) * (0.4 + hash2(lobe, 7, 7) * 0.6);
      }

      const border = Math.min(u, v, 1 - u, 1 - v);
      const edge = Math.min(1, Math.max(0, border / 0.14));
      const density = Math.max(
        0,
        Math.min(1, billow * (0.38 + coarseN * 0.8) - (1 - fineN) * 0.12)
      ) * edge * edge;

      const offset = (y * SPRITE_SIZE + x) * 4;
      spriteData[offset] = 255;
      spriteData[offset + 1] = 255;
      spriteData[offset + 2] = 255;
      spriteData[offset + 3] = Math.round(density * 255);
    }
  }

  const sprayTexture = new THREE.DataTexture(
    spriteData,
    SPRITE_SIZE,
    SPRITE_SIZE
  );
  sprayTexture.magFilter = THREE.LinearFilter;
  sprayTexture.minFilter = THREE.LinearMipmapLinearFilter;
  sprayTexture.generateMipmaps = true;
  sprayTexture.needsUpdate = true;

  return {
    foamTexture,
    sprayTexture,
    dispose() {
      foamTexture.dispose();
      sprayTexture.dispose();
    },
  };
}
