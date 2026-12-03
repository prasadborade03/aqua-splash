import * as THREE from 'three';

/**
 * User-tunable card water-reaction ripple & anime sparkle settings.
 */
export const CARD_WAKE_TUNING = {
  maxParticles: 280,
  ambientEmitBase: 1.2,       // Baseline wave ripples around floating cards
  ambientEmitMotion: 5.4,     // Stronger ripples & foam when reacting to boat or waves
  sparkleSizeMin: 0.14,
  sparkleSizeMax: 0.22,
  rippleLengthMin: 0.5,
  rippleLengthMax: 1.0,
  rippleThickness: 0.75,
  rippleExpansion: 2.52,      // Ripples arc & expand outward as water reacts
  rippleOpacity: 0.94,        // Crisp bright white water-reaction arcs
  dropletOpacity: 0.96,       // Crisp white foam droplets
  dropletSizeScale: 1.32,     // Larger whitewater blobs when reacting
};

const MAX_PARTICLES = CARD_WAKE_TUNING.maxParticles;
const GRAVITY = -9.8;
const MAX_EMIT_DISTANCE_SQ = 36 * 36;

const KIND_DROPLET = 0;
const KIND_RIPPLE_ARC = 1; // Curved crescent water-reaction ripple arc
const KIND_SPARKLE = 2;

