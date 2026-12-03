import * as THREE from 'three';

const LETTER_HOVER_LIFT_HEIGHT = 0.34;
const LETTER_HOVER_SCALE = 1.09;
const LETTER_PROXIMITY_RADIUS_SQ = 4.0 * 4.0;
const MAX_DRIFT_SPEED = 28;
const MAX_SPIN_SPEED = 6.5;

/**
 * User-tunable 3D floating condensed bold letters for 'AQUA SPLASH'.
 * Matches the bold condensed grotesque look of 'Bison' / 'Barlow Condensed'
 * at 80% of the Controls Card height (1.66 * 0.80 = 1.328m).
 */
export const TITLE_LETTERS_CONFIG = {
  text: 'AQUA SPLASH',
  x: -6.4,                // Centered horizontally over dark-water trench above the boat
  z: -0.20,               // Clear of boat mast/sail below and Controls Card above
  yaw: 0,                 // Crisp horizontal line parallel to Controls Card
  heightRatio: 0.80,      // 80% of CONTROLS_CARD_CONFIG.height (1.66 * 0.80 = 1.328m)
  baseReferenceHeight: 1.66,
  widthRatio: 0.54,       // Bold condensed grotesque width (~0.54 * letterHeight)
  letterDepth: 0.11,      // Tunable 3D extrusion depth (meters)
  bevelThickness: 0.018,  // Crisp 3D top/bottom edge bevel
  bevelSize: 0.014,       // Clean silhouette bevel inset
  letterSpacing: 0.095,   // Gap between letters inside each word
  wordGap: 0.34,          // Gap between 'AQUA' and 'SPLASH'
  hoverLiftHeight: LETTER_HOVER_LIFT_HEIGHT,
  hoverScale: LETTER_HOVER_SCALE,
  invMass: 0.52,
  invInertia: 0.82,
  restitution: 1.08,
  separationShare: 0.62,
  staticPush: 0.22,
  linearWaterDrag: 3.1,
  angularWaterDrag: 3.8,
};

/**
 * Per-glyph width multipliers relative to `letterHeight` so condensed
 * letters share consistent stroke weight and balanced rhythm.
 */
const GLYPH_WIDTH_RATIOS = {
  A: 0.55,
  Q: 0.55,
  U: 0.54,
  S: 0.53,
  P: 0.52,
  L: 0.45,
  H: 0.54,
};

/**
 * Builds a centered rounded-rectangle THREE.Path for inner counter holes.
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 * @param {number} radius
 * @returns {THREE.Path}
 */
function createCounterRectHoleCW(x0, y0, x1, y1, radius) {
  const path = new THREE.Path();
  const r = Math.min(radius, (x1 - x0) * 0.48, (y1 - y0) * 0.48);

  // Clockwise winding for clean Three.js hole subtraction
  path.moveTo(x0 + r, y1);
  path.lineTo(x1 - r, y1);
  path.quadraticCurveTo(x1, y1, x1, y1 - r);
  path.lineTo(x1, y0 + r);
  path.quadraticCurveTo(x1, y0, x1 - r, y0);
  path.lineTo(x0 + r, y0);
  path.quadraticCurveTo(x0, y0, x0, y0 + r);
  path.lineTo(x0, y1 - r);
  path.quadraticCurveTo(x0, y1, x0 + r, y1);
  return path;
}

/**
 * Creates a bespoke bold condensed grotesque THREE.Shape for a glyph in `AQUA SPLASH`.
 * Coordinates are built pre-bevel so final beveled bounding box matches `(outerW, outerH)`.
 * @param {string} char
 * @param {number} outerW
 * @param {number} outerH
 * @param {number} bevelSize
 * @returns {THREE.Shape}
 */
