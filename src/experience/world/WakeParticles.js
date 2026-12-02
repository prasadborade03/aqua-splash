import * as THREE from 'three';

const MAX_PARTICLES = 72;

const WAKE_VERTEX_SHADER = /* glsl */ `
  attribute float aOpacity;

  varying float vOpacity;
  varying float vRadius;

  void main() {
    vOpacity = aOpacity;
    vRadius = length(position.xz);

    vec4 worldPosition = modelMatrix * instanceMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WAKE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;

  varying float vOpacity;
  varying float vRadius;

  void main() {
    if (vOpacity <= 0.001) {
      discard;
    }

    // Soft painted foam ring edge falloff across [0.62 .. 1.0].
    float innerEdge = smoothstep(0.62, 0.77, vRadius);
    float outerEdge = 1.0 - smoothstep(0.84, 1.0, vRadius);
    float alpha = innerEdge * outerEdge * vOpacity;

    if (alpha <= 0.001) {
      discard;
    }

    gl_FragColor = vec4(uColor, alpha);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Pooled, zero-allocation wake foam ring system rendered in a single
 * InstancedMesh draw call above the living wave surface.
 */
export default class WakeParticles {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.scene = experience.scene;

    // Flat ring geometry oriented on the XZ plane with outer radius 1.0.
    this.geometry = new THREE.RingGeometry(0.62, 1.0, 24, 1);
    this.geometry.rotateX(-Math.PI / 2);

    this._opacities = new Float32Array(MAX_PARTICLES);
    this._opacityAttr = new THREE.InstancedBufferAttribute(this._opacities, 1);
    this._opacityAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aOpacity', this._opacityAttr);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#F4FDFD') },
      },
      vertexShader: WAKE_VERTEX_SHADER,
      fragmentShader: WAKE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.InstancedMesh(
      this.geometry,
      this.material,
      MAX_PARTICLES
    );
    this.mesh.name = 'BoatWakeParticles';
    this.mesh.frustumCulled = false;

    // Pre-allocated particle pool arrays (zero per-frame allocations).
    this._active = new Uint8Array(MAX_PARTICLES);
    this._x = new Float32Array(MAX_PARTICLES);
    this._z = new Float32Array(MAX_PARTICLES);
    this._age = new Float32Array(MAX_PARTICLES);
    this._maxAge = new Float32Array(MAX_PARTICLES);
    this._startScale = new Float32Array(MAX_PARTICLES);
    this._endScale = new Float32Array(MAX_PARTICLES);
    this._baseAlpha = new Float32Array(MAX_PARTICLES);

    this._cursor = 0;
    this._emitAccumulator = 0;
    this._jitterToggle = 1;

    // Pre-allocated matrix helpers for updating instances.
    this._dummyMatrix = new THREE.Matrix4();
    this._dummyPos = new THREE.Vector3();
    this._dummyQuat = new THREE.Quaternion();
    this._dummyScale = new THREE.Vector3();

    // Initialize all instances hidden.
    this._dummyScale.set(0, 0, 0);
    this._dummyMatrix.compose(
      this._dummyPos,
      this._dummyQuat,
      this._dummyScale
    );
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.mesh.setMatrixAt(i, this._dummyMatrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;

    this.scene.add(this.mesh);
  }

  /**
   * Activates the next ring slot behind the boat's stern.
   * @param {number} x
   * @param {number} z
   * @param {number} speedRatio
   */
  _spawnParticle(x, z, speedRatio) {
    const idx = this._cursor;
    this._cursor = (this._cursor + 1) % MAX_PARTICLES;

    this._active[idx] = 1;
    this._x[idx] = x;
    this._z[idx] = z;
    this._age[idx] = 0;
    this._maxAge[idx] = 1.45 + 0.45 * speedRatio;
    this._startScale[idx] = 0.34 + 0.08 * speedRatio;
    this._endScale[idx] = 1.2 + 0.25 * speedRatio;
    this._baseAlpha[idx] = 0.26 + 0.22 * speedRatio;
  }

  /**
   * Emits speed-proportional stern wake rings and updates active particle
   * expansion, fade-out, and wave-hugging elevation.
   *
   * @param {number} delta - Frame delta in seconds.
   * @param {number} elapsed - Total elapsed time in seconds.
   * @param {THREE.Vector3} boatPos - Current boat world position.
   * @param {number} boatYaw - Current boat heading yaw in radians.
   * @param {number} boatSpeed - Current boat signed speed.
   */
  update(delta, elapsed, boatPos, boatYaw, boatSpeed) {
    const absSpeed = Math.abs(boatSpeed);
    const ocean = this.experience.world?.ocean;

    // Emit wake rings only when sailing at a noticeable speed.
    if (boatPos && absSpeed > 0.45) {
      const speedRatio = Math.min(absSpeed / 10, 1);
      const emitRate = 3.5 + speedRatio * 14.5; // rings per second
      this._emitAccumulator += delta * emitRate;

      const sternDirX = Math.sin(boatYaw);
      const sternDirZ = Math.cos(boatYaw);
      const rightDirX = Math.cos(boatYaw);
      const rightDirZ = -Math.sin(boatYaw);

      while (this._emitAccumulator >= 1) {
        this._emitAccumulator -= 1;
        this._jitterToggle = -this._jitterToggle;

        const sternOffset = boatSpeed >= 0 ? 1.12 : -1.35;
        const lateralJitter = this._jitterToggle * (0.08 + 0.06 * speedRatio);
        const spawnX =
          boatPos.x + sternDirX * sternOffset + rightDirX * lateralJitter;
        const spawnZ =
          boatPos.z + sternDirZ * sternOffset + rightDirZ * lateralJitter;

        this._spawnParticle(spawnX, spawnZ, speedRatio);
      }
    } else {
      this._emitAccumulator = 0;
    }

    // Update all pooled rings without heap allocations.
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this._active[i] === 0) {
        this._opacities[i] = 0;
        continue;
      }

      this._age[i] += delta;
      const t = this._age[i] / this._maxAge[i];

      if (t >= 1) {
        this._active[i] = 0;
        this._opacities[i] = 0;
        this._dummyScale.set(0, 0, 0);
        this._dummyMatrix.compose(
          this._dummyPos,
          this._dummyQuat,
          this._dummyScale
        );
        this.mesh.setMatrixAt(i, this._dummyMatrix);
        continue;
      }

      // Smooth ease-out expansion from ~0.35 to ~1.35.
      const easeOut = 1 - (1 - t) * (1 - t);
      const scale =
        this._startScale[i] +
        (this._endScale[i] - this._startScale[i]) * easeOut;

      // Quick fade-in then smooth fade-out.
      const fadeIn = t < 0.12 ? t / 0.12 : 1;
      const fadeOut = Math.pow(1 - t, 1.55);
      this._opacities[i] = this._baseAlpha[i] * fadeIn * fadeOut;

      const px = this._x[i];
      const pz = this._z[i];
      const waveY = ocean ? ocean.sampleHeight(px, pz, elapsed) : 0;

      this._dummyPos.set(px, waveY + 0.025, pz);
      this._dummyScale.set(scale, 1, scale);
      this._dummyMatrix.compose(
        this._dummyPos,
        this._dummyQuat,
        this._dummyScale
      );
      this.mesh.setMatrixAt(i, this._dummyMatrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    this._opacityAttr.needsUpdate = true;
  }

  /**
   * Removes the instanced wake mesh and disposes GPU resources.
   */
  destroy() {
    this.scene.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
    if (typeof this.mesh.dispose === 'function') {
      this.mesh.dispose();
    }
  }
}
