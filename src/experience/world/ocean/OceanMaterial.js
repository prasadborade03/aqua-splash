import * as THREE from 'three';
import { SEABED_GLSL } from './SeabedModel.js';
import { toThreeColor } from '../../utils/color.js';

/**
 * User-tunable ocean palette, transparency, and depth gradient controls.
 */
export const OCEAN_TUNING = {
  shallowCrestColor: '#A6ECE5',
  baseColor: '#85CED1',       // PANTONE 14-4812 Aqua Splash
  midColor: '#5CC6D0',
  deepColor: '#3B9CB3',       // Lighter sunlit deep aqua (was #1B6E8C)
  abyssColor: '#2E839B',      // Lighter trench aqua (was #13526E)
  shallowAlpha: 0.52,         // Lower alpha lets underwater plants & fish show clearly
  midAlpha: 0.38,
  deepAlpha: 0.56,
  maxGradientDepth: 10.5,     // Wider depth span for smooth light-to-dark transitions
  causticStrength: 0.26,
  sparkleStrength: 0.72,
};

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec2 uWaveDirs[4];
  uniform vec4 uWaveParams[4];

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vWaveHeight;
  varying float vViewDist;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);

    float height = 0.0;
    float dHx = 0.0;
    float dHz = 0.0;

    for (int i = 0; i < 4; i++) {
      vec2 dir = uWaveDirs[i];
      float freq = uWaveParams[i].x;
      float amp = uWaveParams[i].y;
      float speed = uWaveParams[i].z;
      float phase = uWaveParams[i].w;

      float theta = freq * (dir.x * worldPosition.x + dir.y * worldPosition.z) + speed * uTime + phase;
      float s = sin(theta);
      float c = cos(theta);
      float slope = amp * freq * c;

      height += amp * s;
      dHx += slope * dir.x;
      dHz += slope * dir.y;
    }

    worldPosition.y += height;

    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(vec3(-dHx, 1.0, -dHz));
    vWaveHeight = height;
    vViewDist = length(cameraPosition - worldPosition.xyz);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uMaxAmplitude;
  uniform vec3 uShallowCrestColor;
  uniform vec3 uBaseColor;
  uniform vec3 uMidColor;
  uniform vec3 uDeepColor;
  uniform vec3 uAbyssColor;
  uniform vec3 uCrestColor;
  uniform vec3 uRibbonColor;
  uniform vec3 uRimColor;
  uniform vec3 uAerationColor;
  uniform vec3 uFoamColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDirection;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec3 uIslandShore;
  uniform float uShallowAlpha;
  uniform float uMidAlpha;
  uniform float uDeepAlpha;
  uniform float uMaxGradientDepth;
  uniform float uCausticStrength;
  uniform float uSparkleStrength;
  uniform sampler2D uWakeMap;
  uniform vec2 uWakeOrigin;
  uniform float uWakeSize;
  uniform sampler2D uFoamTex;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vWaveHeight;
  varying float vViewDist;

  ${SEABED_GLSL}

  // Integer-free 2D hash for artifact-free procedural Voronoi caustics and sparkles.
  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  // Smooth animated Voronoi cellular edge web (0 inside cells, 1 along liquid cell borders).
  float voronoiCaustic(vec2 uv, float time) {
    vec2 n = floor(uv);
    vec2 f = fract(uv);
    float d1 = 8.0;
    float d2 = 8.0;

    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = hash22(n + g);
        vec2 pt = 0.5 + 0.40 * sin(time * 0.55 + 6.2831853 * o);
        vec2 r = g + pt - f;
        float d = dot(r, r);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) {
          d2 = d;
        }
      }
    }

    float edge = max(sqrt(d2) - sqrt(d1), 0.0);
    float web = max(1.0 - smoothstep(0.0, 0.36, edge), 0.0001);
    return pow(web, 2.35);
  }

  // Organic twinkling sun micro-sparkles centered on jittered Voronoi points (zero grid lines).
  float voronoiSparkle(vec2 uv, float time, float viewDist) {
    vec2 n = floor(uv);
    vec2 f = fract(uv);
    float d1 = 8.0;
    vec2 bestRnd = vec2(0.0);

    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = hash22(n + g);
        vec2 pt = 0.5 + 0.41 * sin(time * 1.15 + 6.2831853 * o);
        vec2 r = g + pt - f;
        float d = dot(r, r);
        if (d < d1) {
          d1 = d;
          bestRnd = o;
        }
      }
    }

    float dist = sqrt(d1);
    float radius = mix(0.080, 0.145, clamp(viewDist / 44.0, 0.0, 1.0));
    float dotMask = smoothstep(radius, radius * 0.14, dist);
    float sparseGate = step(0.42, fract(bestRnd.x * 17.31 + bestRnd.y * 9.17));
    float tw = max(0.0, sin(time * (1.85 + bestRnd.y * 2.25) + bestRnd.x * 6.2831853));
    float twinkle = tw * tw * tw;
    return dotMask * sparseGate * twinkle;
  }

  void main() {
    // Low-frequency analytic surface ripples for gentle, alias-free water shimmer.
    float rippleA = cos(vWorldPos.x * 0.52 + vWorldPos.z * 0.34 + uTime * 0.85);
    float rippleB = cos(vWorldPos.x * -0.41 + vWorldPos.z * 0.59 - uTime * 0.72);
    vec3 shimmerOffset = vec3(
      rippleA * 0.020 - rippleB * 0.015,
      0.0,
      rippleA * 0.014 + rippleB * 0.020
    );
    vec3 normal = normalize(vWorldNormal + shimmerOffset);

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 lightDir = normalize(uSunDirection);

    // Optical depth between wave surface and terraced seabed, factoring view-ray slant.
    float seabedY = sampleSeabedHeight(vWorldPos.xz);
    float verticalDepth = max(vWorldPos.y - seabedY, 0.0);
    float opticalDepth = verticalDepth / max(viewDir.y, 0.38);

    // Smooth continuous Pantone 14-4812 Aqua Splash depth gradient (zero contour step lines)
    // & higher clarity so underwater flora and fish remain clearly visible:
    float depthNorm = clamp((opticalDepth - 0.35) / max(uMaxGradientDepth, 1.0), 0.0, 1.0);
    float smoothDepth = depthNorm * depthNorm * (3.0 - 2.0 * depthNorm);

    vec3 waterColor = mix(uShallowCrestColor, uBaseColor, smoothstep(0.0, 0.28, smoothDepth));
    waterColor = mix(waterColor, uMidColor, smoothstep(0.18, 0.62, smoothDepth));
    waterColor = mix(waterColor, uDeepColor, smoothstep(0.42, 0.88, smoothDepth));
    waterColor = mix(waterColor, uAbyssColor, smoothstep(0.68, 1.0, smoothDepth));

    float deepBlend = smoothstep(0.45, 0.95, smoothDepth);

    float waterAlpha = mix(uShallowAlpha, uMidAlpha, smoothstep(0.0, 0.55, smoothDepth));
    waterAlpha = mix(waterAlpha, uDeepAlpha, smoothstep(0.40, 1.0, smoothDepth));

    // Gentle wave crest highlight + wrap diffuse lighting to preserve miniature-world luminosity.
    float hNorm = clamp(vWaveHeight / max(uMaxAmplitude, 0.0001), -1.0, 1.0);
    float crestMix = smoothstep(0.05, 0.95, hNorm);
    waterColor = mix(waterColor, uCrestColor, crestMix * 0.22 * (1.0 - deepBlend * 0.55));

    float ndotl = dot(normal, lightDir);
    float diffuse = smoothstep(-0.35, 1.0, ndotl);
    waterColor *= mix(0.90, 1.07, diffuse);

    // Stylized curved water-flow ribbon bands scrolling organically across the surface.
    vec2 flowPos = vWorldPos.xz;
    float warpA = sin(flowPos.x * 0.052 + flowPos.y * 0.034 + uTime * 0.14) * 3.4;
    float warpB = cos(flowPos.x * 0.036 - flowPos.y * 0.058 - uTime * 0.11) * 2.7;
    float flowCoord = flowPos.x * 0.44 + flowPos.y * 0.76 + warpA + warpB;
    float crossCoord = flowPos.x * 0.76 - flowPos.y * 0.44 + warpB * 0.75;

    float ribbonWaveA = sin(flowCoord * 0.34 - uTime * 0.48);
    float taperA = smoothstep(-0.30, 0.65, sin(crossCoord * 0.18 - uTime * 0.22 + warpA * 0.35));
    float ribbonA = smoothstep(0.32, 0.88, ribbonWaveA) * taperA;

    float flowCoordB = flowPos.x * 0.28 + flowPos.y * 0.62 + warpB * 1.15;
    float ribbonWaveB = sin(flowCoordB * 0.48 - uTime * 0.36 + 2.1);
    float taperB = smoothstep(-0.25, 0.70, cos(crossCoord * 0.14 + uTime * 0.17));
    float ribbonB = smoothstep(0.45, 0.92, ribbonWaveB) * taperB;

    float flowRibbon = clamp(ribbonA * 0.85 + ribbonB * 0.45, 0.0, 1.0);
    flowRibbon *= 1.0 - smoothstep(28.0, 72.0, vViewDist);
    waterColor = mix(waterColor, uRibbonColor, flowRibbon * 0.20);
    waterAlpha = mix(waterAlpha, min(waterAlpha + 0.07, 0.96), flowRibbon * 0.5);

    // Sample world-anchored ship wake field and seamless cellular/noise foam channels.
    vec2 wakeUV = (vWorldPos.xz - uWakeOrigin) / max(uWakeSize, 0.001);
    float insideWake = step(0.01, wakeUV.x) * step(wakeUV.x, 0.99)
                     * step(0.01, wakeUV.y) * step(wakeUV.y, 0.99);
    vec4 wakeSample = texture2D(uWakeMap, clamp(wakeUV, 0.005, 0.995)) * insideWake;

    // Two rotated, incommensurate world-space foam samples break cellular lattice repetition.
    vec2 foamUV = vWorldPos.xz;
    vec2 rotatedUV = vec2(foamUV.x * 0.8 - foamUV.y * 0.6, foamUV.x * 0.6 + foamUV.y * 0.8);
    vec4 detailA = texture2D(uFoamTex, foamUV * 0.31);
    vec4 detailB = texture2D(uFoamTex, rotatedUV * 0.43 + vec2(0.317, 0.731));
    float patches = texture2D(uFoamTex, foamUV * 0.085).a;

    // Dual-scrolling, domain-warped Voronoi cellular caustics & aqua-mint light webs (zero grid lines).
    vec2 warpNoise = texture2D(uFoamTex, foamUV * 0.042 + vec2(uTime * 0.012, -uTime * 0.009)).ra;
    vec2 causticWarp = (warpNoise - 0.5) * 0.95 + normal.xz * 1.35;
    vec2 cBase = foamUV + causticWarp;
    vec2 cUV1 = vec2(cBase.x * 0.927 - cBase.y * 0.375, cBase.x * 0.375 + cBase.y * 0.927) * 0.46
              + vec2(uTime * 0.085, uTime * 0.045);
    vec2 cUV2 = vec2(cBase.x * 0.629 + cBase.y * 0.777, -cBase.x * 0.777 + cBase.y * 0.629) * 0.71
              + vec2(-uTime * 0.065, uTime * 0.095);

    float causticA = voronoiCaustic(cUV1, uTime * 0.90);
    float causticB = voronoiCaustic(cUV2, -uTime * 0.75);
    float causticNodes = min(causticA, causticB);
    float causticWeb = clamp(causticA * 0.44 + causticB * 0.38 + causticNodes * 0.88, 0.0, 1.0);
    float causticDepthFade = mix(1.0, 0.24, smoothstep(2.2, 8.2, opticalDepth));
    float causticDistFade = 1.0 - smoothstep(18.0, 56.0, vViewDist);
    float causticMask = causticDepthFade * causticDistFade * mix(0.68, 1.15, diffuse);
    vec3 causticTint = mix(uShallowCrestColor, uRibbonColor, 0.55);
    waterColor = mix(waterColor, causticTint, clamp(causticWeb * causticMask * uCausticStrength, 0.0, 0.36));
    waterColor += uSunColor * causticNodes * causticMask * 0.09;

    // Crisp aerated turquoise wake tint before Fresnel/specular glints.
    float aerationMask = smoothstep(0.08, 0.45, wakeSample.a);
    waterColor = mix(waterColor, uAerationColor, aerationMask * 0.34);

    // Subtle Schlick Fresnel rim toward sky/horizon aqua.
    float ndotv = clamp(dot(normal, viewDir), 0.0, 1.0);
    float fresnel = 0.04 + 0.96 * pow(max(1.0 - ndotv, 0.0001), 4.0);
    waterColor = mix(waterColor, uRimColor, fresnel * 0.30);

    // Gentle stylized sun specular highlight.
    vec3 halfVec = normalize(lightDir + viewDir);
    float ndoth = max(dot(normal, halfVec), 0.0);
    float specular = pow(max(ndoth, 0.0001), 42.0) * 0.20 + smoothstep(0.968, 0.992, ndoth) * 0.16;
    waterColor += uSunColor * specular * (1.0 - clamp(wakeSample.b, 0.0, 1.0) * 0.35);

    // Sharpened stylized graphic hull collar & V-wake foam bands (crisp white, not muddy gray).
    float wakeBreakup = (patches - 0.5) * 0.18 + (detailA.r - 0.5) * 0.12;
    float wakeSignal = wakeSample.b + wakeBreakup * smoothstep(0.02, 0.25, wakeSample.b);
    float primaryWakeFoam = smoothstep(0.22, 0.29, wakeSignal);
    float outerLacePattern = smoothstep(0.36, 0.54, detailA.g * 0.58 + detailB.g * 0.42);
    float secondaryWakeFoam = smoothstep(0.10, 0.16, wakeSignal) * (1.0 - primaryWakeFoam) * outerLacePattern;
    float wakeFoam = clamp(primaryWakeFoam * 0.95 + secondaryWakeFoam * 0.78, 0.0, 1.0);

    // Crisp, layered, Voronoi-eroded stylized shoreline & shallow reef-shelf foam.
    float cellWeb = clamp(detailA.g * 0.56 + detailB.g * 0.44, 0.0, 1.0);
    float cellErosion = mix(patches, cellWeb, 0.62);

    vec2 toIsland = vWorldPos.xz - uIslandShore.xy;
    float dIsland = length(toIsland);
    float shoreAngle = atan(toIsland.y, toIsland.x);
    float shoreWarp = (patches - 0.5) * 0.36
                    + (detailA.r - 0.5) * 0.16
                    + sin(shoreAngle * 5.0 + uTime * 0.40) * 0.06
                    + cos(shoreAngle * 3.0 - uTime * 0.30) * 0.05;
    float shoreRel = (dIsland + shoreWarp) - uIslandShore.z;

    float tideBreath = sin(uTime * 1.35 + shoreAngle * 2.0) * 0.07;
    float innerBand = 1.0 - smoothstep(0.05, 0.44, abs(shoreRel - (0.14 + tideBreath)));
    float innerMask = smoothstep(-0.32, -0.02, shoreRel);
    float innerSignal = innerBand * innerMask + (cellErosion - 0.42) * 0.38 * innerMask;
    float innerFoam = smoothstep(0.46, 0.54, innerSignal) * innerMask;

    float surfZone = smoothstep(-0.08, 0.18, shoreRel) * (1.0 - smoothstep(0.55, 1.85, shoreRel));
    float inwardSurf = max(sin(shoreRel * 7.8 + uTime * 1.70 + patches * 2.4) * 0.5 + 0.5, 0.0001);
    float surfSignal = surfZone * pow(inwardSurf, 1.35) * 0.95 + (cellErosion - 0.46) * 0.52 * surfZone;
    float islandSurfFoam = smoothstep(0.50, 0.58, surfSignal) * surfZone;

    // Keep reef foam subtle & strictly near ultra-shallow shelves (no contour lines across mid-depth).
    float reefAreaMask = smoothstep(4.2, 6.2, dIsland);
    float shallowEnvelope = smoothstep(0.85, 0.35, verticalDepth);
    float reefPulse = sin(verticalDepth * 7.5 + uTime * 1.25 + patches * 3.0) * 0.5 + 0.5;
    float reefSignal = shallowEnvelope * reefPulse * 0.65 * reefAreaMask
                     + (cellErosion - 0.52) * 0.45 * shallowEnvelope * reefAreaMask;
    float reefFoam = smoothstep(0.56, 0.66, reefSignal) * shallowEnvelope * reefAreaMask;

    float islandFoam = max(innerFoam, islandSurfFoam * 0.92);
    float shoreFoam = clamp(max(islandFoam, reefFoam * 0.55), 0.0, 1.0);

    // Composite crisp graphic white foam with high opacity over translucent water.
    float totalFoam = clamp(max(wakeFoam, shoreFoam), 0.0, 1.0);
    vec3 litFoam = uFoamColor * mix(0.96, 1.04, diffuse);
    waterColor = mix(waterColor, litFoam, totalFoam);
    waterAlpha = mix(waterAlpha, 0.97, totalFoam);

    // Organic twinkling sun sparkles across sunlit wave crests (alias-free distance fade).
    vec2 spUV1 = vec2(foamUV.x * 0.836 - foamUV.y * 0.548, foamUV.x * 0.548 + foamUV.y * 0.836) * 1.32
               + vec2(uTime * 0.06, -uTime * 0.04) + normal.xz * 0.65;
    vec2 spUV2 = vec2(foamUV.x * 0.629 + foamUV.y * 0.777, -foamUV.x * 0.777 + foamUV.y * 0.629) * 1.88
               + vec2(-uTime * 0.05, uTime * 0.07) - normal.xz * 0.55;
    float sparkleA = voronoiSparkle(spUV1, uTime, vViewDist);
    float sparkleB = voronoiSparkle(spUV2, uTime * 1.12 + 3.1, vViewDist);
    float crestBias = mix(0.28, 1.0, smoothstep(-0.25, 0.75, hNorm));
    float sunFace = smoothstep(0.48, 0.92, ndoth) * smoothstep(0.05, 0.75, diffuse);
    float sparkleDistFade = 1.0 - smoothstep(14.0, 44.0, vViewDist);
    float sparkleFoamMask = 1.0 - clamp(totalFoam * 1.2 + wakeSample.b * 0.8, 0.0, 1.0);
    float sunGlitter = clamp(sparkleA + sparkleB * 0.75, 0.0, 1.0)
                     * crestBias * sunFace * sparkleDistFade * sparkleFoamMask;
    waterColor += uSunColor * sunGlitter * uSparkleStrength;

    // Seamless horizon fog blend matching Experience scene fog.
    float fogFactor = smoothstep(uFogNear, uFogFar, vViewDist);
    vec3 finalColor = mix(waterColor, uFogColor, fogFactor);
    float finalAlpha = mix(waterAlpha, 1.0, smoothstep(0.35, 1.0, fogFactor));

    gl_FragColor = vec4(finalColor, finalAlpha);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const FALLBACK_TEXTURE = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
FALLBACK_TEXTURE.needsUpdate = true;

/**
 * Creates a lightweight stylized WebGL ocean ShaderMaterial synchronized
 * with the CPU WaveModel, optical seabed depth, world-anchored WakeField,
 * and scene sun/fog lighting.
 *
 * @param {object} options
 * @param {import('./WaveModel.js').default} options.waveModel
 * @param {THREE.Vector3} [options.sunDirection]
 * @param {THREE.Color | string | number} [options.fogColor]
 * @param {number} [options.fogNear]
 * @param {number} [options.fogFar]
 * @param {THREE.Texture} [options.foamTexture]
 * @param {THREE.Vector3} [options.islandShore] - (x, z, waterlineRadius) for Starter Island shoal ring.
 * @returns {THREE.ShaderMaterial}
 */
export function createOceanMaterial({
  waveModel,
  sunDirection = new THREE.Vector3(14, 24, 12).normalize(),
  fogColor = '#85CED1',
  fogNear = 35,
  fogFar = 110,
  foamTexture = FALLBACK_TEXTURE,
  islandShore = new THREE.Vector3(8.5, -10.5, 3.05),
}) {
  const { dirs, params } = waveModel.getUniformArrays();

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWaveDirs: { value: dirs },
      uWaveParams: { value: params },
      uMaxAmplitude: { value: waveModel.maxAmplitude },
      uShallowCrestColor: { value: toThreeColor(OCEAN_TUNING.shallowCrestColor) },
      uBaseColor: { value: toThreeColor(OCEAN_TUNING.baseColor) },
      uMidColor: { value: toThreeColor(OCEAN_TUNING.midColor) },
      uDeepColor: { value: toThreeColor(OCEAN_TUNING.deepColor) },
      uAbyssColor: { value: toThreeColor(OCEAN_TUNING.abyssColor) },
      uCrestColor: { value: new THREE.Color('#9EE0E2') },
      uRibbonColor: { value: new THREE.Color('#B4F0EC') },
      uRimColor: { value: new THREE.Color('#D4F3F5') },
      uAerationColor: { value: new THREE.Color('#9BE6DF') },
      uFoamColor: { value: new THREE.Color('#FFFFFF') },
      uSunColor: { value: new THREE.Color('#FFF6E8') },
      uSunDirection: { value: sunDirection.clone().normalize() },
      uFogColor: { value: new THREE.Color(fogColor) },
      uFogNear: { value: fogNear },
      uFogFar: { value: fogFar },
      uIslandShore: { value: islandShore.clone() },
      uShallowAlpha: { value: OCEAN_TUNING.shallowAlpha },
      uMidAlpha: { value: OCEAN_TUNING.midAlpha },
      uDeepAlpha: { value: OCEAN_TUNING.deepAlpha },
      uMaxGradientDepth: { value: OCEAN_TUNING.maxGradientDepth },
      uCausticStrength: { value: OCEAN_TUNING.causticStrength },
      uSparkleStrength: { value: OCEAN_TUNING.sparkleStrength },
      uWakeMap: { value: FALLBACK_TEXTURE },
      uWakeOrigin: { value: new THREE.Vector2(-32, -32) },
      uWakeSize: { value: 64.0 },
      uFoamTex: { value: foamTexture },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
}
