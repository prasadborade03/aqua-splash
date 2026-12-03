import * as THREE from 'three';
import { SEABED_GLSL, sampleSeabedHeight } from './ocean/SeabedModel.js';
import { toThreeColor } from '../utils/color.js';

/**
 * User-tunable underwater fish school colors, counts, speed, and boat shadow.
 */
export const UNDERWATER_LIFE_TUNING = {
  fishShallowColor: '#104558',  // Primary fish silhouette tint
  fishDeepTint: '#1B6E8C',      // Deeper water tint blended into lower fish
  fishMaxOpacity: 0.92,         // Fish silhouette visibility (0.0 - 1.0)
  fishCounts: {
    high: 27,                   // Total fish active on High quality (max 27)
    medium: 18,                 // Total fish active on Medium quality
    low: 12,                    // Total fish active on Low quality
  },
  boatShadowColor: '#000000ff',   // Boat shadow cast onto seabed
  boatShadowMaxOpacity: 0.38,   // Shadow opacity in shallow water
  boatShadowMinOpacity: 0.58,   // Shadow opacity in deep trenches
};

const MAX_FISH = 27;
const SCHOOL_COUNT = 3;
const FISH_PER_SCHOOL = 9;

const QUALITY_FISH_COUNTS = UNDERWATER_LIFE_TUNING.fishCounts;

const ISLAND_X = 8.5;
const ISLAND_Z = -10.5;
const ISLAND_AVOID_RADIUS = 4.6;

