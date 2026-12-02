import * as THREE from 'three';
import { SEABED_GLSL } from './SeabedModel.js';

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
  uniform sampler2D uWakeMap;
  uniform vec2 uWakeOrigin;
  uniform float uWakeSize;
  uniform sampler2D uFoamTex;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vWaveHeight;
  varying float vViewDist;

  ${SEABED_GLSL}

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

    // Depth-based Pantone 14-4812 Aqua Splash palette & translucency curve:
    // - Shallow (0-2.5m): luminous #9BE6DF / #85CED1, alpha ~0.36-0.58
    // - Mid (2.5-6m): vibrant turquoise-aqua #4AB4C4
    // - Deep (>6m): rich deep teal-blue #1B6E8C / #13526E, alpha ~0.88-0.95
    float shallowBlend = smoothstep(0.6, 2.2, opticalDepth);
    vec3 shallowWater = mix(uShallowCrestColor, uBaseColor, shallowBlend);

    float midBlend = smoothstep(2.0, 3.8, opticalDepth);
    vec3 waterColor = mix(shallowWater, uMidColor, midBlend);

    float deepBlend = smoothstep(5.0, 7.6, opticalDepth);
    float abyssBlend = smoothstep(7.4, 11.2, opticalDepth);
    vec3 trenchColor = mix(uDeepColor, uAbyssColor, abyssBlend);
    waterColor = mix(waterColor, trenchColor, deepBlend);

    float alphaShallow = mix(0.36, 0.58, smoothstep(0.4, 2.5, opticalDepth));
    float alphaMid = mix(0.58, 0.87, smoothstep(2.5, 6.0, opticalDepth));
    float alphaDeep = mix(0.88, 0.95, smoothstep(6.0, 10.5, opticalDepth));
    float waterAlpha = mix(alphaShallow, alphaMid, smoothstep(2.1, 3.0, opticalDepth));
    waterAlpha = mix(waterAlpha, alphaDeep, smoothstep(5.4, 6.6, opticalDepth));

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
    waterColor = mix(waterColor, uRibbonColor, flowRibbon * 0.26);
    waterAlpha = mix(waterAlpha, min(waterAlpha + 0.07, 0.96), flowRibbon * 0.5);

    // Subtle diamond/caustic wave shimmer readable from the 45-degree camera angle.
    vec2 cUV = vec2(
      vWorldPos.x * 0.72 + vWorldPos.z * 0.69,
      vWorldPos.x * -0.69 + vWorldPos.z * 0.72
    );
    float cWarp1 = sin(cUV.y * 0.78 + uTime * 0.85) * 0.85;
    float cWarp2 = cos(cUV.x * 0.82 - uTime * 0.76) * 0.85;
    float ridge1 = max(0.0, 1.0 - abs(sin(cUV.x * 1.05 + cWarp1 + uTime * 0.68)));
    float ridge2 = max(0.0, 1.0 - abs(sin(cUV.y * 1.02 + cWarp2 - uTime * 0.62)));
    float web1 = pow(ridge1, 5.5);
    float web2 = pow(ridge2, 5.5);
    float diamondGlint = clamp(web1 * web2 * 2.2 + (web1 + web2) * 0.14, 0.0, 1.0);
    float shimmerFade = (1.0 - smoothstep(18.0, 52.0, vViewDist)) * mix(1.0, 0.48, deepBlend);
    waterColor += uSunColor * diamondGlint * shimmerFade * 0.24;

    // Sample world-anchored ship wake field.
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

    // Crisp aerated turquoise wake tint before Fresnel/specular glints.
    float aerationMask = smoothstep(0.08, 0.45, wakeSample.a);
    waterColor = mix(waterColor, uAerationColor, aerationMask * 0.34);

    // Subtle Schlick Fresnel rim toward sky/horizon aqua.
    float ndotv = clamp(dot(normal, viewDir), 0.0, 1.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 4.0);
    waterColor = mix(waterColor, uRimColor, fresnel * 0.30);

    // Gentle stylized sun specular glint.
    vec3 halfVec = normalize(lightDir + viewDir);
    float ndoth = max(dot(normal, halfVec), 0.0);
    float specular = pow(ndoth, 64.0) * 0.24 + smoothstep(0.970, 0.994, ndoth) * 0.14;
    waterColor += uSunColor * specular * (1.0 - clamp(wakeSample.b, 0.0, 1.0) * 0.35);

    // Sharpened stylized graphic hull collar & V-wake foam bands (crisp white, not muddy gray).
    float wakeBreakup = (patches - 0.5) * 0.18 + (detailA.r - 0.5) * 0.12;
    float wakeSignal = wakeSample.b + wakeBreakup * smoothstep(0.02, 0.25, wakeSample.b);
    float primaryWakeFoam = smoothstep(0.22, 0.29, wakeSignal);
    float outerLacePattern = smoothstep(0.36, 0.54, detailA.g * 0.58 + detailB.g * 0.42);
    float secondaryWakeFoam = smoothstep(0.10, 0.16, wakeSignal) * (1.0 - primaryWakeFoam) * outerLacePattern;
    float wakeFoam = clamp(primaryWakeFoam * 0.95 + secondaryWakeFoam * 0.78, 0.0, 1.0);

    // Soft white shoreline & submerged reef-crest foam rings (depth < ~1.35m and Starter Island shoal).
    float crestProximity = smoothstep(1.38, 1.12, verticalDepth);
    float ringDelta = (verticalDepth - 1.24) / 0.13;
    float crestEdgeRing = exp(-(ringDelta * ringDelta));
    float surfWave = smoothstep(0.35, 0.85, sin(verticalDepth * 16.0 - uTime * 1.45 + patches * 3.2) * 0.5 + 0.5);
    float reefBreakup = smoothstep(0.32, 0.64, patches * 0.52 + detailA.g * 0.30 + detailB.r * 0.18);
    float reefRingFoam = (crestEdgeRing * 0.85 + crestProximity * surfWave * 0.45) * reefBreakup;

    float dIsland = length(vWorldPos.xz - uIslandShore.xy);
    float shoreOffset = (patches - 0.5) * 0.34 + sin(uTime * 1.35 - dIsland * 2.6) * 0.12;
    float shoreDist = abs((dIsland + shoreOffset) - (uIslandShore.z + 0.32));
    float islandShoreRing = smoothstep(0.62, 0.12, shoreDist) * smoothstep(2.55, 2.95, dIsland);
    float outerShoreDist = abs((dIsland + shoreOffset * 0.8) - (uIslandShore.z + 1.05));
    float islandOuterRing = smoothstep(0.45, 0.10, outerShoreDist) * smoothstep(0.42, 0.72, detailA.g * 0.6 + patches * 0.4) * 0.65;
    float shoreFoam = clamp(max(reefRingFoam * 0.72, max(islandShoreRing * 0.82, islandOuterRing)), 0.0, 0.90);

    // Composite crisp graphic white foam with high opacity over translucent water.
    float totalFoam = clamp(max(wakeFoam, shoreFoam), 0.0, 1.0);
    vec3 litFoam = uFoamColor * mix(0.95, 1.04, diffuse);
    waterColor = mix(waterColor, litFoam, totalFoam);
    waterAlpha = mix(waterAlpha, 0.96, totalFoam);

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
      uShallowCrestColor: { value: new THREE.Color('#9BE6DF') },
      uBaseColor: { value: new THREE.Color('#85CED1') },
      uMidColor: { value: new THREE.Color('#4AB4C4') },
      uDeepColor: { value: new THREE.Color('#1B6E8C') },
      uAbyssColor: { value: new THREE.Color('#13526E') },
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
