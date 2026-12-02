import * as THREE from 'three';
import WaveModel from './ocean/WaveModel.js';
import { createOceanMaterial } from './ocean/OceanMaterial.js';
import { createFoamTextures } from './ocean/FoamTextures.js';

const OCEAN_SIZE = 240;
const OCEAN_SEGMENTS = 128;

/**
 * Calm, animated Aqua Splash (#85CED1) stylized ocean surface.
 *
 * Uses a vertex-snapped plane around the boat and a shared WaveModel
 * so CPU buoyancy queries and GPU wave displacement match 1:1.
 */
export default class Ocean {
  /**
   * @param {import('../Experience.js').default} experience
   * @param {object} [options]
   * @param {THREE.Vector3} [options.sunDirection]
   */
  constructor(experience, options = {}) {
    this.experience = experience;
    this.scene = experience.scene;
    this._gridStep = OCEAN_SIZE / OCEAN_SEGMENTS;

    this.waveModel = new WaveModel();
    this.foamTextures = createFoamTextures();

    const fog = this.scene?.fog;
    const sunDirection =
      options.sunDirection ?? new THREE.Vector3(14, 24, 12).normalize();

    this.geometry = new THREE.PlaneGeometry(
      OCEAN_SIZE,
      OCEAN_SIZE,
      OCEAN_SEGMENTS,
      OCEAN_SEGMENTS
    );
    this.material = createOceanMaterial({
      waveModel: this.waveModel,
      sunDirection,
      fogColor: fog?.color ?? '#85CED1',
      fogNear: fog?.near ?? 35,
      fogFar: fog?.far ?? 110,
      foamTexture: this.foamTextures.foamTexture,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'OceanSurface';

    this.scene.add(this.mesh);
  }

  /**
   * Returns the shared procedural whitewater spray sprite texture.
   * @returns {THREE.Texture}
   */
  getSprayTexture() {
    return this.foamTextures.sprayTexture;
  }

  /**
   * Syncs the active wake field render target and world origin with the ocean shader.
   * @param {import('./ocean/WakeField.js').default} wakeField
   */
  syncWakeField(wakeField) {
    if (!wakeField) return;
    const u = this.material.uniforms;
    u.uWakeMap.value = wakeField.getTexture();
    u.uWakeOrigin.value.copy(wakeField.origin);
    u.uWakeSize.value = wakeField.worldSize;
  }

  /**
   * Samples wave height at world coordinates `(x, z)`.
   * @param {number} x
   * @param {number} z
   * @param {number} [elapsed]
   * @returns {number}
   */
  sampleHeight(x, z, elapsed = this.material.uniforms.uTime.value) {
    return this.waveModel.sampleHeight(x, z, elapsed);
  }

  /**
   * Samples the analytic unit wave normal at world coordinates `(x, z)`.
   * @param {number} x
   * @param {number} z
   * @param {number} [elapsed]
   * @param {THREE.Vector3} [out]
   * @returns {THREE.Vector3}
   */
  sampleNormal(
    x,
    z,
    elapsed = this.material.uniforms.uTime.value,
    out = new THREE.Vector3()
  ) {
    return this.waveModel.sampleNormal(x, z, elapsed, out);
  }

  /**
   * Samples both wave height and analytic normal in a single pass.
   * @param {number} x
   * @param {number} z
   * @param {number} elapsed
   * @param {{ height: number, normal: THREE.Vector3 }} out
   * @returns {{ height: number, normal: THREE.Vector3 }}
   */
  sampleSurface(x, z, elapsed, out) {
    return this.waveModel.sampleSurface(x, z, elapsed, out);
  }

  /**
   * Advances shader wave time and snaps the ocean grid to the boat's XZ
   * in discrete vertex steps to prevent vertex swimming while sailing infinitely.
   * @param {number} _delta - Frame delta in seconds.
   * @param {number} elapsed - Total elapsed time in seconds.
   */
  update(_delta, elapsed) {
    this.material.uniforms.uTime.value = elapsed;

    const boatPos = this.experience.world?.boat?.group?.position;
    if (boatPos) {
      const step = this._gridStep;
      this.mesh.position.x = Math.round(boatPos.x / step) * step;
      this.mesh.position.z = Math.round(boatPos.z / step) * step;
    }
  }

  /**
   * Removes the ocean mesh and releases GPU resources.
   */
  destroy() {
    this.scene.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
    this.foamTextures?.dispose();
  }
}