function createCondensedLetterShape(char, outerW, outerH, bevelSize) {
  const hw = outerW * 0.5 - bevelSize;
  const hh = outerH * 0.5 - bevelSize;
  // Consistent pre-bevel stroke thicknesses (~0.18m vertical, ~0.164m horizontal after bevel)
  const sw = Math.min(0.152, hw * 0.46);
  const sh = Math.min(0.136, outerH * 0.11);

  const shape = new THREE.Shape();

  switch (char) {
    case 'A': {
      const apexHw = Math.min(0.135, hw * 0.40);
      const slope = (hw - apexHw) / (2 * hh);
      const legW = sw;
      const barBot = -0.25;
      const barTop = -0.11;
      const innerFootX = hw - legW;
      const notchX = apexHw + (hh - barBot) * slope - legW;

      shape.moveTo(-hw, -hh);
      shape.lineTo(-innerFootX, -hh);
      shape.lineTo(-notchX, barBot);
      shape.lineTo(notchX, barBot);
      shape.lineTo(innerFootX, -hh);
      shape.lineTo(hw, -hh);
      shape.lineTo(apexHw, hh);
      shape.lineTo(-apexHw, hh);
      shape.closePath();

      // Triangular counter hole (CW)
      const topHoleY = hh - (sh + 0.01);
      const holeTopX = Math.max(0.014, apexHw + (hh - topHoleY) * slope - legW);
      const holeBotX = apexHw + (hh - barTop) * slope - legW;
      const hole = new THREE.Path();
      hole.moveTo(-holeTopX, topHoleY);
      hole.lineTo(holeTopX, topHoleY);
      hole.lineTo(holeBotX, barTop);
      hole.lineTo(-holeBotX, barTop);
      hole.closePath();
      shape.holes.push(hole);
      break;
    }

    case 'Q': {
      const rOutY = Math.min(0.36, hh * 0.58);
      const hx0 = -hw + sw;
      const hx1 = hw - sw;
      const hy0 = -hh + sh;
      const hy1 = hh - sh;
      const rInY = Math.min(0.22, (hy1 - hy0) * 0.36);

      // Condensed rounded-stadium outer body with integrated bottom-right diagonal tail (CCW)
      shape.moveTo(hw, -hh + rOutY);
      shape.lineTo(hw, hh - rOutY);
      shape.bezierCurveTo(hw, hh - rOutY * 0.32, hw * 0.45, hh, 0, hh);
      shape.bezierCurveTo(-hw * 0.45, hh, -hw, hh - rOutY * 0.32, -hw, hh - rOutY);
      shape.lineTo(-hw, -hh + rOutY);
      shape.bezierCurveTo(-hw, -hh + rOutY * 0.32, -hw * 0.45, -hh, 0, -hh);
      shape.lineTo(0.08, -hh + 0.01);
      shape.lineTo(0.17, -hh + 0.04);
      // Crisp 45-degree tail spur extending down-right
      shape.lineTo(0.28, -hh - 0.045);
      shape.lineTo(0.38, -hh + 0.045);
      shape.lineTo(0.29, -hh + 0.16);
      shape.quadraticCurveTo(hw, -hh + rOutY * 0.55, hw, -hh + rOutY);
      shape.closePath();

      // Inner condensed stadium hole with matching upper-left tail notch (CW)
      const hole = new THREE.Path();
      hole.moveTo(0, hy1);
      hole.bezierCurveTo(hx1 * 0.55, hy1, hx1, hy1 - rInY * 0.32, hx1, hy1 - rInY);
      hole.lineTo(hx1, hy0 + rInY);
      hole.lineTo(0.16, -0.39);
      hole.lineTo(0.03, -0.27);
      hole.lineTo(-0.04, -0.34);
      hole.lineTo(0.09, -0.47);
      hole.quadraticCurveTo(0.05, hy0, 0, hy0);
      hole.bezierCurveTo(hx0 * 0.55, hy0, hx0, hy0 + rInY * 0.32, hx0, hy0 + rInY);
      hole.lineTo(hx0, hy1 - rInY);
      hole.bezierCurveTo(hx0, hy1 - rInY * 0.32, hx0 * 0.55, hy1, 0, hy1);
      shape.holes.push(hole);
      break;
    }

    case 'U': {
      const rOutY = Math.min(0.38, hh * 0.62);
      const hx0 = -hw + sw;
      const hx1 = hw - sw;
      const hy0 = -hh + sh;
      const rInY = Math.max(0.12, rOutY - sh);

      shape.moveTo(-hw, hh);
      shape.lineTo(-hw, -hh + rOutY);
      shape.bezierCurveTo(-hw, -hh + rOutY * 0.32, -hw * 0.45, -hh, 0, -hh);
      shape.bezierCurveTo(hw * 0.45, -hh, hw, -hh + rOutY * 0.32, hw, -hh + rOutY);
      shape.lineTo(hw, hh);
      shape.lineTo(hx1, hh);
      shape.lineTo(hx1, hy0 + rInY);
      shape.bezierCurveTo(hx1, hy0 + rInY * 0.32, hx1 * 0.55, hy0, 0, hy0);
      shape.bezierCurveTo(hx0 * 0.55, hy0, hx0, hy0 + rInY * 0.32, hx0, hy0 + rInY);
      shape.lineTo(hx0, hh);
      shape.closePath();
      break;
    }

    case 'S': {
      const hx0 = -hw + sw;
      const hx1 = hw - sw;
      const hy0 = -hh + sh;
      const hy1 = hh - sh;

      // Condensed grotesque S with horizontal terminals and balanced diagonal spine (CCW)
      shape.moveTo(hw, 0.27);
      shape.lineTo(hw, 0.43);
      shape.bezierCurveTo(hw, 0.58, hw * 0.66, hh, 0.08, hh);
      shape.lineTo(-0.08, hh);
      shape.bezierCurveTo(-hw * 0.66, hh, -hw, 0.58, -hw, 0.43);
      shape.lineTo(-hw, 0.06);
      shape.bezierCurveTo(-hw, -0.06, hx1, -0.07, hx1, -0.20);
      shape.lineTo(hx1, -0.40);
      shape.bezierCurveTo(hx1, -0.48, hx1 * 0.65, hy0, 0.05, hy0);
      shape.lineTo(-0.05, hy0);
      shape.bezierCurveTo(hx0 * 0.65, hy0, hx0, -0.48, hx0, -0.40);
      shape.lineTo(hx0, -0.27);
      shape.lineTo(-hw, -0.27);
      shape.lineTo(-hw, -0.43);
      shape.bezierCurveTo(-hw, -0.58, -hw * 0.66, -hh, -0.08, -hh);
      shape.lineTo(0.08, -hh);
      shape.bezierCurveTo(hw * 0.66, -hh, hw, -0.58, hw, -0.43);
      shape.lineTo(hw, -0.06);
      shape.bezierCurveTo(hw, 0.06, hx0, 0.07, hx0, 0.20);
      shape.lineTo(hx0, 0.40);
      shape.bezierCurveTo(hx0, 0.48, hx0 * 0.65, hy1, -0.05, hy1);
      shape.lineTo(0.05, hy1);
      shape.bezierCurveTo(hx1 * 0.65, hy1, hx1, 0.48, hx1, 0.40);
      shape.lineTo(hx1, 0.27);
      shape.closePath();
      break;
    }

    case 'P': {
      const bowlBot = -0.05;
      const rOut = 0.22;

      shape.moveTo(-hw, -hh);
      shape.lineTo(-hw + sw, -hh);
      shape.lineTo(-hw + sw, bowlBot);
      shape.lineTo(hw - rOut, bowlBot);
      shape.quadraticCurveTo(hw, bowlBot, hw, bowlBot + rOut);
      shape.lineTo(hw, hh - rOut);
      shape.quadraticCurveTo(hw, hh, hw - rOut, hh);
      shape.lineTo(-hw, hh);
      shape.closePath();

      const hole = createCounterRectHoleCW(
        -hw + sw,
        bowlBot + sh,
        hw - sw,
        hh - sh,
        Math.max(0.06, rOut - sw)
      );
      shape.holes.push(hole);
      break;
    }

    case 'L': {
      shape.moveTo(-hw, -hh);
      shape.lineTo(hw, -hh);
      shape.lineTo(hw, -hh + sh);
      shape.lineTo(-hw + sw, -hh + sh);
      shape.lineTo(-hw + sw, hh);
      shape.lineTo(-hw, hh);
      shape.closePath();
      break;
    }

    case 'H':
    default: {
      const barBot = -0.055;
      const barTop = 0.085;

      shape.moveTo(-hw, -hh);
      shape.lineTo(-hw + sw, -hh);
      shape.lineTo(-hw + sw, barBot);
      shape.lineTo(hw - sw, barBot);
      shape.lineTo(hw - sw, -hh);
      shape.lineTo(hw, -hh);
      shape.lineTo(hw, hh);
      shape.lineTo(hw - sw, hh);
      shape.lineTo(hw - sw, barTop);
      shape.lineTo(-hw + sw, barTop);
      shape.lineTo(-hw + sw, hh);
      shape.lineTo(-hw, hh);
      shape.closePath();
      break;
    }
  }

  return shape;
}

