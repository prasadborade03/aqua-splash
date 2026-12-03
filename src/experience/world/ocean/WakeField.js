import * as THREE from 'three';

const GRID_RES = 256;
const CELL_SIZE = 0.25;
const WORLD_SIZE = GRID_RES * CELL_SIZE; // 64m x 64m world-anchored wake field around boat
const HALF_WORLD_SIZE = WORLD_SIZE * 0.5;
const FIXED_STEP = 1 / 60;
const MAX_SUBSTEPS = 4;

// Hull envelope in boat local space (along +Z = stern .. -Z = bow, half-beam ~ 0.72).
// Note: Boat local forward is -Z, so localX = along (-1.18 stern .. +1.55 bow).
const HULL_STERN = -1.18;
const HULL_BOW = 1.55;
const HULL_HALF_BEAM = 0.72;

const SIM_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const SIM_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uPrevState;
  uniform vec2 uOrigin;
  uniform vec2 uPrevOrigin;
  uniform vec2 uTexelShift;
  uniform vec4 uPose;       // (boatX, boatZ, forwardX, forwardZ)
  uniform float uSpeed;
  uniform float uSignedSpeed;
  uniform float uClock;
  uniform float uDt;

  varying vec2 vUv;

  const float GRID_RES = 256.0;
  const float CELL_SIZE = 0.25;
  const float WORLD_SIZE = 64.0;
  const float TEXEL = 1.0 / 256.0;
  const float HULL_STERN = -1.18;
  const float HULL_BOW = 1.55;
  const float HULL_BEAM = 0.72;

  vec4 fetchCell(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      return vec4(0.0);
    }
    return texture2D(uPrevState, uv);
  }

  void main() {
    // Integer-cell recentering: shift previous state UV so world trails stay anchored during turns.
    vec2 prevUv = vUv + uTexelShift;
    vec4 q = fetchCell(prevUv);

    // Current texel's world XZ coordinates
    vec2 worldXZ = uOrigin + vUv * WORLD_SIZE;

    // Transform worldXZ into boat local frame:
    // along > 0 toward bow (forward), across = lateral distance from centerline.
    vec2 rel = worldXZ - uPose.xy;
    vec2 fwd = uPose.zw;
    vec2 right = vec2(-fwd.y, fwd.x);
    float along = dot(rel, fwd);
    float across = dot(rel, right);

    // Normalized hull length coordinate uAlong in [0 .. 1] (0 = stern, 1 = bow)
    float uAlong = clamp((along - HULL_STERN) / (HULL_BOW - HULL_STERN), 0.0, 1.0);
    float halfWidth = HULL_BEAM * sqrt(max(0.0, 1.0 - pow(uAlong * 2.0 - 1.0, 2.0)));
    float ends = smoothstep(HULL_STERN - 0.35, HULL_STERN + 0.25, along)
               * (1.0 - smoothstep(HULL_BOW - 0.12, HULL_BOW + 0.32, along));

    // Hull waterline shoulder collar (tight, crisp V-cut at 0.25m cell resolution)
    float shoulder = exp(-pow(abs(across) - halfWidth, 2.0) * 11.0) * ends;

    // Bow cut V-splash & forward shoulder emission when sailing forward
    float forwardGate = smoothstep(0.35, 2.6, uSignedSpeed);
    float bow = shoulder * smoothstep(0.45, 0.90, uAlong) * forwardGate;

    // Twin narrow stern-quarter streams (avbd-ship-demo wake.ts pattern)
    float sternDist = along - HULL_STERN;
    float sternQuarter = exp(-pow(sternDist, 2.0) / 0.42 - pow(abs(across) - HULL_BEAM * 0.56, 2.0) / 0.068);
    float moveGate = smoothstep(0.35, 2.2, uSpeed);

    // Organic emission pulses so ribbons break naturally instead of forming a flat stripe
    float pulseA = sin(uClock * 4.2 + across * 3.1 + along * 1.9);
    float pulseB = sin(uClock * 1.7 - across * 4.7);
    float pulses = pulseA * pulseB * 0.32 + 0.68;

    // Speed-scaled intensity (zero emission when idle)
    float speedFactor = clamp(uSpeed / 10.0, 0.0, 1.2) * moveGate;

    // Emission flow in boat local space: aft along stern + gentle outward lateral Kelvin fan
    float sideSign = across / (abs(across) + 0.14);
    vec2 localFlow = vec2(
      -sternQuarter * speedFactor * 0.65,
      sideSign * (sternQuarter + shoulder * 0.45) * speedFactor * 0.55
    ) + vec2(pulseB, pulseA) * sternQuarter * min(speedFactor, 1.0) * 0.30;

    // Rotate source flow into world XZ and cap speed for numerical stability
    vec2 worldSourceFlow = fwd * localFlow.x + right * localFlow.y;
    float flowLen = length(worldSourceFlow);
    if (flowLen > 2.2) {
      worldSourceFlow *= 2.2 / flowLen;
    }

    // Extrapolate neighbor flow into dry edge cells so semi-Lagrangian advection expands ribbons
    vec4 nL = fetchCell(prevUv + vec2(-TEXEL, 0.0));
    vec4 nR = fetchCell(prevUv + vec2(TEXEL, 0.0));
    vec4 nB = fetchCell(prevUv + vec2(0.0, -TEXEL));
    vec4 nT = fetchCell(prevUv + vec2(0.0, TEXEL));

    float mass = q.b * 4.0 + nL.b + nR.b + nB.b + nT.b;
    vec2 momentum = q.rg * (q.b * 4.0) + nL.rg * nL.b + nR.rg * nR.b + nB.rg * nB.b + nT.rg * nT.b;
    vec2 edgeFlow = momentum / max(mass, 0.0001);
    vec4 neighborAvg = (nL + nR + nB + nT) * 0.25;

    // Small divergence-free world-space curl eddies keep trails organic as they age
    float px = worldXZ.x * 1.35 + uClock * 0.45;
    float pz = worldXZ.y * 1.15 - uClock * 0.31;
    vec2 curl = vec2(sin(px) * cos(pz) * 0.61, cos(px) * sin(pz) * -0.73) * q.a * 0.24;

    // Semi-Lagrangian backtrace advection + minimal substep-scaled diffusion to keep wake crisp
    vec2 backtraceUv = prevUv - ((edgeFlow + curl) * uDt) / WORLD_SIZE;
    vec4 carried = fetchCell(backtraceUv);
    float diffusion = clamp(uDt * 0.45, 0.0, 0.012);
    carried.ba = mix(carried.ba, neighborAvg.ba, diffusion);

    // Smooth edge fade inside outer 10 cells to avoid wrap-around artifacts
    vec2 edgeDist = min(vUv, 1.0 - vUv) * GRID_RES;
    float minEdge = min(edgeDist.x, edgeDist.y);
    float boundary = smoothstep(0.0, 10.0, minEdge);

    // Crisp foam & subsurface bubble production (strictly gated by moveGate, eroding low-value haze cleanly)
    float production = (bow * 1.25 + shoulder * 0.30 + sternQuarter * 1.05 * pulses) * speedFactor;
    float birth = 1.0 - exp(-production * uDt);

    float oldFoam = max(0.0, carried.b * exp(-uDt / 1.35) - 0.045 * uDt);
    float injected = (1.0 - oldFoam) * birth;
    float foam = clamp(oldFoam + injected, 0.0, 1.0) * boundary;

    float renewal = injected / max(oldFoam + injected, 0.0001);
    vec2 flow = mix(mix(carried.rg, edgeFlow, 1.0 - smoothstep(0.001, 0.03, carried.b)) * exp(-uDt / 3.0), worldSourceFlow, renewal);

    // Subsurface aeration bubbles hug the wake cleanly without muddy lingering trails
    float entrainment = clamp(uSpeed / 6.0, 0.0, 1.0) * moveGate;
    float bubbleBirth = 1.0 - exp(-production * (0.55 + entrainment * 0.35) * uDt);
    float oldBubbles = max(0.0, carried.a * exp(-uDt / 1.75) - 0.03 * uDt);
    float bubbles = clamp(oldBubbles + (1.0 - oldBubbles) * bubbleBirth, 0.0, 1.0) * boundary;

    gl_FragColor = vec4(flow, foam, bubbles);
  }
