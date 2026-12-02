import * as THREE from 'three';

/**
 * Low-poly stylized sailboat controlled via WASD / Arrow keys.
 *
 * Exposes `this.group` (bow facing local -Z) for Camera tracking and
 * World coordinate queries.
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

    // Child group handles gentle pitch, roll, and bobbing without disturbing yaw.
    this.visualGroup = new THREE.Group();
    this.group.add(this.visualGroup);

    // Track disposable resources created during mesh construction.
    this._geometries = [];
    this._materials = [];

    // Movement state
    this.yaw = 0;
    this.speed = 0;
    this.angularVelocity = 0;
    this._roll = 0;
    this._pitch = 0;

    // Tuning constants
    this._maxForwardSpeed = 10;
    this._maxReverseSpeed = 4.5;
    this._forwardAccel = 14;
    this._reverseAccel = 9;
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
        color: 0xfdfaf3,
        roughness: 0.45,
        metalness: 0.05,
      })
    );
    const coralMaterial = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf28b7d,
        roughness: 0.5,
        metalness: 0.04,
      })
    );
    const woodMaterial = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xd9b38c,
        roughness: 0.7,
        metalness: 0.02,
      })
    );
    const sailMaterial = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xfffdf8,
        roughness: 0.6,
        metalness: 0.0,
        side: THREE.DoubleSide,
      })
    );
    const tealAccentMaterial = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x3b7a82,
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
    const portholeGeo = this._trackGeometry(new THREE.CylinderGeometry(0.08, 0.08, 0.72, 12));
    const porthole = new THREE.Mesh(portholeGeo, tealAccentMaterial);
    porthole.rotation.z = Math.PI / 2;
    porthole.position.set(0, 0.63, 0.44);
    this._enableShadows(porthole);
    this.visualGroup.add(porthole);

    // Wooden mast & boom.
    const mastGeo = this._trackGeometry(new THREE.CylinderGeometry(0.045, 0.06, 2.25, 10));
    const mast = new THREE.Mesh(mastGeo, woodMaterial);
    mast.position.set(0, 1.52, -0.18);
    this._enableShadows(mast);
    this.visualGroup.add(mast);

    const boomGeo = this._trackGeometry(new THREE.CylinderGeometry(0.03, 0.035, 1.15, 8));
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
   * Reads input and updates smooth boat steering, velocity, tilt, and wave bobbing.
   * @param {number} delta - Frame delta in seconds.
   * @param {number} elapsed - Total elapsed time in seconds.
   */
  update(delta, elapsed) {
    const input = this.experience.input;
    const throttle = (input?.forward ? 1 : 0) - (input?.backward ? 1 : 0);
    const steer = (input?.left ? 1 : 0) - (input?.right ? 1 : 0);

    // Smooth forward/reverse acceleration and water drag.
    if (throttle > 0) {
      this.speed += this._forwardAccel * throttle * delta;
    } else if (throttle < 0) {
      this.speed += this._reverseAccel * throttle * delta;
    }

    const linearDamping = Math.exp(-this._linearDrag * delta);
    this.speed *= linearDamping;
    this.speed = THREE.MathUtils.clamp(
      this.speed,
      -this._maxReverseSpeed,
      this._maxForwardSpeed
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
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    this.group.position.x += forwardX * this.speed * delta;
    this.group.position.z += forwardZ * this.speed * delta;

    // Gentle vertical wave bobbing.
    this.group.position.y = Math.sin(elapsed * 2.2) * 0.06;

    // Subtle banking roll when turning + mild bow lift when accelerating forward.
    const targetRoll =
      this.angularVelocity * 0.09 + Math.sin(elapsed * 1.6) * 0.022;
    const targetPitch =
      (this.speed / this._maxForwardSpeed) * 0.055 +
      Math.cos(elapsed * 2.2) * 0.02;

    const tiltLerp = 1 - Math.exp(-8 * delta);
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
