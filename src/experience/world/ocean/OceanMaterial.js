import * as THREE from 'three';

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
  uniform vec3 uBaseColor;
  uniform vec3 uDeepColor;
  uniform vec3 uCrestColor;
  uniform vec3 uRimColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDirection;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vWaveHeight;
  varying float vViewDist;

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

    // Height-based Pantone 14-4812 Aqua Splash palette blend.
    float hNorm = clamp(vWaveHeight / max(uMaxAmplitude, 0.0001), -1.0, 1.0);
    float troughMix = smoothstep(0.0, 0.9, -hNorm);
    float crestMix = smoothstep(0.0, 0.9, hNorm);

    vec3 waterColor = mix(uBaseColor, uDeepColor, troughMix * 0.75);
    waterColor = mix(waterColor, uCrestColor, crestMix * 0.75);

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 lightDir = normalize(uSunDirection);

    // Soft wrap diffuse lighting to preserve calm miniature-world luminosity.
    float ndotl = dot(normal, lightDir);
    float diffuse = smoothstep(-0.35, 1.0, ndotl);
    waterColor *= mix(0.88, 1.07, diffuse);

    // Subtle Schlick Fresnel rim toward sky/horizon aqua.
    float ndotv = clamp(dot(normal, viewDir), 0.0, 1.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 4.0);
    waterColor = mix(waterColor, uRimColor, fresnel * 0.32);

    // Gentle stylized sun specular glint.
    vec3 halfVec = normalize(lightDir + viewDir);
    float ndoth = max(dot(normal, halfVec), 0.0);
    float specular = pow(ndoth, 64.0) * 0.26 + smoothstep(0.968, 0.993, ndoth) * 0.14;
    waterColor += uSunColor * specular;

    // Seamless horizon fog blend matching Experience scene fog.
    float fogFactor = smoothstep(uFogNear, uFogFar, vViewDist);
    vec3 finalColor = mix(waterColor, uFogColor, fogFactor);

    gl_FragColor = vec4(finalColor, 1.0);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Creates a lightweight stylized WebGL ocean ShaderMaterial synchronized
 * with the CPU WaveModel and scene sun/fog lighting.
 *
 * @param {object} options
 * @param {import('./WaveModel.js').default} options.waveModel
 * @param {THREE.Vector3} [options.sunDirection]
 * @param {THREE.Color | string | number} [options.fogColor]
 * @param {number} [options.fogNear]
 * @param {number} [options.fogFar]
 * @returns {THREE.ShaderMaterial}
 */
export function createOceanMaterial({
  waveModel,
  sunDirection = new THREE.Vector3(14, 24, 12).normalize(),
  fogColor = '#85CED1',
  fogNear = 35,
  fogFar = 110,
}) {
  const { dirs, params } = waveModel.getUniformArrays();

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWaveDirs: { value: dirs },
      uWaveParams: { value: params },
      uMaxAmplitude: { value: waveModel.maxAmplitude },
      uBaseColor: { value: new THREE.Color('#85CED1') },
      uDeepColor: { value: new THREE.Color('#4D9BA5') },
      uCrestColor: { value: new THREE.Color('#9EE0E2') },
      uRimColor: { value: new THREE.Color('#D4F3F5') },
      uSunColor: { value: new THREE.Color('#FFF6E8') },
      uSunDirection: { value: sunDirection.clone().normalize() },
      uFogColor: { value: new THREE.Color(fogColor) },
      uFogNear: { value: fogNear },
      uFogFar: { value: fogFar },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
  });
}