`;

/**
 * GPU ping-pong WebGL2 wake & foam field simulation inspired by `sbobyn/avbd-ship-demo`.
 * Tracks world-anchored surface foam (bow collar + twin stern-quarter streams),
 * subsurface aeration bubbles, and advected flow velocity around the boat.
 */
export default class WakeField {
  /**
   * @param {import('../../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.worldSize = WORLD_SIZE;
    this.origin = new THREE.Vector2(-HALF_WORLD_SIZE, -HALF_WORLD_SIZE);
    this._prevOrigin = new THREE.Vector2().copy(this.origin);

    this._fallbackTexture = new THREE.DataTexture(
      new Uint8Array([0, 0, 0, 0]),
      1,
      1
    );
    this._fallbackTexture.needsUpdate = true;

    this._rtOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
      samples: 0,
    };

    this._rtA = null;
    this._rtB = null;
    this._currentRT = null;
    this._nextRT = null;
    this._createTargets();

    this._simMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPrevState: { value: this._currentRT.texture },
        uOrigin: { value: this.origin },
        uPrevOrigin: { value: this._prevOrigin },
        uTexelShift: { value: new THREE.Vector2(0, 0) },
        uPose: { value: new THREE.Vector4(0, 0, 0, -1) },
        uSpeed: { value: 0 },
        uSignedSpeed: { value: 0 },
        uClock: { value: 0 },
        uDt: { value: FIXED_STEP },
      },
      vertexShader: SIM_VERTEX_SHADER,
      fragmentShader: SIM_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
    });

    this._quadGeo = new THREE.PlaneGeometry(2, 2);
    this._quadMesh = new THREE.Mesh(this._quadGeo, this._simMaterial);
    this._simScene = new THREE.Scene();
    this._simScene.add(this._quadMesh);
    this._simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this._initialized = false;
    this._cleared = false;
    this._prevBoatX = 0;
    this._prevBoatZ = 0;
    this._prevBoatYaw = 0;
  }

  /**
   * Returns the active wake state texture (`R,G` flow, `B` foam, `A` subsurface bubbles).
   * @returns {THREE.Texture}
   */
  getTexture() {
    return this._initialized ? this._currentRT.texture : this._fallbackTexture;
  }

  /**
   * Clears both ping-pong render targets to zero on first GPU pass.
   * @param {THREE.WebGLRenderer} renderer
   * @private
   */
  _clearTargets(renderer) {
    const prevTarget = renderer.getRenderTarget();
    const prevColor = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();

    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this._rtA);
    renderer.clear(true, false, false);
    renderer.setRenderTarget(this._rtB);
    renderer.clear(true, false, false);

    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevColor, prevAlpha);
    this._cleared = true;
  }

  /**
   * Steps the integer-recentered world-space wake simulation on GPU.
   * @param {number} delta
   * @param {number} elapsed
   * @param {THREE.Vector3 | undefined} boatPos
   * @param {number} boatYaw
   * @param {number} boatSpeed
   */
  update(delta, elapsed, boatPos, boatYaw, boatSpeed) {
    const renderer = this.experience.renderer?.instance;
    if (!renderer || !boatPos) {
      return;
    }

    if (!this._cleared) {
      this._clearTargets(renderer);
    }

    const ox =
      Math.floor((boatPos.x - HALF_WORLD_SIZE) / CELL_SIZE) * CELL_SIZE;
    const oz =
      Math.floor((boatPos.z - HALF_WORLD_SIZE) / CELL_SIZE) * CELL_SIZE;

    if (!this._initialized) {
      this.origin.set(ox, oz);
      this._prevOrigin.set(ox, oz);
      this._prevBoatX = boatPos.x;
      this._prevBoatZ = boatPos.z;
      this._prevBoatYaw = boatYaw;
      this._initialized = true;
    }

    const totalDx = boatPos.x - this._prevBoatX;
    const totalDz = boatPos.z - this._prevBoatZ;
    const moveDist = Math.hypot(totalDx, totalDz);
    const yawDiff = Math.atan2(
      Math.sin(boatYaw - this._prevBoatYaw),
      Math.cos(boatYaw - this._prevBoatYaw)
    );

    const substeps =
      moveDist > 5.0
        ? 1
        : Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(moveDist / 0.45)));
    const totalDt = Math.min(Math.max(delta, 0.001), 0.05);
    const subDt = totalDt / substeps;

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    const u = this._simMaterial.uniforms;
    u.uSpeed.value = Math.abs(boatSpeed);
    u.uSignedSpeed.value = boatSpeed;
    u.uClock.value = elapsed;
    u.uDt.value = subDt;

    for (let s = 1; s <= substeps; s++) {
      const frac = s / substeps;
      const sx = this._prevBoatX + totalDx * frac;
      const sz = this._prevBoatZ + totalDz * frac;
      const syaw = this._prevBoatYaw + yawDiff * frac;

      const subOx = Math.floor((sx - HALF_WORLD_SIZE) / CELL_SIZE) * CELL_SIZE;
      const subOz = Math.floor((sz - HALF_WORLD_SIZE) / CELL_SIZE) * CELL_SIZE;

      this._prevOrigin.copy(this.origin);
      this.origin.set(subOx, subOz);

      const shiftU = (this.origin.x - this._prevOrigin.x) / WORLD_SIZE;
      const shiftV = (this.origin.y - this._prevOrigin.y) / WORLD_SIZE;

      u.uPrevState.value = this._currentRT.texture;
      u.uTexelShift.value.set(shiftU, shiftV);
      u.uPose.value.set(sx, sz, -Math.sin(syaw), -Math.cos(syaw));

      renderer.setRenderTarget(this._nextRT);
      renderer.render(this._simScene, this._simCamera);

      const swap = this._currentRT;
      this._currentRT = this._nextRT;
      this._nextRT = swap;
    }

    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;

    this._prevBoatX = boatPos.x;
    this._prevBoatZ = boatPos.z;
    this._prevBoatYaw = boatYaw;
  }

  /**
   * Dispose existing ping-pong render targets cleanly before allocating or tearing down.
   * @private
   */
  _disposeTargets() {
    this._rtA?.dispose?.();
    this._rtB?.dispose?.();
    this._rtA = null;
    this._rtB = null;
    this._currentRT = null;
    this._nextRT = null;
  }

  /**
   * Recreate ping-pong simulation render targets after disposing any prior targets.
   * @private
   */
  _createTargets() {
    this._disposeTargets();
    this._rtA = new THREE.WebGLRenderTarget(GRID_RES, GRID_RES, this._rtOptions);
    this._rtB = new THREE.WebGLRenderTarget(GRID_RES, GRID_RES, this._rtOptions);
    this._currentRT = this._rtA;
    this._nextRT = this._rtB;
    this._cleared = false;
  }

  /**
   * Disposes render targets, simulation shader, and fallback textures.
   */
  destroy() {
    this._disposeTargets();
    this._quadGeo.dispose();
    this._simMaterial.dispose();
    this._fallbackTexture.dispose();
  }
}