const SHADOW_VERTEX_SHADER = /* glsl */ `
  uniform float uShadowOffsetY;

  varying vec2 vUv;
  varying float vViewDist;

  ${SEABED_GLSL}

  void main() {
    vUv = uv;

    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    worldPosition.y = sampleSeabedHeight(worldPosition.xz) + uShadowOffsetY;

    vViewDist = length(cameraPosition - worldPosition.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const SHADOW_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec2 vUv;
  varying float vViewDist;

  void main() {
    // Map UV to [-1, 1] where -Y is local bow (-Z in world after -PI/2 X rotation)
    vec2 p = (vUv - 0.5) * 2.0;

    // Subtle hull taper: narrower at bow (p.y > 0 or < 0 depending on rotation)
    // PlaneGeometry rotated -PI/2 around X maps local +Y -> -Z (bow), so vUv.y = 1 is bow
    float along = p.y;
    float widthScale = mix(0.92, 0.62, smoothstep(-0.3, 0.85, along));
    vec2 hullP = vec2(p.x / widthScale, p.y * 0.92);

    float dist = length(hullP);
    float mask = 1.0 - smoothstep(0.18, 0.96, dist);
    mask = mask * mask;

    float alpha = mask * uOpacity;
    if (alpha <= 0.003) {
      discard;
    }

    float fogFactor = smoothstep(uFogNear, uFogFar, vViewDist);
    vec3 color = mix(uColor, uFogColor, fogFactor);
    alpha *= (1.0 - fogFactor);

    gl_FragColor = vec4(color, alpha);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const FISH_VERTEX_SHADER = /* glsl */ `
  attribute float aPhase;
  attribute float aAlpha;
  attribute float aDepth;

  uniform float uTime;

  varying float vAlpha;
  varying float vDepth;
  varying float vViewDist;

  void main() {
    vAlpha = aAlpha;
    vDepth = aDepth;

    // Traveling sinusoidal tail-swish along fish spine (head at -Z, tail at +Z)
    float tailMask = clamp((position.z + 0.09) / 0.32, 0.0, 1.0);
    float swish = sin(uTime * 6.8 + aPhase - position.z * 11.5);
    vec3 animatedPos = position;
    animatedPos.x += swish * 0.045 * tailMask * tailMask;

    vec4 worldPosition = modelMatrix * instanceMatrix * vec4(animatedPos, 1.0);
    vViewDist = length(cameraPosition - worldPosition.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const FISH_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uDeepTint;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying float vAlpha;
  varying float vDepth;
  varying float vViewDist;

  void main() {
    if (vAlpha <= 0.01) {
      discard;
    }

    // Subtle submergence tinting with water depth + seamless horizon fog
    float depthBlend = clamp((vDepth - 0.8) / 5.5, 0.0, 0.55);
    vec3 color = mix(uColor, uDeepTint, depthBlend);

    float fogFactor = smoothstep(uFogNear, uFogFar, vViewDist);
    color = mix(color, uFogColor, fogFactor);
    float alpha = vAlpha * (1.0 - fogFactor);

    if (alpha <= 0.01) {
      discard;
    }

    gl_FragColor = vec4(color, alpha);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Builds a stylized low-poly fish silhouette geometry oriented with nose at -Z and tail at +Z.
 * @returns {THREE.BufferGeometry}
 */
function createFishGeometry() {
  // Streamlined body + flared forked caudal tail silhouette (18 triangles)
  const positions = new Float32Array([
    // Top left body front
    0.0, 0.025, -0.22,
    -0.052, 0.01, -0.06,
    0.0, 0.032, -0.04,

    // Top right body front
    0.0, 0.025, -0.22,
    0.0, 0.032, -0.04,
    0.052, 0.01, -0.06,

    // Top left mid body
    -0.052, 0.01, -0.06,
    -0.046, 0.008, 0.05,
    0.0, 0.032, -0.04,

    0.0, 0.032, -0.04,
    -0.046, 0.008, 0.05,
    0.0, 0.02, 0.08,

    // Top right mid body
    0.0, 0.032, -0.04,
    0.046, 0.008, 0.05,
    0.052, 0.01, -0.06,

    0.0, 0.032, -0.04,
    0.0, 0.02, 0.08,
    0.046, 0.008, 0.05,

    // Rear taper to tail peduncle (left & right)
    -0.046, 0.008, 0.05,
    -0.014, 0.0, 0.14,
    0.0, 0.02, 0.08,

    0.0, 0.02, 0.08,
    -0.014, 0.0, 0.14,
    0.0, 0.01, 0.14,

    0.046, 0.008, 0.05,
    0.0, 0.02, 0.08,
    0.014, 0.0, 0.14,

    0.0, 0.02, 0.08,
    0.0, 0.01, 0.14,
    0.014, 0.0, 0.14,

    // Belly left & right (adds clean 3D silhouette from oblique diorama angles)
    0.0, -0.018, -0.22,
    0.0, -0.022, -0.04,
    -0.052, 0.01, -0.06,

    0.0, -0.018, -0.22,
    0.052, 0.01, -0.06,
    0.0, -0.022, -0.04,

    -0.052, 0.01, -0.06,
    0.0, -0.022, -0.04,
    -0.046, 0.008, 0.05,

    0.052, 0.01, -0.06,
    0.046, 0.008, 0.05,
    0.0, -0.022, -0.04,

    // Forked caudal tail fin (two crisp lobes)
    0.0, 0.0, 0.135,
    -0.062, 0.008, 0.23,
    0.0, 0.0, 0.185,

    0.0, 0.0, 0.135,
    0.0, 0.0, 0.185,
    0.062, 0.008, 0.23,

    // Subtle pectoral fins for clear overhead fish silhouette
    -0.045, 0.0, -0.05,
    -0.095, -0.005, 0.025,
    -0.045, 0.0, 0.02,

    0.045, 0.0, -0.05,
    0.045, 0.0, 0.02,
    0.095, -0.005, 0.025,
  ]);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Underwater visual life & depth cues beneath the translucent ocean (`renderOrder = 0`):
 * 1. Projected boat depth shadow decal hugging the seabed contour beneath the hull.
 * 2. Instanced schools of dark-teal fish silhouettes swimming along curved orbital/figure-8 reef paths.
 *
 * Total draw calls: 2. Zero per-frame heap allocations.
 */
export default class UnderwaterLife {
  /**
   * @param {import('../Experience.js').default} experience
   * @param {object} [options]
   * @param {THREE.Vector3} [options.sunDirection]
   */
  constructor(experience, options = {}) {
    this.experience = experience;
    this.scene = experience.scene;
    this._quality = 'high';

    const fog = this.scene?.fog;
    const fogColor = fog?.color ?? '#85CED1';
    const fogNear = fog?.near ?? 35;
    const fogFar = fog?.far ?? 110;

    this._sunDirection = (
      options.sunDirection ??
      experience.world?._sunDirection ??
      new THREE.Vector3(14, 24, 12)
    )
      .clone()
      .normalize();

    // 1. Boat Depth Shadow (1 draw call, seabed-conforming vertex shader)
    this.shadowGeometry = new THREE.PlaneGeometry(2.5, 3.8, 10, 10);
    this.shadowGeometry.rotateX(-Math.PI / 2);

    this.shadowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: toThreeColor(UNDERWATER_LIFE_TUNING.boatShadowColor) },
        uOpacity: { value: UNDERWATER_LIFE_TUNING.boatShadowMaxOpacity },
        uShadowOffsetY: { value: 0.05 },
        uFogColor: { value: new THREE.Color(fogColor) },
        uFogNear: { value: fogNear },
        uFogFar: { value: fogFar },
      },
      vertexShader: SHADOW_VERTEX_SHADER,
      fragmentShader: SHADOW_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });

    this.shadowMesh = new THREE.Mesh(this.shadowGeometry, this.shadowMaterial);
    this.shadowMesh.name = 'BoatDepthShadow';
    this.shadowMesh.renderOrder = 0;
    this.shadowMesh.frustumCulled = false;
    this.scene.add(this.shadowMesh);

    // 2. Ambient Underwater Fish Silhouettes (1 InstancedMesh draw call)
    this.fishGeometry = createFishGeometry();

    this._fishPhases = new Float32Array(MAX_FISH);
    this._fishPhaseAttr = new THREE.InstancedBufferAttribute(this._fishPhases, 1);
    this.fishGeometry.setAttribute('aPhase', this._fishPhaseAttr);

    this._fishAlphas = new Float32Array(MAX_FISH);
    this._fishAlphaAttr = new THREE.InstancedBufferAttribute(this._fishAlphas, 1);
    this._fishAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.fishGeometry.setAttribute('aAlpha', this._fishAlphaAttr);

    this._fishDepths = new Float32Array(MAX_FISH);
    this._fishDepthAttr = new THREE.InstancedBufferAttribute(this._fishDepths, 1);
    this._fishDepthAttr.setUsage(THREE.DynamicDrawUsage);
    this.fishGeometry.setAttribute('aDepth', this._fishDepthAttr);

    this.fishMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: toThreeColor(UNDERWATER_LIFE_TUNING.fishShallowColor) },
        uDeepTint: { value: toThreeColor(UNDERWATER_LIFE_TUNING.fishDeepTint) },
        uFogColor: { value: new THREE.Color(fogColor) },
        uFogNear: { value: fogNear },
        uFogFar: { value: fogFar },
      },
      vertexShader: FISH_VERTEX_SHADER,
      fragmentShader: FISH_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
    });

    this.fishMesh = new THREE.InstancedMesh(
      this.fishGeometry,
      this.fishMaterial,
      MAX_FISH
    );
    this.fishMesh.name = 'UnderwaterFishSchools';
    this.fishMesh.renderOrder = 0;
    this.fishMesh.frustumCulled = false;
    this.scene.add(this.fishMesh);

    // Pre-allocated school centers & fish orbital offsets (zero runtime allocations)
    this._schoolCenterX = new Float32Array([-3.6, 4.0, -7.2]);
    this._schoolCenterZ = new Float32Array([2.4, -4.2, -5.4]);
    this._schoolRadiusX = new Float32Array([3.4, 3.0, 3.8]);
    this._schoolRadiusZ = new Float32Array([2.4, 2.2, 2.8]);
    this._schoolSpeed = new Float32Array([0.42, -0.36, 0.34]);
    this._schoolFigure8 = new Uint8Array([1, 0, 1]);
    this._schoolPhase = new Float32Array([0.0, 2.1, 4.3]);

    this._fishSchoolIdx = new Uint8Array(MAX_FISH);
    this._fishOffsetAlong = new Float32Array(MAX_FISH);
    this._fishOffsetLateral = new Float32Array(MAX_FISH);
    this._fishOffsetDepth = new Float32Array(MAX_FISH);
    this._fishScale = new Float32Array(MAX_FISH);
    this._fishBobPhase = new Float32Array(MAX_FISH);

    // Deterministic school layout setup
    let seed = 4291;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) | 0;
      return (seed >>> 0) / 4294967296;
    };

    for (let i = 0; i < MAX_FISH; i++) {
      const school = Math.floor(i / FISH_PER_SCHOOL) % SCHOOL_COUNT;
      const member = i % FISH_PER_SCHOOL;
      this._fishSchoolIdx[i] = school;
      this._fishPhases[i] = rand() * Math.PI * 2;
      this._fishBobPhase[i] = rand() * Math.PI * 2;
      // Stagger fish smoothly behind the school leader with organic lateral spread
      this._fishOffsetAlong[i] = -member * 0.11 - rand() * 0.06;
      this._fishOffsetLateral[i] = ((member % 3) - 1) * 0.42 + (rand() - 0.5) * 0.28;
      this._fishOffsetDepth[i] = -1.15 - (member % 3) * 0.25 - rand() * 0.25;
      this._fishScale[i] = 0.85 + rand() * 0.38;
    }
    this._fishPhaseAttr.needsUpdate = true;

    // Pre-allocated scratch math objects
    this._dummyMatrix = new THREE.Matrix4();
    this._dummyPos = new THREE.Vector3();
    this._dummyQuat = new THREE.Quaternion();
    this._dummyScale = new THREE.Vector3();
    this._dummyEuler = new THREE.Euler(0, 0, 0, 'YXZ');

    this.setQuality(this._quality);
  }

  /**
   * Adjusts active fish count for `'high' | 'medium' | 'low'` quality presets.
   * @param {'high' | 'medium' | 'low'} preset
   * @returns {'high' | 'medium' | 'low'}
   */
  setQuality(preset) {
    const normalized =
      preset === 'low' || preset === 'medium' ? preset : 'high';
    this._quality = normalized;
    this.fishMesh.count = QUALITY_FISH_COUNTS[normalized];
    return this._quality;
  }

  /**
   * Computes a point on a school's curved figure-8 or orbital reef path.
   * Writes result into `this._dummyPos` (x, 0, z) with zero allocations.
   * @param {number} schoolIdx
   * @param {number} angle
   * @private
   */
  _evalSchoolPath(schoolIdx, angle) {
    const cx = this._schoolCenterX[schoolIdx];
    const cz = this._schoolCenterZ[schoolIdx];
    const rx = this._schoolRadiusX[schoolIdx];
    const rz = this._schoolRadiusZ[schoolIdx];

    let x;
    let z;
    if (this._schoolFigure8[schoolIdx] === 1) {
      x = cx + rx * Math.sin(angle);
      z = cz + rz * Math.sin(angle * 2.0) * 0.55;
    } else {
      x = cx + rx * Math.cos(angle);
      z = cz + rz * Math.sin(angle);
    }

    this._dummyPos.set(x, 0, z);
  }

  /**
   * Updates the boat depth shadow decal and underwater fish school paths.
   * @param {number} _delta
   * @param {number} elapsed
   */
  update(_delta, elapsed) {
    const boat = this.experience.world?.boat;
    const boatPos = boat?.group?.position;
    const boatYaw = boat?.yaw ?? 0;

    // 1. Update Boat Depth Shadow projected onto seabed
    if (boatPos) {
      const sunY = Math.max(this._sunDirection.y, 0.35);
      const roughSeabedY = sampleSeabedHeight(boatPos.x, boatPos.z);
      const roughDepth = Math.max(0.5, boatPos.y - roughSeabedY);

      // Slight offset away from sunDirection proportional to water depth
      const offsetFactor = (roughDepth * 0.22) / sunY;
      const shadowX = boatPos.x - this._sunDirection.x * offsetFactor;
      const shadowZ = boatPos.z - this._sunDirection.z * offsetFactor;
      const seabedY = sampleSeabedHeight(shadowX, shadowZ);
      const waterDepth = Math.max(0.5, boatPos.y - seabedY);
      const depthT = THREE.MathUtils.clamp((waterDepth - 1.15) / 7.85, 0.0, 1.0);

      // Scale expands gently with depth (penumbra spread) while opacity softens
      const spreadScale = 0.92 + depthT * 0.65;
      this.shadowMesh.position.set(shadowX, 0, shadowZ);
      this.shadowMesh.rotation.y = boatYaw;
      this.shadowMesh.scale.set(spreadScale, 1, spreadScale);
      this.shadowMaterial.uniforms.uOpacity.value = THREE.MathUtils.lerp(
        UNDERWATER_LIFE_TUNING.boatShadowMaxOpacity,
        UNDERWATER_LIFE_TUNING.boatShadowMinOpacity,
        depthT
      );

      // Recycle any school center that has fallen far behind the sailing boat
      const fwdX = -Math.sin(boatYaw);
      const fwdZ = -Math.cos(boatYaw);
      const rightX = Math.cos(boatYaw);
      const rightZ = -Math.sin(boatYaw);

      for (let s = 0; s < SCHOOL_COUNT; s++) {
        const dx = this._schoolCenterX[s] - boatPos.x;
        const dz = this._schoolCenterZ[s] - boatPos.z;
        if (dx * dx + dz * dz > 28 * 28) {
          const lateralSlot = (s - 1) * 7.5;
          let newX = boatPos.x + fwdX * 18.0 + rightX * lateralSlot;
          let newZ = boatPos.z + fwdZ * 18.0 + rightZ * lateralSlot;

          // Keep school center safely outside Starter Island shoreline
          const idx = newX - ISLAND_X;
          const idz = newZ - ISLAND_Z;
          const idDist = Math.hypot(idx, idz);
          if (idDist < ISLAND_AVOID_RADIUS + 3.5) {
            const inv = 1 / Math.max(idDist, 0.001);
            newX = ISLAND_X + idx * inv * (ISLAND_AVOID_RADIUS + 3.5);
            newZ = ISLAND_Z + idz * inv * (ISLAND_AVOID_RADIUS + 3.5);
          }

          this._schoolCenterX[s] = newX;
          this._schoolCenterZ[s] = newZ;
        }
      }
    }

    // 2. Update Instanced Fish Silhouettes
    this.fishMaterial.uniforms.uTime.value = elapsed;

    const activeFishCount = this.fishMesh.count;
    for (let i = 0; i < activeFishCount; i++) {
      const s = this._fishSchoolIdx[i];
      const baseAngle =
        elapsed * this._schoolSpeed[s] +
        this._schoolPhase[s] +
        this._fishOffsetAlong[i];

      // Evaluate current and slightly ahead positions for smooth heading tangent
      this._evalSchoolPath(s, baseAngle);
      const px = this._dummyPos.x;
      const pz = this._dummyPos.z;

      const aheadDelta = this._schoolSpeed[s] >= 0 ? 0.04 : -0.04;
      this._evalSchoolPath(s, baseAngle + aheadDelta);
      const tx = this._dummyPos.x - px;
      const tz = this._dummyPos.z - pz;
      const tLen = Math.hypot(tx, tz) || 1;
      const dirX = tx / tLen;
      const dirZ = tz / tLen;
      const latX = -dirZ;
      const latZ = dirX;

      let fx = px + latX * this._fishOffsetLateral[i];
      let fz = pz + latZ * this._fishOffsetLateral[i];

      // Gently deflect around Starter Island reef plateau
      const idx = fx - ISLAND_X;
      const idz = fz - ISLAND_Z;
      const islandDist = Math.hypot(idx, idz);
      if (islandDist < ISLAND_AVOID_RADIUS) {
        const inv = 1 / Math.max(islandDist, 0.001);
        fx = ISLAND_X + idx * inv * ISLAND_AVOID_RADIUS;
        fz = ISLAND_Z + idz * inv * ISLAND_AVOID_RADIUS;
      }

      const seabedY = sampleSeabedHeight(fx, fz);
      const minY = seabedY + 0.4;
      const maxY = -0.7;
      const rawY =
        this._fishOffsetDepth[i] +
        Math.sin(elapsed * 1.4 + this._fishBobPhase[i]) * 0.12;
      const fy =
        minY <= maxY
          ? THREE.MathUtils.clamp(rawY, minY, maxY)
          : maxY;

      // Orient fish nose (-Z) along (dirX, dirZ)
      const yaw = Math.atan2(-dirX, -dirZ);
      const roll = Math.sin(elapsed * 1.6 + this._fishBobPhase[i]) * 0.08;
      this._dummyEuler.set(0, yaw, roll);
      this._dummyQuat.setFromEuler(this._dummyEuler);

      const fishScale = this._fishScale[i];
      this._dummyPos.set(fx, fy, fz);
      this._dummyScale.set(fishScale, fishScale, fishScale);
      this._dummyMatrix.compose(
        this._dummyPos,
        this._dummyQuat,
        this._dummyScale
      );
      this.fishMesh.setMatrixAt(i, this._dummyMatrix);

      // Fade fish softly if water column gets too shallow
      const clearance = maxY - seabedY;
      this._fishAlphas[i] = THREE.MathUtils.clamp(
        (clearance - 0.15) / 0.45,
        0.0,
        UNDERWATER_LIFE_TUNING.fishMaxOpacity
      );
      this._fishDepths[i] = -fy;
    }

    this.fishMesh.instanceMatrix.needsUpdate = true;
    this._fishAlphaAttr.needsUpdate = true;
    this._fishDepthAttr.needsUpdate = true;
  }

  /**
   * Removes underwater shadow and fish meshes and disposes GPU resources.
   */
  destroy() {
    this.scene.remove(this.shadowMesh);
    this.shadowGeometry.dispose();
    this.shadowMaterial.dispose();

    this.scene.remove(this.fishMesh);
    this.fishGeometry.dispose();
    this.fishMaterial.dispose();
    if (typeof this.fishMesh.dispose === 'function') {
      this.fishMesh.dispose();
    }
  }
}
