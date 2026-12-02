import * as THREE from 'three';

const SHARED_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BLUR_MASK_GLSL = /* glsl */ `
  float computeTiltShiftMask(float uvY, float focusY, float focusBand, float falloff) {
    float distFromFocus = abs(uvY - focusY);
    float normalized = smoothstep(focusBand, focusBand + max(falloff, 0.001), distFromFocus);
    return pow(normalized, 1.65);
  }
`;

/**
 * Horizontal separable tilt-shift bokeh pass.
 * Preserves a crisp horizontal focal band around `uFocusY` and softens
 * out-of-focus highlights into creamy diorama bokeh.
 */
export const TiltShiftHorizontalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uFocusY: { value: 0.5 },
    uFocusBand: { value: 0.165 },
    uBlurFalloff: { value: 0.38 },
    uMaxBlur: { value: 11.0 },
    uHalfTaps: { value: 5 },
    uBokehHighlight: { value: 0.55 },
  },
  vertexShader: SHARED_VERTEX_SHADER,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uFocusY;
    uniform float uFocusBand;
    uniform float uBlurFalloff;
    uniform float uMaxBlur;
    uniform int uHalfTaps;
    uniform float uBokehHighlight;

    varying vec2 vUv;

    ${BLUR_MASK_GLSL}

    void main() {
      float blurMask = computeTiltShiftMask(vUv.y, uFocusY, uFocusBand, uBlurFalloff);
      if (blurMask <= 0.0005) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      float halfTapsF = max(float(uHalfTaps), 1.0);
      float stepX = (blurMask * uMaxBlur) / (max(uResolution.x, 1.0) * halfTapsF);

      vec3 accumColor = vec3(0.0);
      float accumWeight = 0.0;
      float alpha = 1.0;

      for (int i = -5; i <= 5; i++) {
        if (i < -uHalfTaps || i > uHalfTaps) {
          continue;
        }

        float fi = float(i);
        float normOffset = abs(fi) / halfTapsF;
        // Creamy disc-weighted kernel (flatter plateau than Gaussian for bokeh)
        float kernelWeight = 1.0 - 0.35 * normOffset * normOffset;

        vec2 sampleUv = clamp(vUv + vec2(fi * stepX, 0.0), vec2(0.0005), vec2(0.9995));
        vec4 texel = texture2D(tDiffuse, sampleUv);
        if (i == 0) {
          alpha = texel.a;
        }

        float luma = dot(texel.rgb, vec3(0.2126, 0.7152, 0.0722));
        float highlightBoost = 1.0 + uBokehHighlight * smoothstep(0.65, 1.45, luma) * blurMask;
        float weight = kernelWeight * highlightBoost;

        accumColor += texel.rgb * weight;
        accumWeight += weight;
      }

      gl_FragColor = vec4(accumColor / max(accumWeight, 0.0001), alpha);
    }
  `,
};

/**
 * Vertical separable tilt-shift bokeh pass with Aqua Splash color grading,
 * gentle vignette, and optional light painterly grain.
 */
export const TiltShiftVerticalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uFocusY: { value: 0.5 },
    uFocusBand: { value: 0.165 },
    uBlurFalloff: { value: 0.38 },
    uMaxBlur: { value: 11.0 },
    uHalfTaps: { value: 5 },
    uBokehHighlight: { value: 0.55 },
    uGrainAmount: { value: 0.018 },
    uVignetteAmount: { value: 0.14 },
    uTime: { value: 0.0 },
  },
  vertexShader: SHARED_VERTEX_SHADER,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uFocusY;
    uniform float uFocusBand;
    uniform float uBlurFalloff;
    uniform float uMaxBlur;
    uniform int uHalfTaps;
    uniform float uBokehHighlight;
    uniform float uGrainAmount;
    uniform float uVignetteAmount;
    uniform float uTime;

    varying vec2 vUv;

    ${BLUR_MASK_GLSL}

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    vec3 applyAquaGrading(vec3 color) {
      // Subtle Aqua Splash (#85CED1) shadow/midtone harmony & crisp miniature contrast
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      vec3 aquaTint = vec3(0.522, 0.808, 0.820);
      float shadowMask = 1.0 - smoothstep(0.05, 0.65, luma);
      vec3 harmonized = mix(color, color * mix(vec3(1.0), aquaTint * 1.18, 0.22), shadowMask);
      return mix(vec3(luma), harmonized, 1.06);
    }

    void main() {
      float blurMask = computeTiltShiftMask(vUv.y, uFocusY, uFocusBand, uBlurFalloff);
      vec3 color;
      float alpha = 1.0;

      if (blurMask <= 0.0005) {
        vec4 centerTexel = texture2D(tDiffuse, vUv);
        color = centerTexel.rgb;
        alpha = centerTexel.a;
      } else {
        float halfTapsF = max(float(uHalfTaps), 1.0);
        float stepY = (blurMask * uMaxBlur) / (max(uResolution.y, 1.0) * halfTapsF);

        vec3 accumColor = vec3(0.0);
        float accumWeight = 0.0;

        for (int i = -5; i <= 5; i++) {
          if (i < -uHalfTaps || i > uHalfTaps) {
            continue;
          }

          float fi = float(i);
          float normOffset = abs(fi) / halfTapsF;
          float kernelWeight = 1.0 - 0.35 * normOffset * normOffset;

          vec2 sampleUv = clamp(vUv + vec2(0.0, fi * stepY), vec2(0.0005), vec2(0.9995));
          vec4 texel = texture2D(tDiffuse, sampleUv);
          if (i == 0) {
            alpha = texel.a;
          }

          float luma = dot(texel.rgb, vec3(0.2126, 0.7152, 0.0722));
          float highlightBoost = 1.0 + uBokehHighlight * smoothstep(0.65, 1.45, luma) * blurMask;
          float weight = kernelWeight * highlightBoost;

          accumColor += texel.rgb * weight;
          accumWeight += weight;
        }

        color = accumColor / max(accumWeight, 0.0001);
      }

      color = applyAquaGrading(color);

      // Gentle edge vignette
      vec2 centered = (vUv - 0.5) * vec2(1.12, 1.0);
      float vignette = smoothstep(0.38, 0.92, dot(centered, centered) * 2.1);
      color *= 1.0 - vignette * uVignetteAmount;

      // Optional subtle painterly film grain
      if (uGrainAmount > 0.0001) {
        float noise = hash12(vUv * uResolution + fract(uTime * 19.37) * 256.0) - 0.5;
        color += noise * uGrainAmount;
      }

      gl_FragColor = vec4(max(color, 0.0), alpha);
    }
  `,
};

