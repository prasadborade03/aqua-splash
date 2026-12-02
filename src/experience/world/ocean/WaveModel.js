import * as THREE from 'three';

const TWO_PI = Math.PI * 2;

/**
 * Calm, non-harmonic directional wave definitions shared 1:1 between
 * CPU buoyancy sampling and the GPU ocean vertex shader.
 */
const DEFAULT_WAVES = [
  {
    dirX: Math.cos(0.44),
    dirZ: Math.sin(0.44),
    wavelength: 22.0,
    amplitude: 0.095,
    speed: 1.15,
    phase: 0.0,
  },
  {
    dirX: Math.cos(-0.84),
    dirZ: Math.sin(-0.84),
    wavelength: 15.5,
    amplitude: 0.065,
    speed: 1.35,
    phase: 1.3,
  },
  {
    dirX: Math.cos(1.83),
    dirZ: Math.sin(1.83),
    wavelength: 11.0,
    amplitude: 0.04,
    speed: 1.65,
    phase: 2.7,
  },
  {
    dirX: Math.cos(-2.44),
    dirZ: Math.sin(-2.44),
    wavelength: 7.5,
    amplitude: 0.025,
    speed: 1.95,
    phase: 4.1,
  },
];

/**
 * Analytic 4-wave Gerstner-free sinusoidal ocean surface model.
 * Designed for zero-allocation CPU queries and exact GPU uniform synchronization.
 */
export default class WaveModel {
  /**
   * @param {Array<{dirX: number, dirZ: number, wavelength: number, amplitude: number, speed: number, phase: number}>} [waves]
   */
  constructor(waves = DEFAULT_WAVES) {
    this.waves = waves.map((wave) => {
      const length = Math.hypot(wave.dirX, wave.dirZ) || 1;
      const dirX = wave.dirX / length;
      const dirZ = wave.dirZ / length;
      const frequency = TWO_PI / wave.wavelength;

      return {
        dirX,
        dirZ,
        wavelength: wave.wavelength,
        frequency,
        amplitude: wave.amplitude,
        speed: wave.speed,
        phase: wave.phase,
      };
    });

    this.maxAmplitude = this.waves.reduce((sum, w) => sum + w.amplitude, 0);

    // Pre-allocated uniform arrays so GPU sync never allocates per frame.
    this._uniformDirs = this.waves.map(
      (w) => new THREE.Vector2(w.dirX, w.dirZ)
    );
    this._uniformParams = this.waves.map(
      (w) => new THREE.Vector4(w.frequency, w.amplitude, w.speed, w.phase)
    );
  }

  /**
   * Returns pre-allocated shader uniform arrays matching the CPU wave math.
   * @returns {{ dirs: THREE.Vector2[], params: THREE.Vector4[] }}
   */
  getUniformArrays() {
    return {
      dirs: this._uniformDirs,
      params: this._uniformParams,
    };
  }

  /**
   * Samples vertical wave displacement `y` at world coordinates `(x, z)`.
   * @param {number} x - World X coordinate.
   * @param {number} z - World Z coordinate.
   * @param {number} elapsed - Elapsed time in seconds.
   * @returns {number}
   */
  sampleHeight(x, z, elapsed) {
    let height = 0;

    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      const theta =
        w.frequency * (w.dirX * x + w.dirZ * z) + w.speed * elapsed + w.phase;
      height += w.amplitude * Math.sin(theta);
    }

    return height;
  }

  /**
   * Computes the analytic unit surface normal `(-dH/dx, 1, -dH/dz)` at `(x, z)`.
   * Pass a reusable `out` Vector3 to avoid per-frame allocations.
   * @param {number} x - World X coordinate.
   * @param {number} z - World Z coordinate.
   * @param {number} elapsed - Elapsed time in seconds.
   * @param {THREE.Vector3} [out]
   * @returns {THREE.Vector3}
   */
  sampleNormal(x, z, elapsed, out = new THREE.Vector3()) {
    let dHx = 0;
    let dHz = 0;

    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      const theta =
        w.frequency * (w.dirX * x + w.dirZ * z) + w.speed * elapsed + w.phase;
      const cosTheta = Math.cos(theta);
      const slope = w.amplitude * w.frequency * cosTheta;

      dHx += slope * w.dirX;
      dHz += slope * w.dirZ;
    }

    return out.set(-dHx, 1, -dHz).normalize();
  }

  /**
   * Samples both wave height and analytic surface normal in a single pass.
   * @param {number} x - World X coordinate.
   * @param {number} z - World Z coordinate.
   * @param {number} elapsed - Elapsed time in seconds.
   * @param {{ height: number, normal: THREE.Vector3 }} out - Reusable output container.
   * @returns {{ height: number, normal: THREE.Vector3 }}
   */
  sampleSurface(x, z, elapsed, out) {
    let height = 0;
    let dHx = 0;
    let dHz = 0;

    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      const theta =
        w.frequency * (w.dirX * x + w.dirZ * z) + w.speed * elapsed + w.phase;
      const sinTheta = Math.sin(theta);
      const cosTheta = Math.cos(theta);
      const slope = w.amplitude * w.frequency * cosTheta;

      height += w.amplitude * sinTheta;
      dHx += slope * w.dirX;
      dHz += slope * w.dirZ;
    }

    out.height = height;
    out.normal.set(-dHx, 1, -dHz).normalize();
    return out;
  }
}