const CARD_WAKE_VERTEX_SHADER = /* glsl */ `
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

const CARD_WAKE_FRAGMENT_SHADER = /* glsl */ `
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
      // Kind 0: Crisp hand-painted rounded graphic foam droplet / multi-lobe blob
      float angle = vSeed * 6.2831853;
      float c = cos(angle);
      float s = sin(angle);
      vec2 pr = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
      float lobeShift = 0.14 + 0.12 * fract(vSeed * 13.37);
      float rMain = 0.54;
      float rSub = 0.30 + 0.10 * fract(vSeed * 7.13);
      float d1 = length(pr - vec2(0.07, 0.03)) - rMain;
      float d2 = length(pr + vec2(lobeShift, -0.05)) - rSub;
      d = smin(d1, d2, 0.15);
    } else if (vKind < 1.5) {
      // Kind 1: Organic curved crescent water-reaction ripple arc wrapping outward around object
      float variant = fract(vSeed * 5.71);
      float arcCurve = 0.34 + 0.14 * variant;
      float xClamped = clamp(p.x, -0.78, 0.78);
      // Smoothly bow outward (+y in local ripple space = outward normal)
      float arcY = arcCurve * (0.38 - xClamped * xClamped);
      float endTaper = smoothstep(0.92, 0.12, abs(p.x));
      float halfThick = mix(0.06, 0.20, endTaper);
      vec2 q = vec2(p.x - xClamped, p.y - arcY);
      d = length(q) - halfThick;
    } else {
      // Kind 2: Crisp 4-point anime diamond surface sparkle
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
 * Pooled, zero-allocation stylized anime foam & sparkle particles emitted around
 * floating cards when riding waves, bobbing, drifting, or bumped (`renderOrder = 3`).
 */
export default class CardWakeParticles {
  /**
   * @param {import('../../Experience.js').default} experience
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
      vertexShader: CARD_WAKE_VERTEX_SHADER,
      fragmentShader: CARD_WAKE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.InstancedMesh(
      this.geometry,
      this.material,
      MAX_PARTICLES
    );
    this.mesh.name = 'CardWakeParticles';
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
    this._seed = 4242;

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
   * Spawns a particle into the circular instance pool.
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
   * Emits a gentle anime-style burst of droplets, ripple ribbons, and sparkles
   * when a floating card is bumped or clicked.
   * @param {import('./FloatingCard.js').default} card
   * @param {number} [intensity=1]
   * @param {number | null} [contactX=null]
   * @param {number | null} [contactZ=null]
   * @param {number} [elapsed=0]
   */
  emitCardBurst(card, intensity = 1, contactX = null, contactZ = null, elapsed = 0) {
    if (!card || !card.active || card.retiring || card.inspectionHidden) {
      return;
    }

    const ocean = this.experience.world?.ocean;
    const strength = THREE.MathUtils.clamp(intensity, 0.35, 1.35);
    const originX = contactX ?? card.worldX;
    const originZ = contactZ ?? card.worldZ;
    const hasContact = contactX !== null && contactZ !== null;

    // 3-4 white foam droplets fanning outward
    const dropletCount = strength > 0.75 ? 4 : 3;
    for (let i = 0; i < dropletCount; i++) {
      const angle = this._rand() * Math.PI * 2;
      const offsetR = hasContact ? 0.12 + this._rand() * 0.25 : 0.72 + this._rand() * 0.38;
      const spawnX = originX + Math.cos(angle) * offsetR;
      const spawnZ = originZ + Math.sin(angle) * offsetR;
      const waveY = ocean ? ocean.sampleHeight(spawnX, spawnZ, elapsed) : card._heaveY;

      let outDirX = spawnX - card.worldX;
      let outDirZ = spawnZ - card.worldZ;
      const outLen = Math.hypot(outDirX, outDirZ) || 1;
      outDirX /= outLen;
      outDirZ /= outLen;

      const ballistic = i === 0 && strength > 0.65;
      if (ballistic) {
        const outVel = (0.65 + this._rand() * 0.65) * strength;
        const upVel = (0.95 + this._rand() * 0.6) * strength;
        const size = (0.085 + this._rand() * 0.05) * CARD_WAKE_TUNING.dropletSizeScale;
        this._spawnParticle(
          KIND_DROPLET,
          false,
          spawnX,
          waveY + 0.06,
          spawnZ,
          outDirX * outVel,
          upVel,
          outDirZ * outVel,
          0,
          0,
          0.28 + this._rand() * 0.14,
          size,
          size * 1.15,
          size,
          size * 1.15,
          CARD_WAKE_TUNING.dropletOpacity,
          0.6,
          this._rand() * Math.PI * 2
        );
      } else {
        const yawAngle = this._rand() * Math.PI * 2;
        const size = (0.12 + this._rand() * 0.075) * CARD_WAKE_TUNING.dropletSizeScale;
        const drift = (0.36 + this._rand() * 0.38) * strength;
        this._spawnParticle(
          KIND_DROPLET,
          true,
          spawnX,
          waveY + 0.044,
          spawnZ,
          outDirX * drift,
          0,
          outDirZ * drift,
          Math.cos(yawAngle),
          Math.sin(yawAngle),
          0.46 + this._rand() * 0.24,
          size * 0.88,
          size * 1.16,
          size * 0.88,
          size * 1.16,
          CARD_WAKE_TUNING.dropletOpacity,
          2.7,
          0
        );
      }
    }

    // 2-3 outward-curving crescent water-reaction ripple arcs wrapping around the card/contact
    const rippleCount = strength > 0.7 ? 3 : 2;
    for (let i = 0; i < rippleCount; i++) {
      const angle = hasContact
        ? Math.atan2(originZ - card.worldZ, originX - card.worldX) + (this._rand() - 0.5) * 1.1
        : this._rand() * Math.PI * 2;
      const nx = Math.cos(angle);
      const nz = Math.sin(angle);
      const edgeX = card.halfWidth * 0.92;
      const edgeZ = card.halfDepth * 0.92;
      const spawnX = card.worldX + nx * (edgeX + 0.14 + this._rand() * 0.20);
      const spawnZ = card.worldZ + nz * (edgeZ + 0.14 + this._rand() * 0.20);
      const waveY = ocean ? ocean.sampleHeight(spawnX, spawnZ, elapsed) : card._heaveY;
      const ribbonLen =
        CARD_WAKE_TUNING.rippleLengthMin +
        this._rand() * (CARD_WAKE_TUNING.rippleLengthMax - CARD_WAKE_TUNING.rippleLengthMin);
      const ribbonThick = CARD_WAKE_TUNING.rippleThickness + this._rand() * 0.05;

      this._spawnParticle(
        KIND_RIPPLE_ARC,
        true,
        spawnX,
        waveY + 0.045,
        spawnZ,
        nx * (0.48 + this._rand() * 0.28) * strength,
        0,
        nz * (0.48 + this._rand() * 0.28) * strength,
        nx,
        nz,
        0.58 + this._rand() * 0.24,
        ribbonLen * 0.88,
        ribbonLen * CARD_WAKE_TUNING.rippleExpansion,
        ribbonThick,
        ribbonThick * 0.95,
        CARD_WAKE_TUNING.rippleOpacity,
        2.3,
        0
      );
    }

    // 2 crisp 4-point anime diamond sparkles popping off the water reaction
    const sparkleCount = strength > 0.65 ? 2 : 1;
    for (let i = 0; i < sparkleCount; i++) {
      const angle = this._rand() * Math.PI * 2;
      const r = hasContact
        ? 0.18 + this._rand() * 0.42
        : Math.max(card.halfWidth, card.halfDepth) * (0.72 + this._rand() * 0.42);
      const spawnX = originX + Math.cos(angle) * r;
      const spawnZ = originZ + Math.sin(angle) * r;
      const waveY = ocean ? ocean.sampleHeight(spawnX, spawnZ, elapsed) : card._heaveY;
      const size =
        CARD_WAKE_TUNING.sparkleSizeMin +
        this._rand() * (CARD_WAKE_TUNING.sparkleSizeMax - CARD_WAKE_TUNING.sparkleSizeMin);

      this._spawnParticle(
        KIND_SPARKLE,
        true,
        spawnX,
        waveY + 0.105,
        spawnZ,
        Math.cos(angle) * 0.18,
        0,
        Math.sin(angle) * 0.18,
        0,
        0,
        0.26 + this._rand() * 0.14,
        size,
        size,
        size,
        size,
        0.96,
        1.8,
        (this._rand() - 0.5) * 0.45
      );
    }
  }

  /**
   * Emits sparse, tasteful ambient wave-riding, bobbing, and drifting foam/sparkles
   * around a single visible card's perimeter.
   * @param {import('./FloatingCard.js').default} card
   * @param {number} dt
   * @param {number} elapsed
   * @param {import('../Ocean.js').default | null | undefined} ocean
   */
  _emitAmbientCardParticles(card, dt, elapsed, ocean) {
    const driftSpeed = Math.hypot(card.vx, card.vz);
    const spinSpeed = Math.abs(card.angularVelocity);
    const bobActivity =
      Math.abs(card._bobVel) +
      Math.abs(card._bobY) * 2.5 +
      card._heaveSpeed * 1.6;

    // Minimal baseline rate for calm wave-riding + lively boost on drift/bobbing
    const emitRate = Math.min(
      CARD_WAKE_TUNING.ambientEmitBase +
      Math.min(driftSpeed * 0.72, CARD_WAKE_TUNING.ambientEmitMotion) +
      Math.min(spinSpeed * 0.45, 1.1) +
      Math.min(bobActivity * 1.3, 2.2),
      5.8
    );

    card._wakeAccum += dt * emitRate;
    if (card._wakeAccum < 1) {
      return;
    }

    const s = Math.max(card.scale, 0.5);
    const hw = card.halfWidth * s;
    const hd = card.halfDepth * s;
    const cosY = card._cosYaw;
    const sinY = card._sinYaw;

    let emitted = 0;
    while (card._wakeAccum >= 1 && emitted < 2) {
      card._wakeAccum -= 1;
      emitted++;

      // Pick perimeter point proportional to card width/depth so wide cards emit evenly
      const perimChoice = this._rand() * (hw + hd);
      const along = (this._rand() - 0.5) * 1.68;
      const sideSign = this._rand() < 0.5 ? -1 : 1;
      let lx = 0;
      let lz = 0;
      let lnx = 0;
      let lnz = 0;

      if (perimChoice < hw) {
        lx = along * hw;
        lz = sideSign * (hd + 0.05);
        lnx = along * 0.35;
        lnz = sideSign;
      } else {
        lx = sideSign * (hw + 0.05);
        lz = along * hd;
        lnx = sideSign;
        lnz = along * 0.35;
      }

      const nLen = Math.hypot(lnx, lnz) || 1;
      lnx /= nLen;
      lnz /= nLen;

      const spawnX = card.worldX + lx * cosY + lz * sinY;
      const spawnZ = card.worldZ - lx * sinY + lz * cosY;
      const outX = lnx * cosY + lnz * sinY;
      const outZ = -lnx * sinY + lnz * cosY;
      const waveY = ocean ? ocean.sampleHeight(spawnX, spawnZ, elapsed) : card._heaveY;

      const choice = this._rand();
      if (choice < 0.34) {
        // Small rounded graphic foam droplet along card waterline
        const yawAngle = this._rand() * Math.PI * 2;
        const size = (0.105 + this._rand() * 0.07) * CARD_WAKE_TUNING.dropletSizeScale;
        const outDrift = 0.18 + this._rand() * 0.24 + Math.min(driftSpeed * 0.07, 0.28);

        this._spawnParticle(
          KIND_DROPLET,
          true,
          spawnX,
          waveY + 0.044,
          spawnZ,
          outX * outDrift + card.vx * 0.12,
          0,
          outZ * outDrift + card.vz * 0.12,
          Math.cos(yawAngle),
          Math.sin(yawAngle),
          0.42 + this._rand() * 0.24,
          size * 0.88,
          size * 1.15,
          size * 0.88,
          size * 1.15,
          CARD_WAKE_TUNING.dropletOpacity,
          2.8,
          0
        );
      } else if (choice < 0.74) {
        // Outward-curving crescent water ripple expanding around the card
        const ribbonLen =
          CARD_WAKE_TUNING.rippleLengthMin +
          this._rand() * (CARD_WAKE_TUNING.rippleLengthMax - CARD_WAKE_TUNING.rippleLengthMin);
        const ribbonThick = CARD_WAKE_TUNING.rippleThickness + this._rand() * 0.045;
        const outDrift = 0.26 + this._rand() * 0.22 + Math.min(driftSpeed * 0.06, 0.25);

        this._spawnParticle(
          KIND_RIPPLE_ARC,
          true,
          spawnX + outX * 0.07,
          waveY + 0.044,
          spawnZ + outZ * 0.07,
          outX * outDrift,
          0,
          outZ * outDrift,
          outX,
          outZ,
          0.54 + this._rand() * 0.24,
          ribbonLen * 0.85,
          ribbonLen * CARD_WAKE_TUNING.rippleExpansion,
          ribbonThick,
          ribbonThick * 0.94,
          CARD_WAKE_TUNING.rippleOpacity,
          2.4,
          0
        );
      } else {
        // Crisp 4-point anime diamond sparkle popping near sunlit card rim
        const size =
          CARD_WAKE_TUNING.sparkleSizeMin +
          this._rand() * (CARD_WAKE_TUNING.sparkleSizeMax - CARD_WAKE_TUNING.sparkleSizeMin);
        this._spawnParticle(
          KIND_SPARKLE,
          true,
          spawnX + outX * 0.05,
          waveY + 0.10,
          spawnZ + outZ * 0.05,
          outX * 0.10,
          0,
          outZ * 0.10,
          0,
          0,
          0.24 + this._rand() * 0.14,
          size,
          size,
          size,
          size,
          0.95,
          1.8,
          (this._rand() - 0.5) * 0.4
        );
      }
    }

    // Clamp excess accumulator after any frame hitch
    if (card._wakeAccum >= 1) {
      card._wakeAccum = 0.5;
    }
  }

  /**
   * Emits minimal ambient particles from visible/nearby cards and steps all active
   * card wake instances.
   * @param {number} delta
   * @param {number} elapsed
   * @param {import('./FloatingCard.js').default[]} cards
   * @param {number} boatX
   * @param {number} boatZ
   */
  update(delta, elapsed, cards, boatX, boatZ) {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    const ocean = this.experience.world?.ocean;
    const camQuat = this.experience.camera?.instance?.quaternion;

    if (cards && dt > 0) {
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        if (
          !card.active ||
          card.retiring ||
          card.inspectionHidden ||
          !card.group.visible ||
          card.scale < 0.4
        ) {
          continue;
        }
        const dx = card.worldX - boatX;
        const dz = card.worldZ - boatZ;
        if (dx * dx + dz * dz > MAX_EMIT_DISTANCE_SQ) {
          continue;
        }
        this._emitAmbientCardParticles(card, dt, elapsed, ocean);
      }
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
          waveY + (this._kinds[i] === KIND_SPARKLE ? 0.095 : 0.042);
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

      const popIn = t < 0.12 ? t / 0.12 : 1.0;
      const shrinkPhase = Math.max(0, (t - 0.35) / 0.65);
      const shrinkScale = 1.0 - shrinkPhase * shrinkPhase;

      let scaleW;
      let scaleH;

      if (this._kinds[i] === KIND_SPARKLE) {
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
        scaleW =
          baseW *
          (this._kinds[i] === KIND_RIPPLE_ARC ? Math.sqrt(lifeFactor) : lifeFactor);
        scaleH = baseH * lifeFactor;
        this._opacities[i] = this._baseAlpha[i];
      }

      if (this._surfaceBound[i] === 1 && this._kinds[i] !== KIND_SPARKLE) {
        // Outward normal (dirX, dirZ) maps to local +Y so crescent ripple arcs bow outward.
        const outX = this._dirX[i];
        const outZ = this._dirZ[i];
        this._basisX.set(-outZ, 0, outX);
        this._basisY.set(outX, 0, outZ);
        this._basisMatrix.makeBasis(this._basisX, this._basisY, this._basisZ);
        this._dummyQuat.setFromRotationMatrix(this._basisMatrix);
      } else {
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
   * Removes the card wake particles instanced mesh and disposes GPU resources.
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
