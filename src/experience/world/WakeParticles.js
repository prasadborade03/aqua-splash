import * as THREE from 'three';

const MAX_PARTICLES = 160;
const GRAVITY = -9.8;

const KIND_DROPLET = 0;
const KIND_RIBBON = 1;
const KIND_SPARKLE = 2;

const WAKE_VERTEX_SHADER = /* glsl */ `
  attribute float aOpacity;
  attribute float aKind;
  attribute float aSeed;

  varying vec2 vUv;
  varying float vOpacity;
  varying float vKind;
  varying float vSeed;
  varying float vViewDist;

  void main() {
    vUv = uv;
    vOpacity = aOpacity;
    vKind = aKind;
    vSeed = aSeed;

    vec4 worldPosition = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vViewDist = length(cameraPosition - worldPosition.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WAKE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec2 vUv;
  varying float vOpacity;
  varying float vKind;
  varying float vSeed;
  varying float vViewDist;

  float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }

  void main() {
    if (vOpacity <= 0.005) {
      discard;
    }

    vec2 p = (vUv - 0.5) * 2.0;
    float d = 1.0;

    if (vKind < 0.5) {
      // Kind 0: Crisp hand-painted rounded graphic foam droplet / organic multi-lobe blob
      float angle = vSeed * 6.2831853;
      float c = cos(angle);
      float s = sin(angle);
      vec2 pr = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
      float lobeShift = 0.14 + 0.12 * fract(vSeed * 13.37);
      float rMain = 0.54;
      float rSub = 0.32 + 0.10 * fract(vSeed * 7.13);
      float d1 = length(pr - vec2(0.08, 0.03)) - rMain;
      float d2 = length(pr + vec2(lobeShift, -0.05)) - rSub;
      d = smin(d1, d2, 0.15);
    } else if (vKind < 1.5) {
      // Kind 1: Flat water-aligned segmented wake ribbon pill / subtle curved chevron
      float variant = fract(vSeed * 5.71);
      float bendSign = vSeed < 0.5 ? -1.0 : 1.0;
      float bend = bendSign * (0.12 + 0.15 * variant);
      float shapeOffset = variant > 0.62
        ? bend * (0.5 - abs(p.x))
        : bend * (p.x * p.x - 0.36);
      float py = p.y - shapeOffset;
      float halfThick = mix(0.16, 0.40, smoothstep(-0.88, 0.35, p.x))
                      * (1.0 - 0.42 * smoothstep(0.35, 0.92, p.x));
      vec2 q = vec2(p.x - clamp(p.x, -0.58, 0.58), py);
      d = length(q) - halfThick;
    } else {
      // Kind 2: Crisp 4-point diamond surface sparkle
      vec2 ap = abs(p);
      float dVert = ap.x * 2.55 + ap.y * 0.82 - 0.74;
      float dHoriz = ap.y * 2.55 + ap.x * 0.82 - 0.74;
      d = min(dVert, dHoriz);
    }

    float fw = clamp(fwidth(d), 0.018, 0.075);
    float shapeMask = 1.0 - smoothstep(-fw, fw, d);
    if (shapeMask <= 0.01) {
      discard;
    }

    float fogFactor = smoothstep(uFogNear, uFogFar, vViewDist);
    vec3 color = mix(uColor, uFogColor, fogFactor);
    float alpha = shapeMask * vOpacity * (1.0 - fogFactor * 0.85);

    gl_FragColor = vec4(color, alpha);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Pooled, zero-allocation stylized bow & stern wake particles:
 * crisp hand-painted graphic foam droplets, water-aligned segmented wake ribbons,
 * and tiny 4-point surface sparkles rendered above the translucent ocean (`renderOrder = 3`).
 */
export default class WakeParticles {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.scene = experience.scene;

    const fog = this.scene?.fog;

    this.geometry = new THREE.PlaneGeometry(1, 1);

    this._opacities = new Float32Array(MAX_PARTICLES);
    this._opacityAttr = new THREE.InstancedBufferAttribute(this._opacities, 1);
    this._opacityAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aOpacity', this._opacityAttr);

    this._kinds = new Float32Array(MAX_PARTICLES);
    this._kindAttr = new THREE.InstancedBufferAttribute(this._kinds, 1);
    this._kindAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aKind', this._kindAttr);

    this._seeds = new Float32Array(MAX_PARTICLES);
    this._seedAttr = new THREE.InstancedBufferAttribute(this._seeds, 1);
    this._seedAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aSeed', this._seedAttr);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#FFFFFF') },
        uFogColor: { value: new THREE.Color(fog?.color ?? '#85CED1') },
        uFogNear: { value: fog?.near ?? 35 },
        uFogFar: { value: fog?.far ?? 110 },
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
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;

    // Pre-allocated pool arrays (zero per-frame heap allocations).
    this._active = new Uint8Array(MAX_PARTICLES);
    this._surfaceBound = new Uint8Array(MAX_PARTICLES);
    this._x = new Float32Array(MAX_PARTICLES);
    this._y = new Float32Array(MAX_PARTICLES);
    this._z = new Float32Array(MAX_PARTICLES);
    this._vx = new Float32Array(MAX_PARTICLES);
    this._vy = new Float32Array(MAX_PARTICLES);
    this._vz = new Float32Array(MAX_PARTICLES);
    this._dirX = new Float32Array(MAX_PARTICLES);
    this._dirZ = new Float32Array(MAX_PARTICLES);
    this._roll = new Float32Array(MAX_PARTICLES);
    this._age = new Float32Array(MAX_PARTICLES);
    this._maxAge = new Float32Array(MAX_PARTICLES);
    this._startW = new Float32Array(MAX_PARTICLES);
    this._endW = new Float32Array(MAX_PARTICLES);
    this._startH = new Float32Array(MAX_PARTICLES);
    this._endH = new Float32Array(MAX_PARTICLES);
    this._baseAlpha = new Float32Array(MAX_PARTICLES);
    this._drag = new Float32Array(MAX_PARTICLES);

    this._cursor = 0;
    this._emitAccumulator = 0;
    this._sideToggle = 1;
    this._seed = 1337;

    // Pre-allocated scratch math objects.
    this._dummyMatrix = new THREE.Matrix4();
    this._basisMatrix = new THREE.Matrix4();
    this._dummyPos = new THREE.Vector3();
    this._dummyQuat = new THREE.Quaternion();
    this._rollQuat = new THREE.Quaternion();
    this._dummyScale = new THREE.Vector3();
    this._basisX = new THREE.Vector3();
    this._basisY = new THREE.Vector3();
    this._basisZ = new THREE.Vector3(0, 1, 0);
    this._zAxis = new THREE.Vector3(0, 0, 1);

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
   * Deterministic fast PRNG in [0, 1) to avoid GC noise.
   * @returns {number}
   */
  _rand() {
    this._seed = (this._seed * 1664525 + 1013904223) | 0;
    return (this._seed >>> 0) / 4294967296;
  }

  /**
   * Spawns a stylized wake particle into the circular pool.
   */
  _spawnParticle(
    kind,
    surfaceBound,
    x,
    y,
    z,
    vx,
    vy,
    vz,
    dirX,
    dirZ,
    maxAge,
    startW,
    endW,
    startH,
    endH,
    baseAlpha,
    drag,
    roll
  ) {
    const idx = this._cursor;
    this._cursor = (this._cursor + 1) % MAX_PARTICLES;

    this._active[idx] = 1;
    this._kinds[idx] = kind;
    this._seeds[idx] = this._rand();
    this._surfaceBound[idx] = surfaceBound ? 1 : 0;
    this._x[idx] = x;
    this._y[idx] = y;
    this._z[idx] = z;
    this._vx[idx] = vx;
    this._vy[idx] = vy;
    this._vz[idx] = vz;
    this._dirX[idx] = dirX;
    this._dirZ[idx] = dirZ;
    this._roll[idx] = roll;
    this._age[idx] = 0;
    this._maxAge[idx] = maxAge;
    this._startW[idx] = startW;
    this._endW[idx] = endW;
    this._startH[idx] = startH;
    this._endH[idx] = endH;
    this._baseAlpha[idx] = baseAlpha;
    this._drag[idx] = drag;
  }

  /**
   * Emits stylized foam droplets, water-aligned segmented wake ribbons, and
   * occasional crisp sparkles, then steps all active pool instances.
   * @param {number} delta
   * @param {number} elapsed
   * @param {THREE.Vector3} boatPos
   * @param {number} boatYaw
   * @param {number} boatSpeed
   */
  update(delta, elapsed, boatPos, boatYaw, boatSpeed) {
    const absSpeed = Math.abs(boatSpeed);
    const ocean = this.experience.world?.ocean;
    const camQuat = this.experience.camera?.instance?.quaternion;
    const dt = Math.min(Math.max(delta, 0), 0.05);

    if (boatPos && absSpeed > 1.0) {
      const speedRatio = Math.min((absSpeed - 1.0) / 11.0, 1.3);
      const emitRate = 10.0 + speedRatio * 22.0;
      this._emitAccumulator += dt * emitRate;

      const fwdX = -Math.sin(boatYaw);
      const fwdZ = -Math.cos(boatYaw);
      const rightX = Math.cos(boatYaw);
      const rightZ = -Math.sin(boatYaw);
      const isForward = boatSpeed >= 0;
      const moveSign = isForward ? 1 : -1;

      while (this._emitAccumulator >= 1) {
        this._emitAccumulator -= 1;
        this._sideToggle = -this._sideToggle;

        const choice = this._rand();

        if (choice < 0.48) {
          // Segmented water-aligned wake ribbon pill/chevron along bow shoulder or stern V-arm
          const fromBow = this._rand() < 0.45;
          const alongOffset = fromBow
            ? moveSign * (0.45 + this._rand() * 0.45)
            : -moveSign * (1.05 + this._rand() * 0.35);
          const lateralOffset =
            this._sideToggle * (fromBow ? 0.56 + this._rand() * 0.16 : 0.44 + this._rand() * 0.18);

          const spawnX = boatPos.x + fwdX * alongOffset + rightX * lateralOffset;
          const spawnZ = boatPos.z + fwdZ * alongOffset + rightZ * lateralOffset;
          const waveY = ocean ? ocean.sampleHeight(spawnX, spawnZ, elapsed) : 0;

          // Tangent along Kelvin wake arm (~21 deg outward from aft travel vector)
          const wakeAngle = 0.34 + this._rand() * 0.12;
          const cosA = Math.cos(wakeAngle);
          const sinA = Math.sin(wakeAngle);
          const dirX = -moveSign * fwdX * cosA + this._sideToggle * rightX * sinA;
          const dirZ = -moveSign * fwdZ * cosA + this._sideToggle * rightZ * sinA;
          const dirLen = Math.hypot(dirX, dirZ) || 1;
          const tx = dirX / dirLen;
          const tz = dirZ / dirLen;

          const driftSpeed = (0.35 + this._rand() * 0.45) * (0.6 + speedRatio * 0.5);
          const ribbonLen = (0.58 + this._rand() * 0.42) * (0.78 + speedRatio * 0.32);
          const ribbonThick = 0.15 + this._rand() * 0.08;

          this._spawnParticle(
            KIND_RIBBON,
            true,
            spawnX,
            waveY + 0.045,
            spawnZ,
            tx * driftSpeed + rightX * this._sideToggle * 0.18,
            0,
            tz * driftSpeed + rightZ * this._sideToggle * 0.18,
            tx,
            tz,
            0.52 + this._rand() * 0.32,
            ribbonLen * 0.85,
            ribbonLen * 1.15,
            ribbonThick,
            ribbonThick * 0.85,
            0.94,
            2.6,
            0
          );
        } else if (choice < 0.88) {
          // Crisp graphic foam droplet / blob (either ballistic bow splash or surface foam blob)
          const isBallistic = this._rand() < 0.48;

          if (isBallistic) {
            const alongOffset = moveSign * (1.02 + this._rand() * 0.42);
            const lateralOffset = this._sideToggle * (0.20 + this._rand() * 0.20);
            const spawnX = boatPos.x + fwdX * alongOffset + rightX * lateralOffset;
            const spawnZ = boatPos.z + fwdZ * alongOffset + rightZ * lateralOffset;
            const waveY = ocean ? ocean.sampleHeight(spawnX, spawnZ, elapsed) : 0;

            const outVel = (0.95 + this._rand() * 1.15) * (0.55 + speedRatio * 0.55);
            const fwdVel = boatSpeed * 0.24;
            const upVel = (1.35 + this._rand() * 0.95) * (0.55 + speedRatio * 0.55);
            const size = 0.08 + this._rand() * 0.06;

            this._spawnParticle(
              KIND_DROPLET,
              false,
              spawnX,
              waveY + 0.07,
              spawnZ,
              fwdX * fwdVel + rightX * this._sideToggle * outVel,
              upVel,
              fwdZ * fwdVel + rightZ * this._sideToggle * outVel,
              0,
              0,
              0.30 + this._rand() * 0.14,
              size,
              size * 1.15,
              size,
              size * 1.15,
              0.96,
              0.55,
              this._rand() * Math.PI * 2
            );
          } else {
            // Water-aligned graphic foam droplet/blob trailing along hull shoulder / wake
            const alongOffset = -moveSign * (0.40 + this._rand() * 1.15);
            const lateralOffset = this._sideToggle * (0.48 + this._rand() * 0.36);
            const spawnX = boatPos.x + fwdX * alongOffset + rightX * lateralOffset;
            const spawnZ = boatPos.z + fwdZ * alongOffset + rightZ * lateralOffset;
            const waveY = ocean ? ocean.sampleHeight(spawnX, spawnZ, elapsed) : 0;

            const yawAngle = this._rand() * Math.PI * 2;
            const size = 0.16 + this._rand() * 0.13;

            this._spawnParticle(
              KIND_DROPLET,
              true,
              spawnX,
              waveY + 0.048,
              spawnZ,
              rightX * this._sideToggle * (0.25 + this._rand() * 0.35),
              0,
              rightZ * this._sideToggle * (0.25 + this._rand() * 0.35),
              Math.cos(yawAngle),
              Math.sin(yawAngle),
              0.46 + this._rand() * 0.28,
              size * 0.9,
              size * 1.1,
              size * 0.9,
              size * 1.1,
              0.92,
              2.8,
              0
            );
          }
        } else {
          // Kind 2: Crisp 4-point diamond surface sparkle along sunlit bow/wake crest
          const alongOffset = moveSign * (0.85 - this._rand() * 2.2);
          const lateralOffset = this._sideToggle * (0.28 + this._rand() * 0.58);
          const spawnX = boatPos.x + fwdX * alongOffset + rightX * lateralOffset;
          const spawnZ = boatPos.z + fwdZ * alongOffset + rightZ * lateralOffset;
          const waveY = ocean ? ocean.sampleHeight(spawnX, spawnZ, elapsed) : 0;
          const size = 0.15 + this._rand() * 0.11;

          this._spawnParticle(
            KIND_SPARKLE,
            true,
            spawnX,
            waveY + 0.10,
            spawnZ,
            rightX * this._sideToggle * 0.12,
            0,
            rightZ * this._sideToggle * 0.12,
            0,
            0,
            0.22 + this._rand() * 0.14,
            size,
            size,
            size,
            size,
            0.98,
            1.8,
            (this._rand() - 0.5) * 0.4
          );
        }
      }
    } else {
      this._emitAccumulator = 0;
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this._active[i] === 0) {
        this._opacities[i] = 0;
        continue;
      }

      this._age[i] += dt;
      const t = this._age[i] / this._maxAge[i];

      const dragFactor = Math.exp(-this._drag[i] * dt);
      this._vx[i] *= dragFactor;
      this._vz[i] *= dragFactor;

      if (this._surfaceBound[i] === 0) {
        this._vy[i] = (this._vy[i] + GRAVITY * dt) * dragFactor;
        this._y[i] += this._vy[i] * dt;
      }

      this._x[i] += this._vx[i] * dt;
      this._z[i] += this._vz[i] * dt;

      const waveY = ocean
        ? ocean.sampleHeight(this._x[i], this._z[i], elapsed)
        : 0;

      if (this._surfaceBound[i] === 1) {
        this._y[i] =
          waveY + (this._kinds[i] === KIND_SPARKLE ? 0.10 : 0.045);
      }

      if (
        t >= 1 ||
        (this._surfaceBound[i] === 0 && this._y[i] < waveY - 0.02)
      ) {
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

      // Crisp pop-in and smooth shrink-to-zero dissolve (no muddy semi-transparent fade)
      const popIn = t < 0.12 ? t / 0.12 : 1.0;
      const shrinkPhase = Math.max(0, (t - 0.35) / 0.65);
      const shrinkScale = 1.0 - shrinkPhase * shrinkPhase;

      let scaleW;
      let scaleH;

      if (this._kinds[i] === KIND_SPARKLE) {
        // Quick pulse up then crisp pinch to zero
        const twinkle = Math.sin(t * Math.PI);
        scaleW = this._startW[i] * twinkle;
        scaleH = this._startH[i] * twinkle;
        this._opacities[i] = this._baseAlpha[i];
      } else {
        const easeOut = 1.0 - (1.0 - t) * (1.0 - t);
        const baseW =
          this._startW[i] + (this._endW[i] - this._startW[i]) * easeOut;
        const baseH =
          this._startH[i] + (this._endH[i] - this._startH[i]) * easeOut;

        const lifeFactor = popIn * shrinkScale;
        scaleW = baseW * (this._kinds[i] === KIND_RIBBON ? Math.sqrt(lifeFactor) : lifeFactor);
        scaleH = baseH * lifeFactor;
        this._opacities[i] = this._baseAlpha[i];
      }

      if (this._surfaceBound[i] === 1 && this._kinds[i] !== KIND_SPARKLE) {
        // Water-aligned orientation: local +X along tangent, local +Z pointing up (+Y)
        const tx = this._dirX[i];
        const tz = this._dirZ[i];
        this._basisX.set(tx, 0, tz);
        this._basisY.set(tz, 0, -tx);
        this._basisMatrix.makeBasis(this._basisX, this._basisY, this._basisZ);
        this._dummyQuat.setFromRotationMatrix(this._basisMatrix);
      } else {
        // Camera-facing billboard with optional roll
        if (camQuat) {
          this._dummyQuat.copy(camQuat);
        } else {
          this._dummyQuat.identity();
        }
        if (this._roll[i] !== 0) {
          this._rollQuat.setFromAxisAngle(this._zAxis, this._roll[i]);
          this._dummyQuat.multiply(this._rollQuat);
        }
      }

      this._dummyPos.set(this._x[i], this._y[i], this._z[i]);
      this._dummyScale.set(scaleW, scaleH, 1);
      this._dummyMatrix.compose(
        this._dummyPos,
        this._dummyQuat,
        this._dummyScale
      );
      this.mesh.setMatrixAt(i, this._dummyMatrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    this._opacityAttr.needsUpdate = true;
    this._kindAttr.needsUpdate = true;
    this._seedAttr.needsUpdate = true;
  }

  /**
   * Removes the wake particles instanced mesh and disposes GPU resources.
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
