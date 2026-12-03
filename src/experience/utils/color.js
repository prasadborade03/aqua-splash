import * as THREE from 'three';

/**
 * Strips an optional alpha suffix from 8-digit (`#RRGGBBAA`) or 4-digit (`#RGBA`)
 * CSS/color-picker hex strings so Three.js `Color` parses them reliably instead
 * of falling back to white (`#FFFFFF`).
 *
 * @param {string | number | THREE.Color} value
 * @returns {string | number | THREE.Color}
 */
export function normalizeThreeColorInput(value) {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{8}$/.test(trimmed)) {
    return trimmed.slice(0, 7);
  }
  if (/^#[0-9a-fA-F]{4}$/.test(trimmed)) {
    return trimmed.slice(0, 4);
  }
  return trimmed;
}

/**
 * Creates a `THREE.Color` that safely accepts `#RRGGBBAA`, `#RGBA`, `#RRGGBB`,
 * `#RGB`, numeric hex (`0xffffff`), or another `THREE.Color`.
 *
 * @param {string | number | THREE.Color} value
 * @returns {THREE.Color}
 */
export function toThreeColor(value) {
  if (value instanceof THREE.Color) {
    return value.clone();
  }
  return new THREE.Color(normalizeThreeColorInput(value));
}