/**
 * Individual 3D extruded floating letter on the ocean surface.
 * Exposes the same transform, buoyancy, physics, and wake-particle interface as FloatingCard.
 */
class FloatingTitleLetter {
  /**
   * @param {object} options
   * @param {string} options.char
   * @param {number} options.index
   * @param {THREE.BufferGeometry} options.letterGeometry
   * @param {THREE.BufferGeometry} options.shadowGeometry
   * @param {THREE.Material} options.letterMaterial
   * @param {THREE.Material} options.shadowMaterial
   * @param {number} options.halfWidth
   * @param {number} options.halfDepth
   * @param {number} options.boundingRadius
   */
  constructor({
    char,
    index,
    letterGeometry,
    shadowGeometry,
    letterMaterial,
    shadowMaterial,
    halfWidth,
    halfDepth,
    boundingRadius,
  }) {
    this.char = char;
    this.index = index;
    this._phaseOffset = index * 0.58;

    this.group = new THREE.Group();
    this.group.name = `TitleLetter_${char}_${index}`;

    this.letterBody = new THREE.Group();
    this.group.add(this.letterBody);

    // Expose as `frameMesh` so FloatingCards raycasting & visible-mesh lists handle letters uniformly.
    this.frameMesh = new THREE.Mesh(letterGeometry, letterMaterial);
    this.frameMesh.castShadow = true;
    this.frameMesh.receiveShadow = true;
    this.frameMesh.userData.card = this;
    this.frameMesh.userData.letter = this;
    this.letterBody.add(this.frameMesh);

    this.shadowMesh = new THREE.Mesh(shadowGeometry, shadowMaterial);
    this.shadowMesh.position.set(-0.07, 0.012, -0.06);
    this.shadowMesh.renderOrder = 2;
    this.group.add(this.shadowMesh);

    // Spatial & physics state compatible with FloatingCards + CardWakeParticles
    this.isTitleLetter = true;
    this.isControlsCard = false;
    this.active = true;
    this.retiring = false;
    this.inspectionHidden = false;
    this.sectorKey = null;
    this.catalogEntry = null;
    this.hovered = false;
    this.proximate = false;

    this.halfWidth = halfWidth;
    this.halfDepth = halfDepth;
    this.boundingRadius = boundingRadius;
    this.boundingSphere = new THREE.Sphere(new THREE.Vector3(), boundingRadius);

    this.scale = 1.0;
    this.hoverLiftHeight = TITLE_LETTERS_CONFIG.hoverLiftHeight;
    this.hoverScale = TITLE_LETTERS_CONFIG.hoverScale;
    this.linearDrag = TITLE_LETTERS_CONFIG.linearWaterDrag;
    this.angularDrag = TITLE_LETTERS_CONFIG.angularWaterDrag;
    this.invMass = TITLE_LETTERS_CONFIG.invMass;
    this.invInertia = TITLE_LETTERS_CONFIG.invInertia;
    this.restitution = TITLE_LETTERS_CONFIG.restitution;
    this.separationShare = TITLE_LETTERS_CONFIG.separationShare;
    this.staticPush = TITLE_LETTERS_CONFIG.staticPush;

    this.worldX = 0;
    this.worldZ = 0;
    this.vx = 0;
    this.vz = 0;
    this.angularVelocity = 0;

    this._baseYaw = 0;
    this._cosYaw = 1;
    this._sinYaw = 0;
    this._lift = 0;
    this._heaveY = 0;
    this._heaveInitialized = false;
    this._heaveSpeed = 0;
    this._bobY = 0;
    this._bobVel = 0;
    this._tiltX = 0;
    this._tiltZ = 0;
    this._impactPitch = 0;
    this._impactRoll = 0;
    this._wakeAccum = (index * 0.29) % 1;
    this._bumpBurstCooldown = 0;
  }