/**
 * Single-pass lightweight 9-tap vertical + diagonal tilt-shift & Aqua Splash grading
 * for the low-quality preset (no bloom, no grain).
 */
export const TiltShiftFastShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uFocusY: { value: 0.5 },
    uFocusBand: { value: 0.165 },
    uBlurFalloff: { value: 0.38 },
    uMaxBlur: { value: 7.5 },
    uVignetteAmount: { value: 0.12 },
  },
  vertexShader: SHARED_VERTEX_SHADER,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uFocusY;
    uniform float uFocusBand;
    uniform float uBlurFalloff;
    uniform float uMaxBlur;
    uniform float uVignetteAmount;

    varying vec2 vUv;

    ${BLUR_MASK_GLSL}

    void main() {
      float blurMask = computeTiltShiftMask(vUv.y, uFocusY, uFocusBand, uBlurFalloff);
      vec4 centerTexel = texture2D(tDiffuse, vUv);
      vec3 color = centerTexel.rgb;

      if (blurMask > 0.0005) {
        vec2 texelStep = (blurMask * uMaxBlur) / max(uResolution, vec2(1.0));
        vec3 sum = centerTexel.rgb * 1.25;
        float totalWeight = 1.25;

        // 8 vertical + diagonal taps (9 taps total including center)
        vec2 offsets[8];
        offsets[0] = vec2(0.0, 0.5);
        offsets[1] = vec2(0.0, -0.5);
        offsets[2] = vec2(0.0, 1.0);
        offsets[3] = vec2(0.0, -1.0);
        offsets[4] = vec2(0.65, 0.65);
        offsets[5] = vec2(-0.65, 0.65);
        offsets[6] = vec2(0.65, -0.65);
        offsets[7] = vec2(-0.65, -0.65);

        for (int i = 0; i < 8; i++) {
          vec2 sampleUv = clamp(vUv + offsets[i] * texelStep, vec2(0.0005), vec2(0.9995));
          vec3 sampleCol = texture2D(tDiffuse, sampleUv).rgb;
          float w = i < 2 ? 1.0 : 0.82;
          sum += sampleCol * w;
          totalWeight += w;
        }

        color = sum / totalWeight;
      }

      // Subtle Aqua Splash harmony & vignette
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      vec3 aquaTint = vec3(0.522, 0.808, 0.820);
      float shadowMask = 1.0 - smoothstep(0.05, 0.65, luma);
      color = mix(color, color * mix(vec3(1.0), aquaTint * 1.15, 0.18), shadowMask);

      vec2 centered = (vUv - 0.5) * vec2(1.12, 1.0);
      float vignette = smoothstep(0.38, 0.92, dot(centered, centered) * 2.1);
      color *= 1.0 - vignette * uVignetteAmount;

      gl_FragColor = vec4(max(color, 0.0), centerTexel.a);
    }
  `,
};
