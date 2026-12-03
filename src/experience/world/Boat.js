import * as THREE from 'three';
import { toThreeColor } from '../utils/color.js';

/**
 * User-tunable boat colors (hex strings like '#FDFAF3' or hex numbers like 0xfdfaf3).
 */
export const BOAT_COLORS = {
  hull: '#FDFAF3',          // Main cream hull & cabin walls
  coralTrim: '#5a3468ff',     // Waterline band, cabin roof & mast flag
  woodDeck: '#D9B38C',      // Deck planking, mast & boom
  sail: '#FFFDF8',          // Main sail & front jib
  tealAccent: '#3B7A82',    // Cabin porthole trim
};

/**
 * User-tunable boat handling and wave-tilt response parameters.
 */
export const BOAT_TUNING = {
  initialX: -6.4,          // Spawn X inside the lower-left dark-water trench
  initialZ: 4.0,           // Spawn Z directly below AQUA SPLASH letters
  initialYawDeg: -45,      // Default heading: 45 deg clockwise toward +X / -Z
  maxForwardSpeed: 25,
  maxReverseSpeed: 12,
  heaveResponsiveness: 9.0,
  tiltResponsiveness: 15,
  wavePitchGain: 2,
  waveRollGain: 1,
  steadySpeedPitch: 0.30,  // Gentle bow lift at cruising speed
  accelSquatGain: 0.20,    // Subtle bow lift on throttle / bow dip on brake
  turnHeelBase: 0.04,       // Minimal turn bank at low speed
  turnHeelSpeedGain: 0.065, // Extra natural heel while carving at speed
  chopBounceGain: 0.1,    // Tiny lively wave-chop sway when driving fast
};

/**
 * Low-poly stylized sailboat controlled via WASD / Arrow keys.
 *
 * Exposes `this.group` (bow facing local -Z) for Camera tracking,
 * 4-point wave buoyancy against Ocean, and soft radial shoreline pushback.
 */
export default class Boat {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.scene = experience.scene;

    this.group = new THREE.Group();
    this.group.name = 'PlayerBoat';

    // Child group handles gentle pitch, roll, and heave tilt without disturbing yaw.
    this.visualGroup = new THREE.Group();
    this.group.add(this.visualGroup);

    // Track disposable resources created during mesh construction.
    this._geometries = [];
    this._materials = [];

    // Collision & buoyancy state
    this.radius = 1.25;
    this._hullCircles = [
      { x: 0, z: 0, radius: 0.56, localZ: -0.82 },
      { x: 0, z: 0, radius: 0.7, localZ: 0.34 },
    ];
    this.yaw = THREE.MathUtils.degToRad(BOAT_TUNING.initialYawDeg);
    this.group.position.set(BOAT_TUNING.initialX, 0, BOAT_TUNING.initialZ);
    this.group.rotation.y = this.yaw;
    this.speed = 0;
    this.angularVelocity = 0;
    this._heaveY = 0;
    this._roll = 0;
    this._pitch = 0;
    this._prevSpeed = 0;
    this._smoothedAccel = 0;

    // Tuning constants
    this._maxForwardSpeed = BOAT_TUNING.maxForwardSpeed;
    this._maxReverseSpeed = BOAT_TUNING.maxReverseSpeed;
    this._forwardAccel = 28;
    this._reverseAccel = 18;
    this._linearDrag = 2.6;
    this._maxTurnSpeed = 2.3;
    this._turnAccel = 9.5;
    this._turnDrag = 5.8;