  /**
   * Places the letter at its initial world XZ pose.
   * @param {number} x
   * @param {number} z
   * @param {number} yaw
   */
  setInitialPose(x, z, yaw) {
    this.worldX = x;
    this.worldZ = z;
    this._baseYaw = yaw;
    this.syncTransformCache();
    this.group.position.set(x, 0.015, z);
    this.group.rotation.y = yaw;
    this.group.scale.setScalar(this.scale);
    this.boundingSphere.center.set(x, 0.1, z);
    this.boundingSphere.radius = this.boundingRadius;
  }

  /**
   * Synchronizes cached cos/sin yaw values after collision or spin updates.
   */
  syncTransformCache() {
    this._cosYaw = Math.cos(this._baseYaw);
    this._sinYaw = Math.sin(this._baseYaw);
  }

  /**
   * Integrates water drift, yaw spin, impact rocking decay, and water drag.
   * @param {number} delta
   */
  integratePhysics(delta) {
    if (!this.active || this.retiring || this.inspectionHidden) {
      return;
    }

    if (this._bumpBurstCooldown > 0) {
      this._bumpBurstCooldown = Math.max(0, this._bumpBurstCooldown - delta);
    }

    if (this.vx !== 0 || this.vz !== 0) {
      this.worldX += this.vx * delta;
      this.worldZ += this.vz * delta;

      const linearDrag = Math.exp(-this.linearDrag * delta);
      this.vx *= linearDrag;
      this.vz *= linearDrag;

      if (this.vx * this.vx + this.vz * this.vz < 1e-6) {
        this.vx = 0;
        this.vz = 0;
      }
    }

    if (this.angularVelocity !== 0) {
      this._baseYaw += this.angularVelocity * delta;
      this.syncTransformCache();

      const angularDrag = Math.exp(-this.angularDrag * delta);
      this.angularVelocity *= angularDrag;
      if (Math.abs(this.angularVelocity) < 1e-4) {
        this.angularVelocity = 0;
      }
    }

    const tiltDecay = Math.exp(-6.5 * delta);
    this._impactPitch *= tiltDecay;
    this._impactRoll *= tiltDecay;
  }

