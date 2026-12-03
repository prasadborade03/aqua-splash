import * as THREE from 'three';
import { SEABED_GLSL } from './ocean/SeabedModel.js';
import { toThreeColor } from '../utils/color.js';

/**
 * User-tunable seabed terrain colors & underwater caustic shimmer.
 */
export const SEABED_TUNING = {
  shallowSandColor: '#E6D6AE',  // Warm sunlit shallow sandbanks
  midReefLightColor: '#9FD6CE', // Light aqua-mint reef shelves
  midReefTealColor: '#6BBAC0',  // Mid-depth reef slopes
  deepTrenchColor: '#2B6E87',   // Deep seabed color (lighter so bottom detail reads softly)
  causticColor: '#E9FBF7',      // Underwater caustic light tint
  causticStrength: 0.28,        // Brightness of animated seabed caustics (0.0 - 0.6)
};

const SEABED_SIZE = 220;
const SEABED_SEGMENTS = 112;

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vSeabedY;
  varying float vTerrace;
  varying float vViewDist;

  ${SEABED_GLSL}

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);

    float h = sampleSeabedHeight(worldPosition.xz);
    float terrace = sampleSeabedTerrace(worldPosition.xz);

    // Analytic-style finite-difference normal in world XZ for smooth terrace lighting.
    float eps = 0.65;
    float hx = sampleSeabedHeight(worldPosition.xz + vec2(eps, 0.0));
    float hz = sampleSeabedHeight(worldPosition.xz + vec2(0.0, eps));
    vec3 worldNormal = normalize(vec3(h - hx, eps, h - hz));

    worldPosition.y = h;

    vWorldPos = worldPosition.xyz;
    vWorldNormal = worldNormal;
    vSeabedY = h;
    vTerrace = terrace;
    vViewDist = length(cameraPosition - worldPosition.xyz);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uShallowSandColor;
  uniform vec3 uMidReefLightColor;
  uniform vec3 uMidReefTealColor;
  uniform vec3 uDeepTrenchColor;
  uniform vec3 uCausticColor;
  uniform float uCausticStrength;
  uniform vec3 uSunColor;
  uniform vec3 uSunDirection;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vSeabedY;
  varying float vTerrace;
  varying float vViewDist;

  float causticPattern(vec2 uv, float time) {
    vec2 p1 = uv * 0.42 + vec2(time * 0.16, -time * 0.12);
    vec2 p2 = vec2(uv.x * 0.78 - uv.y * 0.62, uv.x * 0.62 + uv.y * 0.78) * 0.51 + vec2(-time * 0.14, time * 0.18);

    float a = sin(p1.x * 2.1 + sin(p1.y * 1.9 + time * 0.55));
    float b = sin(p2.y * 2.3 + cos(p2.x * 1.7 - time * 0.48));
    float net = 1.0 - abs(a + b) * 0.5;
    return smoothstep(0.62, 0.96, net);
  }

  void main() {
    vec3 normal = normalize(vWorldNormal);
    vec3 lightDir = normalize(uSunDirection);

    // Depth bands matching SeabedModel elevation [-9.0, -1.15].
    float shallowMask = smoothstep(-3.1, -1.35, vSeabedY);
    float midUpperMask = smoothstep(-5.6, -2.5, vSeabedY);
    float trenchMask = smoothstep(-5.2, -8.4, vSeabedY);

    vec3 baseColor = mix(uMidReefTealColor, uMidReefLightColor, midUpperMask);
    baseColor = mix(baseColor, uShallowSandColor, shallowMask);
    baseColor = mix(baseColor, uDeepTrenchColor, trenchMask);

    // Subtle terrace rim / slope contrast so stepped sandbanks read clearly.
    float slope = clamp(1.0 - normal.y, 0.0, 1.0);
    float terraceRipple = sin(vTerrace * 37.6991) * 0.5 + 0.5;
    baseColor *= mix(1.0, 0.86, smoothstep(0.06, 0.35, slope));
    baseColor = mix(baseColor, baseColor * 1.05, terraceRipple * 0.25 * (1.0 - trenchMask));

    // Soft wrap directional sunlight suited for miniature coastal diorama.
    float ndotl = dot(normal, lightDir);
    float wrapDiffuse = smoothstep(-0.4, 1.0, ndotl);
    vec3 litColor = baseColor * mix(0.76, 1.12, wrapDiffuse);
    litColor += uSunColor * 0.05 * max(ndotl, 0.0) * (1.0 - trenchMask * 0.8);

    // Subtle animated underwater caustic shimmer on shallow and mid shelves.
    float causticDepth = smoothstep(-6.0, -1.4, vSeabedY);
    float c1 = causticPattern(vWorldPos.xz, uTime);
    float c2 = causticPattern(vWorldPos.xz * 1.37 + vec2(4.2, -2.7), uTime * 0.85);
    float caustic = (c1 * 0.62 + c2 * 0.38) * causticDepth * mix(0.45, 1.0, wrapDiffuse);
    litColor += uCausticColor * caustic * uCausticStrength;

    // Seamless horizon fog blend matching scene.fog.
    float fogFactor = smoothstep(uFogNear, uFogFar, vViewDist);
    vec3 finalColor = mix(litColor, uFogColor, fogFactor);

    gl_FragColor = vec4(finalColor, 1.0);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Infinite boat-centered vertex-snapped stylized seabed terrain mesh.
 * Displaced 100% on the GPU via `SEABED_GLSL` in a single draw call with
 * zero per-frame allocations.
 */
export default class Seabed {
  /**
   * @param {import('../Experience.js').default} experience
   * @param {object} [options]
   * @param {THREE.Vector3} [options.sunDirection]
   */
  constructor(experience, options = {}) {
    this.experience = experience;
    this.scene = experience.scene;
    this._gridStep = SEABED_SIZE / SEABED_SEGMENTS;

    const fog = this.scene?.fog;
    const sunDirection =
      options.sunDirection ?? new THREE.Vector3(14, 24, 12).normalize();

    this.geometry = new THREE.PlaneGeometry(
      SEABED_SIZE,
      SEABED_SIZE,
      SEABED_SEGMENTS,
      SEABED_SEGMENTS
    );

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uShallowSandColor: { value: toThreeColor(SEABED_TUNING.shallowSandColor) },
        uMidReefLightColor: { value: toThreeColor(SEABED_TUNING.midReefLightColor) },
        uMidReefTealColor: { value: toThreeColor(SEABED_TUNING.midReefTealColor) },
        uDeepTrenchColor: { value: toThreeColor(SEABED_TUNING.deepTrenchColor) },
        uCausticColor: { value: toThreeColor(SEABED_TUNING.causticColor) },
        uCausticStrength: { value: SEABED_TUNING.causticStrength },
        uSunColor: { value: new THREE.Color('#FFF6E8') },
        uSunDirection: { value: sunDirection.clone().normalize() },
        uFogColor: { value: new THREE.Color(fog?.color ?? '#85CED1') },
        uFogNear: { value: fog?.near ?? 35 },
        uFogFar: { value: fog?.far ?? 110 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0;
    this.mesh.renderOrder = 0;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'SeabedTerrain';

    this.scene.add(this.mesh);
  }

  /**
   * Advances caustic animation time and snaps the seabed grid in discrete
   * vertex increments around the boat's XZ position.
   *
   * @param {number} _delta
   * @param {number} elapsed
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
   * Removes the seabed mesh and disposes GPU geometry and material.
   */
  destroy() {
    this.scene.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