    this._buildBoatMesh();
    this.scene.add(this.group);
  }

  /**
   * Registers a geometry for cleanup in destroy().
   * @template {THREE.BufferGeometry} T
   * @param {T} geometry
   * @returns {T}
   */
  _trackGeometry(geometry) {
    this._geometries.push(geometry);
    return geometry;
  }

  /**
   * Registers a material for cleanup in destroy().
   * @template {THREE.Material} T
   * @param {T} material
   * @returns {T}
   */
  _trackMaterial(material) {
    this._materials.push(material);
    return material;
  }

  /**
   * Builds a charming low-poly sailboat aligned with local -Z as the bow.
   */
  _buildBoatMesh() {
    const hullMaterial = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(BOAT_COLORS.hull),
        roughness: 0.45,
        metalness: 0.05,
      })
    );
    const coralMaterial = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(BOAT_COLORS.coralTrim),
        roughness: 0.5,
        metalness: 0.04,
      })
    );
    const woodMaterial = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(BOAT_COLORS.woodDeck),
        roughness: 0.7,
        metalness: 0.02,
      })
    );
    const sailMaterial = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(BOAT_COLORS.sail),
        roughness: 0.6,
        metalness: 0.0,
        side: THREE.DoubleSide,
      })
    );
    const tealAccentMaterial = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(BOAT_COLORS.tealAccent),
        roughness: 0.4,
        metalness: 0.1,
      })
    );

    // Symmetric tapered hull silhouette in 2D (shape +Y maps to local -Z bow after -90deg X rotation).
    const hullShape = new THREE.Shape();
    hullShape.moveTo(0, 1.55);
    hullShape.quadraticCurveTo(0.68, 0.95, 0.72, 0.05);
    hullShape.quadraticCurveTo(0.7, -0.75, 0.48, -1.18);
    hullShape.lineTo(-0.48, -1.18);
    hullShape.quadraticCurveTo(-0.7, -0.75, -0.72, 0.05);
    hullShape.quadraticCurveTo(-0.68, 0.95, 0, 1.55);

    const hullGeo = this._trackGeometry(
      new THREE.ExtrudeGeometry(hullShape, {
        depth: 0.48,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.06,
        bevelSegments: 2,
      })
    );
    const hull = new THREE.Mesh(hullGeo, hullMaterial);
    hull.rotation.x = -Math.PI / 2;
    hull.position.y = -0.14;
    this._enableShadows(hull);
    this.visualGroup.add(hull);

    // Coral waterline accent band slightly inset around the lower hull.
    const trimShape = new THREE.Shape();
    trimShape.moveTo(0, 1.58);
    trimShape.quadraticCurveTo(0.7, 0.96, 0.74, 0.05);
    trimShape.quadraticCurveTo(0.72, -0.76, 0.5, -1.2);
    trimShape.lineTo(-0.5, -1.2);
    trimShape.quadraticCurveTo(-0.72, -0.76, -0.74, 0.05);
    trimShape.quadraticCurveTo(-0.7, 0.96, 0, 1.58);

    const trimGeo = this._trackGeometry(
      new THREE.ExtrudeGeometry(trimShape, {
        depth: 0.12,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.03,
        bevelSegments: 1,
      })
    );
    const trim = new THREE.Mesh(trimGeo, coralMaterial);
    trim.rotation.x = -Math.PI / 2;
    trim.position.y = 0.02;
    this._enableShadows(trim);
    this.visualGroup.add(trim);

    // Warm wood deck inset on top of the hull.
    const deckShape = new THREE.Shape();
    deckShape.moveTo(0, 1.32);
    deckShape.quadraticCurveTo(0.54, 0.8, 0.57, 0.05);
    deckShape.quadraticCurveTo(0.55, -0.64, 0.38, -1.0);
    deckShape.lineTo(-0.38, -1.0);
    deckShape.quadraticCurveTo(-0.55, -0.64, -0.57, 0.05);
    deckShape.quadraticCurveTo(-0.54, 0.8, 0, 1.32);

    const deckGeo = this._trackGeometry(
      new THREE.ExtrudeGeometry(deckShape, {
        depth: 0.06,
        bevelEnabled: false,
      })
    );
    const deck = new THREE.Mesh(deckGeo, woodMaterial);
    deck.rotation.x = -Math.PI / 2;
    deck.position.y = 0.38;
    this._enableShadows(deck);
    this.visualGroup.add(deck);

    // Small cozy aft cabin.
    const cabinGeo = this._trackGeometry(new THREE.BoxGeometry(0.68, 0.4, 0.62));
    const cabin = new THREE.Mesh(cabinGeo, hullMaterial);
    cabin.position.set(0, 0.62, 0.44);
    this._enableShadows(cabin);
    this.visualGroup.add(cabin);

    const roofGeo = this._trackGeometry(new THREE.BoxGeometry(0.76, 0.08, 0.7));
    const roof = new THREE.Mesh(roofGeo, coralMaterial);
    roof.position.set(0, 0.84, 0.44);
    this._enableShadows(roof);
    this.visualGroup.add(roof);

    // Tiny teal porthole accents on both sides of the cabin.
    const portholeGeo = this._trackGeometry(
      new THREE.CylinderGeometry(0.08, 0.08, 0.72, 12)
    );
    const porthole = new THREE.Mesh(portholeGeo, tealAccentMaterial);
    porthole.rotation.z = Math.PI / 2;
    porthole.position.set(0, 0.63, 0.44);
    this._enableShadows(porthole);
    this.visualGroup.add(porthole);

    // Wooden mast & boom.
    const mastGeo = this._trackGeometry(
      new THREE.CylinderGeometry(0.045, 0.06, 2.25, 10)
    );
    const mast = new THREE.Mesh(mastGeo, woodMaterial);
    mast.position.set(0, 1.52, -0.18);
    this._enableShadows(mast);
    this.visualGroup.add(mast);

    const boomGeo = this._trackGeometry(
      new THREE.CylinderGeometry(0.03, 0.035, 1.15, 8)
    );
    const boom = new THREE.Mesh(boomGeo, woodMaterial);
    boom.rotation.x = Math.PI / 2;
    boom.position.set(0, 1.0, 0.36);
    this._enableShadows(boom);
    this.visualGroup.add(boom);

    // Main triangular sail (in YZ plane, angled slightly for character).
    const mainSailShape = new THREE.Shape();
    mainSailShape.moveTo(0, 0);
    mainSailShape.lineTo(1.05, 0.08);
    mainSailShape.quadraticCurveTo(0.45, 0.95, 0, 1.55);
    mainSailShape.closePath();

    const mainSailGeo = this._trackGeometry(
      new THREE.ExtrudeGeometry(mainSailShape, {
        depth: 0.03,
        bevelEnabled: false,
      })
    );
    const mainSail = new THREE.Mesh(mainSailGeo, sailMaterial);
    mainSail.rotation.y = -Math.PI / 2;
    mainSail.position.set(0.015, 1.02, -0.15);
    this._enableShadows(mainSail);
    this.visualGroup.add(mainSail);

    // Smaller front jib sail toward the bow.
    const jibShape = new THREE.Shape();
    jibShape.moveTo(0, 0);
    jibShape.lineTo(-0.92, 0);
    jibShape.lineTo(0, 1.38);
    jibShape.closePath();

    const jibGeo = this._trackGeometry(
      new THREE.ExtrudeGeometry(jibShape, {
        depth: 0.025,
        bevelEnabled: false,
      })
    );
    const jib = new THREE.Mesh(jibGeo, sailMaterial);
    jib.rotation.y = -Math.PI / 2;
    jib.position.set(0.012, 0.92, -0.22);
    this._enableShadows(jib);
    this.visualGroup.add(jib);

    // Coral pennant flag at top of mast.
    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0);
    flagShape.lineTo(0.34, 0.08);
    flagShape.lineTo(0, 0.16);
    flagShape.closePath();

    const flagGeo = this._trackGeometry(new THREE.ShapeGeometry(flagShape));
    const flag = new THREE.Mesh(flagGeo, coralMaterial);
    flag.rotation.y = -Math.PI / 2;
    flag.position.set(0, 2.48, -0.16);
    this._enableShadows(flag);
    this.visualGroup.add(flag);
  }

  /**
   * Enables shadow casting and receiving on a mesh.
   * @param {THREE.Mesh} mesh
   */
  _enableShadows(mesh) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }

  /**
   * Returns pre-allocated world-space hull collision circles (bow & mid-stern)
   * matching the tapered boat mesh silhouette.
   * @returns {Array<{ x: number, z: number, radius: number, localZ: number }>}
   */
  getHullCircles() {
    const px = this.group.position.x;
    const pz = this.group.position.z;
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);

    for (let i = 0; i < this._hullCircles.length; i++) {
      const circle = this._hullCircles[i];
      circle.x = px + circle.localZ * sinYaw;
      circle.z = pz + circle.localZ * cosYaw;
    }

    return this._hullCircles;
  }

  /**
   * Applies position separation and momentum response when bumping a floating card.
   * @param {number} pushX
   * @param {number} pushZ
   * @param {number} impulseVx
   * @param {number} impulseVz
   * @param {number} [yawImpulse=0]
   */
  applyCardCollision(pushX, pushZ, impulseVx, impulseVz, yawImpulse = 0) {
    this.group.position.x += pushX;
    this.group.position.z += pushZ;

    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const speedDelta = impulseVx * forwardX + impulseVz * forwardZ;

    const boostMultiplier = this.experience.input?.boost ? 2 : 1;
    this.speed = THREE.MathUtils.clamp(
      this.speed + speedDelta,
      -this._maxReverseSpeed * boostMultiplier,
      this._maxForwardSpeed * boostMultiplier
    );
    this.angularVelocity = THREE.MathUtils.clamp(
      this.angularVelocity + yawImpulse,
      -this._maxTurnSpeed,
      this._maxTurnSpeed
    );
  }

  /**
   * Public wrapper to clamp boat position against island shoreline colliders.
   * @param {number} delta
   */
  resolveIslandCollisions(delta) {
    this._resolveIslandCollisions(
      delta,
      -Math.sin(this.yaw),
      -Math.cos(this.yaw)
    );
  }

  /**
   * Resolves shoreline collisions against island colliders with gentle
   * radial pushback and tangential sliding.
   * @param {number} delta
   * @param {number} forwardX
   * @param {number} forwardZ
   */
  _resolveIslandCollisions(delta, forwardX, forwardZ) {
    const colliders = this.experience.world?.island?.getColliders?.();
    if (!colliders || colliders.length === 0) {
      return;
    }

    const pushLerp = Math.max(1 - Math.exp(-16 * delta), 0.35);

    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      const dx = this.group.position.x - col.x;
      const dz = this.group.position.z - col.z;
      const minDist = this.radius + col.radius;
      const distSq = dx * dx + dz * dz;

      if (distSq >= minDist * minDist) {
        continue;
      }

      const dist = Math.sqrt(distSq);
      const nx = dist > 1e-5 ? dx / dist : 0;
      const nz = dist > 1e-5 ? dz / dist : 1;
      const overlap = minDist - dist;

      // Soft radial pushback out of the shallow shoreline.
      const correction = overlap * pushLerp;
      this.group.position.x += nx * correction;
      this.group.position.z += nz * correction;

      // Remove inward radial velocity so the boat glides smoothly around the island.
      const vx = forwardX * this.speed;
      const vz = forwardZ * this.speed;
      const radialSpeed = vx * nx + vz * nz;

      if (radialSpeed < 0) {
        const slideVx = vx - nx * radialSpeed;
        const slideVz = vz - nz * radialSpeed;
        const tangentForwardSpeed = slideVx * forwardX + slideVz * forwardZ;
        this.speed = tangentForwardSpeed * 0.92;

        // Apply residual lateral slide along the shoreline tangent.
        const lateralX = slideVx - forwardX * tangentForwardSpeed;
        const lateralZ = slideVz - forwardZ * tangentForwardSpeed;
        this.group.position.x += lateralX * delta * 0.6;
        this.group.position.z += lateralZ * delta * 0.6;
      }
    }
  }

  /**
   * Reads input and updates smooth boat steering, velocity, island collision,
   * 4-point wave buoyancy, and tilt.
   * @param {number} delta - Frame delta in seconds.
   * @param {number} elapsed - Total elapsed time in seconds.
   */
  update(delta, elapsed) {
    const input = this.experience.input;
    const throttle = (input?.forward ? 1 : 0) - (input?.backward ? 1 : 0);
    const steer = (input?.left ? 1 : 0) - (input?.right ? 1 : 0);
    const boostMultiplier = input?.boost ? 2 : 1;

    // Smooth forward/reverse acceleration and water drag.
    if (throttle > 0) {
      this.speed += this._forwardAccel * boostMultiplier * throttle * delta;
    } else if (throttle < 0) {
      this.speed += this._reverseAccel * boostMultiplier * throttle * delta;
    }

    const linearDamping = Math.exp(-this._linearDrag * delta);
    this.speed *= linearDamping;
    this.speed = THREE.MathUtils.clamp(
      this.speed,
      -this._maxReverseSpeed * boostMultiplier,
      this._maxForwardSpeed * boostMultiplier
    );

    // Smooth yaw turning (A/Left increases yaw -> turns toward -X; D/Right decreases yaw).
    if (steer !== 0) {
      this.angularVelocity += this._turnAccel * steer * delta;
    }
    const turnDamping = Math.exp(-this._turnDrag * delta);
    this.angularVelocity *= turnDamping;
    this.angularVelocity = THREE.MathUtils.clamp(
      this.angularVelocity,
      -this._maxTurnSpeed,
      this._maxTurnSpeed
    );

    this.yaw += this.angularVelocity * delta;
    this.group.rotation.y = this.yaw;

    // Move along boat's local -Z heading: (-sin(yaw), 0, -cos(yaw)).
    const cosYaw = Math.cos(this.yaw);
    const sinYaw = Math.sin(this.yaw);
    const forwardX = -sinYaw;
    const forwardZ = -cosYaw;

    this.group.position.x += forwardX * this.speed * delta;
    this.group.position.z += forwardZ * this.speed * delta;

    // Soft radial shoreline pushback against island colliders.
    this._resolveIslandCollisions(delta, forwardX, forwardZ);

    // 4-point wave buoyancy sampling in world XZ (zero allocations).
    const ocean = this.experience.world?.ocean;
    let targetHeave = 0;
    let wavePitch = 0;
    let waveRoll = 0;

    if (ocean) {
      const px = this.group.position.x;
      const pz = this.group.position.z;

      // Local bow (0, -1.2), stern (0, +1.0), port (-0.55, 0), starboard (+0.55, 0)
      const bowH = ocean.sampleHeight(
        px - 1.2 * sinYaw,
        pz - 1.2 * cosYaw,
        elapsed
      );
      const sternH = ocean.sampleHeight(
        px + 1.0 * sinYaw,
        pz + 1.0 * cosYaw,
        elapsed
      );
      const portH = ocean.sampleHeight(
        px - 0.55 * cosYaw,
        pz + 0.55 * sinYaw,
        elapsed
      );
      const starboardH = ocean.sampleHeight(
        px + 0.55 * cosYaw,
        pz - 0.55 * sinYaw,
        elapsed
      );

      targetHeave = (bowH + sternH + portH + starboardH) * 0.25;
      wavePitch = (bowH - sternH) / 2.2;
      waveRoll = -(portH - starboardH) / 1.1;
    } else {
      targetHeave = Math.sin(elapsed * 2.2) * 0.06;
    }

    const heaveLerp = 1 - Math.exp(-BOAT_TUNING.heaveResponsiveness * delta);
    this._heaveY += (targetHeave - this._heaveY) * heaveLerp;

    // Subtle speed-coupled chop & acceleration squat (inspired by fq393/ocean-engine).
    const safeDt = Math.max(delta, 0.001);
    const instantAccel = THREE.MathUtils.clamp(
      (this.speed - this._prevSpeed) / safeDt,
      -26,
      26
    );
    this._prevSpeed = this.speed;
    this._smoothedAccel +=
      (instantAccel - this._smoothedAccel) * (1 - Math.exp(-6.0 * delta));

    const speedRatio = THREE.MathUtils.clamp(
      this.speed / this._maxForwardSpeed,
      -1,
      1.5
    );
    const absSpeedNorm = Math.min(Math.abs(speedRatio), 1.3);
    const accelRatio = THREE.MathUtils.clamp(this._smoothedAccel / 24, -1, 1);
    const chopWave =
      Math.sin(elapsed * 5.2 + this.group.position.x * 0.42 + this.group.position.z * 0.31) *
      BOAT_TUNING.chopBounceGain *
      absSpeedNorm;

    this.group.position.y = this._heaveY + Math.abs(chopWave) * 0.65;

    // Combine wave slope pitch/roll with subtle acceleration squat, turning heel, and chop sway.
    const turnHeel =
      this.angularVelocity *
      (BOAT_TUNING.turnHeelBase + absSpeedNorm * BOAT_TUNING.turnHeelSpeedGain);
    const targetRoll =
      waveRoll * BOAT_TUNING.waveRollGain + turnHeel + chopWave * 0.7;
    const targetPitch =
      wavePitch * BOAT_TUNING.wavePitchGain +
      speedRatio * BOAT_TUNING.steadySpeedPitch +
      accelRatio * BOAT_TUNING.accelSquatGain +
      chopWave * 0.45;

    const tiltLerp = 1 - Math.exp(-BOAT_TUNING.tiltResponsiveness * delta);
    this._roll += (targetRoll - this._roll) * tiltLerp;
    this._pitch += (targetPitch - this._pitch) * tiltLerp;

    this.visualGroup.rotation.z = this._roll;
    this.visualGroup.rotation.x = this._pitch;
  }

  /**
   * Removes the boat from the scene and disposes all child geometries and materials.
   */
  destroy() {
    this.scene.remove(this.group);

    for (const geometry of this._geometries) {
      geometry.dispose();
    }
    for (const material of this._materials) {
      material.dispose();
    }

    this._geometries = [];
    this._materials = [];
  }
}