  /**
   * Applies a physical water-surface impulse and off-center torque at a world contact point.
   * @param {number} jx
   * @param {number} jz
   * @param {number} contactX
   * @param {number} contactZ
   */
  applyImpulse(jx, jz, contactX, contactZ) {
    this.vx = THREE.MathUtils.clamp(this.vx + jx, -MAX_DRIFT_SPEED, MAX_DRIFT_SPEED);
    this.vz = THREE.MathUtils.clamp(this.vz + jz, -MAX_DRIFT_SPEED, MAX_DRIFT_SPEED);

    const rx = contactX - this.worldX;
    const rz = contactZ - this.worldZ;
    const torqueY = rz * jx - rx * jz;
    this.angularVelocity = THREE.MathUtils.clamp(
      this.angularVelocity + torqueY * 1.85,
      -MAX_SPIN_SPEED,
      MAX_SPIN_SPEED
    );

    const localJx = jx * this._cosYaw - jz * this._sinYaw;
    const localJz = jx * this._sinYaw + jz * this._cosYaw;
    this._impactPitch = THREE.MathUtils.clamp(
      this._impactPitch + localJz * 0.055,
      -0.32,
      0.32
    );
    this._impactRoll = THREE.MathUtils.clamp(
      this._impactRoll - localJx * 0.055,
      -0.32,
      0.32
    );

    const impMag = Math.hypot(jx, jz);
    if (impMag > 0.12) {
      this._bobVel = THREE.MathUtils.clamp(
        this._bobVel - Math.min(impMag * 0.16, 0.85),
        -1.15,
        1.15
      );
    }
  }

  /**
   * Triggers a playful water-bounce, rock, and gentle spin when clicked.
   */
  triggerClickPulse() {
    this._bobVel = -0.95;
    this._impactPitch = THREE.MathUtils.clamp(this._impactPitch + 0.16, -0.32, 0.32);
    this._impactRoll = THREE.MathUtils.clamp(this._impactRoll - 0.12, -0.32, 0.32);
    const spinSign = this.index % 2 === 0 ? 1 : -1;
    this.angularVelocity = THREE.MathUtils.clamp(
      this.angularVelocity + spinSign * 0.65,
      -MAX_SPIN_SPEED,
      MAX_SPIN_SPEED
    );
  }

  /**
   * Samples 4-point ocean wave buoyancy, advances spring bobbing and hover lift,
   * and culls against camera frustum with zero allocations.
   * @param {number} delta
   * @param {number} elapsed
   * @param {import('./Ocean.js').default | null | undefined} ocean
   * @param {THREE.Frustum | null} frustum
   * @param {number} boatX
   * @param {number} boatZ
   * @returns {boolean}
   */
  update(delta, elapsed, ocean, frustum, boatX, boatZ) {
    if (!this.active) {
      return false;
    }

    const dt = Math.min(Math.max(delta, 0), 0.05);
    const scaleLerp = 1 - Math.exp(-9.0 * dt);

    const dx = this.worldX - boatX;
    const dz = this.worldZ - boatZ;
    this.proximate = dx * dx + dz * dz <= LETTER_PROXIMITY_RADIUS_SQ;

    const targetScale = this.hovered ? this.hoverScale : 1.0;
    this.scale += (targetScale - this.scale) * scaleLerp;

    const targetLift = this.hovered ? this.hoverLiftHeight : 0;
    this._lift += (targetLift - this._lift) * (1 - Math.exp(-10 * dt));

    this.boundingSphere.center.set(
      this.worldX,
      0.1 + this._lift + this._bobY,
      this.worldZ
    );
    this.boundingSphere.radius = this.boundingRadius * Math.max(this.scale, 0.5);

    const visible = frustum ? frustum.intersectsSphere(this.boundingSphere) : true;
    this.group.visible = visible;
    if (!visible) {
      this._heaveInitialized = false;
      return false;
    }

    // 4-point wave surface sampling in world XZ
    let targetHeave = 0;
    let wavePitch = 0;
    let waveRoll = 0;

    if (ocean) {
      const s = Math.max(this.scale, 0.5);
      const sampleW = this.halfWidth * 0.88 * s;
      const sampleD = this.halfDepth * 0.88 * s;

      const bowH = ocean.sampleHeight(
        this.worldX - sampleD * this._sinYaw,
        this.worldZ - sampleD * this._cosYaw,
        elapsed
      );
      const sternH = ocean.sampleHeight(
        this.worldX + sampleD * this._sinYaw,
        this.worldZ + sampleD * this._cosYaw,
        elapsed
      );
      const portH = ocean.sampleHeight(
        this.worldX - sampleW * this._cosYaw,
        this.worldZ + sampleW * this._sinYaw,
        elapsed
      );
      const starboardH = ocean.sampleHeight(
        this.worldX + sampleW * this._cosYaw,
        this.worldZ - sampleW * this._sinYaw,
        elapsed
      );

      targetHeave = (bowH + sternH + portH + starboardH) * 0.25;
      wavePitch = Math.atan2(bowH - sternH, sampleD * 2) * 1.15;
      waveRoll = -Math.atan2(portH - starboardH, sampleW * 2) * 1.15;
    } else {
      targetHeave = Math.sin(elapsed * 2.0 + this._phaseOffset) * 0.05;
    }

    const prevHeave = this._heaveY;
    if (!this._heaveInitialized) {
      this._heaveY = targetHeave;
      this._heaveInitialized = true;
      this._heaveSpeed = 0;
    } else {
      const heaveLerp = 1 - Math.exp(-9.5 * dt);
      this._heaveY += (targetHeave - this._heaveY) * heaveLerp;
      this._heaveSpeed = dt > 1e-4 ? Math.abs(this._heaveY - prevHeave) / dt : 0;
    }

    // Damped buoyant spring for bump/click vertical bounce response
    if (this._bobY !== 0 || this._bobVel !== 0) {
      const bobAccel = -44.0 * this._bobY - 5.6 * this._bobVel;
      this._bobVel += bobAccel * dt;
      this._bobY = THREE.MathUtils.clamp(this._bobY + this._bobVel * dt, -0.15, 0.26);
      if (Math.abs(this._bobY) < 1e-4 && Math.abs(this._bobVel) < 1e-4) {
        this._bobY = 0;
        this._bobVel = 0;
      }
    }

    const localVx = this.vx * this._cosYaw - this.vz * this._sinYaw;
    const localVz = this.vx * this._sinYaw + this.vz * this._cosYaw;
    const driftPitch = THREE.MathUtils.clamp(-localVz * 0.014, -0.10, 0.10);
    const driftRoll = THREE.MathUtils.clamp(localVx * 0.014, -0.10, 0.10);

    const sway = Math.sin(elapsed * 1.45 + this._phaseOffset) * 0.025;
    const tiltLerp = 1 - Math.exp(-9.5 * dt);
    const targetPitch = wavePitch + sway + this._impactPitch + driftPitch;
    const targetRoll = waveRoll - sway * 0.7 + this._impactRoll + driftRoll;

    this._tiltX += (targetPitch - this._tiltX) * tiltLerp;
    this._tiltZ += (targetRoll - this._tiltZ) * tiltLerp;

    this.group.position.set(this.worldX, this._heaveY + 0.015, this.worldZ);
    this.group.rotation.y = this._baseYaw;
    this.group.scale.setScalar(this.scale);

    this.letterBody.position.y = this._lift + this._bobY;
    this.letterBody.rotation.set(this._tiltX, 0, this._tiltZ);

    this.shadowMesh.scale.setScalar(
      THREE.MathUtils.clamp(1 - (this._lift + Math.max(0, this._bobY)) * 0.28, 0.72, 1.12)
    );
    return true;
  }

  /**
   * Cleans up references held by this letter object.
   */
  deactivate() {
    this.active = false;
    this.hovered = false;
    this.group.visible = false;
  }
}

/**
 * Builds and manages the 10 individual 3D extruded floating letters for `AQUA SPLASH`
 * with shared per-glyph geometries, white MeshStandardMaterial, soft water shadows,
 * wave buoyancy, boat/card collisions, and wake sparkles.
 */
export default class FloatingTitleLetters {
  /**
   * @param {import('../Experience.js').default} experience
   * @param {{ shadowMaterial?: THREE.Material, controlsHeight?: number }} [options]
   */
  constructor(experience, options = {}) {
    this.experience = experience;
    this.group = new THREE.Group();
    this.group.name = 'FloatingTitleLetters';

    const refHeight =
      options.controlsHeight ?? TITLE_LETTERS_CONFIG.baseReferenceHeight;
    this.letterHeight = refHeight * TITLE_LETTERS_CONFIG.heightRatio;
    this.letterDepth = TITLE_LETTERS_CONFIG.letterDepth;

    this._letterMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.46,
      metalness: 0.02,
    });

    this._ownsShadowMaterial = !options.shadowMaterial;
    this._shadowMaterial =
      options.shadowMaterial ??
      new THREE.MeshBasicMaterial({
        color: 0x184852,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      });

    /** @type {Map<string, { letterGeometry: THREE.BufferGeometry, shadowGeometry: THREE.BufferGeometry, outerWidth: number, halfWidth: number, halfDepth: number, boundingRadius: number }>} */
    this._glyphCache = new Map();

    /** @type {FloatingTitleLetter[]} */
    this._letters = [];

    this._buildLetters();
  }

  /**
   * Creates (or retrieves from cache) extruded 3D geometry & shadow plane for a glyph.
   * @param {string} char
   * @returns {{ letterGeometry: THREE.BufferGeometry, shadowGeometry: THREE.BufferGeometry, outerWidth: number, halfWidth: number, halfDepth: number, boundingRadius: number }}
   * @private
   */
  _getGlyphBundle(char) {
    const existing = this._glyphCache.get(char);
    if (existing) {
      return existing;
    }

    const widthRatio =
      GLYPH_WIDTH_RATIOS[char] ?? TITLE_LETTERS_CONFIG.widthRatio;
    const outerWidth = this.letterHeight * widthRatio;
    const outerHeight = this.letterHeight;
    const bevelT = TITLE_LETTERS_CONFIG.bevelThickness;
    const bevelS = TITLE_LETTERS_CONFIG.bevelSize;

    const shape = createCondensedLetterShape(
      char,
      outerWidth,
      outerHeight,
      bevelS
    );
    const letterGeometry = new THREE.ExtrudeGeometry(shape, {
      depth: this.letterDepth,
      bevelEnabled: true,
      bevelThickness: bevelT,
      bevelSize: bevelS,
      bevelSegments: 2,
      curveSegments: 10,
    });
    letterGeometry.rotateX(-Math.PI / 2);
    letterGeometry.translate(0, bevelT, 0);

    const shadowGeometry = new THREE.PlaneGeometry(
      outerWidth + 0.26,
      outerHeight + 0.26
    );
    shadowGeometry.rotateX(-Math.PI / 2);

    const halfWidth = outerWidth * 0.5;
    const halfDepth = outerHeight * 0.5;
    const boundingRadius = Math.hypot(halfWidth, halfDepth) + 0.08;

    const bundle = {
      letterGeometry,
      shadowGeometry,
      outerWidth,
      halfWidth,
      halfDepth,
      boundingRadius,
    };
    this._glyphCache.set(char, bundle);
    return bundle;
  }

  /**
   * Instantiates the 10 individual letter objects (`A Q U A` `S P L A S H`)
   * centered around `(TITLE_LETTERS_CONFIG.x, TITLE_LETTERS_CONFIG.z)`.
   * @private
   */
  _buildLetters() {
    const text = TITLE_LETTERS_CONFIG.text;
    const spacing = TITLE_LETTERS_CONFIG.letterSpacing;
    const wordGap = TITLE_LETTERS_CONFIG.wordGap;

    const tokens = [];
    let totalSpan = 0;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === ' ') {
        if (tokens.length > 0) {
          totalSpan += wordGap;
        }
        tokens.push({ isSpace: true });
        continue;
      }

      const bundle = this._getGlyphBundle(ch);
      if (tokens.length > 0 && !tokens[tokens.length - 1].isSpace) {
        totalSpan += spacing;
      }
      totalSpan += bundle.outerWidth;
      tokens.push({ isSpace: false, char: ch, bundle });
    }

    const yaw = TITLE_LETTERS_CONFIG.yaw;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const centerX = TITLE_LETTERS_CONFIG.x;
    const centerZ = TITLE_LETTERS_CONFIG.z;

    let cursorX = -totalSpan * 0.5;
    let letterIdx = 0;

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.isSpace) {
        cursorX += wordGap;
        continue;
      }

      const { char, bundle } = token;
      const localX = cursorX + bundle.halfWidth;
      const worldX = centerX + localX * cosY;
      const worldZ = centerZ - localX * sinY;

      const letter = new FloatingTitleLetter({
        char,
        index: letterIdx,
        letterGeometry: bundle.letterGeometry,
        shadowGeometry: bundle.shadowGeometry,
        letterMaterial: this._letterMaterial,
        shadowMaterial: this._shadowMaterial,
        halfWidth: bundle.halfWidth,
        halfDepth: bundle.halfDepth,
        boundingRadius: bundle.boundingRadius,
      });
      letter.setInitialPose(worldX, worldZ, yaw);

      this._letters.push(letter);
      this.group.add(letter.group);

      cursorX += bundle.outerWidth;
      if (i + 1 < tokens.length && !tokens[i + 1].isSpace) {
        cursorX += spacing;
      }
      letterIdx++;
    }

    this.spanMinX = centerX - totalSpan * 0.5;
    this.spanMaxX = centerX + totalSpan * 0.5;
    this.spanMinZ = centerZ - this.letterHeight * 0.5;
    this.spanMaxZ = centerZ + this.letterHeight * 0.5;
  }

  /**
   * Returns the array of all 10 individual floating letter objects.
   * @returns {FloatingTitleLetter[]}
   */
  getLetters() {
    return this._letters;
  }

  /**
   * Disposes all shared glyph geometries, materials, and clears the group.
   */
  destroy() {
    for (let i = 0; i < this._letters.length; i++) {
      this._letters[i].deactivate();
    }
    this._letters.length = 0;

    for (const bundle of this._glyphCache.values()) {
      bundle.letterGeometry.dispose();
      bundle.shadowGeometry.dispose();
    }
    this._glyphCache.clear();

    this._letterMaterial.dispose();
    if (this._ownsShadowMaterial) {
      this._shadowMaterial.dispose();
    }

    this.group.clear();
  }
}
