import * as THREE from 'three';
import { toThreeColor } from '../utils/color.js';

/**
 * User-tunable Starter Island palette & coastal beacon colors.
 */
export const ISLAND_COLORS = {
  sand: '#F4E3C1',        // Dry sandy beach
  wetSand: '#E6CFA4',     // Wet shoreline shoal
  grass: '#93CAA8',       // Mint-sage grassy hills
  palmTrunk: '#B68965',   // Palm tree trunk
  palmFrond: '#74B58F',   // Palm fronds
  rock: '#B6C2C4',        // Shoreline pebbles
  beaconCream: '#FDFAF3', // Lantern post
  beaconCoral: '#F28B7D', // Lantern cap
  beaconGlow: '#FFF5C9',  // Warm lantern glow
};

/**
 * Charming low-poly starter island landmark positioned in the diorama view
 * with shoreline collision metadata for soft boat pushback.
 */
export default class Island {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.scene = experience.scene;

    this.group = new THREE.Group();
    this.group.name = 'StarterIsland';
    this.group.position.set(8.5, 0, -10.5);

    this._geometries = [];
    this._materials = [];
    this._palmCrown = null;
    this._beaconGlowMat = null;

    // Pre-allocated collider list matching the visual sandy shore footprint.
    this._colliders = [
      {
        x: 8.5,
        z: -10.5,
        radius: 3.3,
      },
    ];

    this._buildIslandMesh();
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
   * Enables shadow casting and receiving on a mesh.
   * @param {THREE.Mesh} mesh
   */
  _enableShadows(mesh) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }

  /**
   * Constructs the low-poly sandy shore, mint-sage hill, stylized palm tree,
   * pebble rocks, and coastal beacon.
   */
  _buildIslandMesh() {
    const sandMat = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(ISLAND_COLORS.sand),
        roughness: 0.88,
        metalness: 0.02,
      })
    );
    const wetSandMat = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(ISLAND_COLORS.wetSand),
        roughness: 0.8,
        metalness: 0.03,
      })
    );
    const grassMat = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(ISLAND_COLORS.grass),
        roughness: 0.84,
        metalness: 0.02,
      })
    );
    const trunkMat = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(ISLAND_COLORS.palmTrunk),
        roughness: 0.86,
        metalness: 0.02,
      })
    );
    const frondMat = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(ISLAND_COLORS.palmFrond),
        roughness: 0.78,
        metalness: 0.02,
      })
    );
    const rockMat = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(ISLAND_COLORS.rock),
        roughness: 0.85,
        metalness: 0.04,
      })
    );
    const creamMat = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(ISLAND_COLORS.beaconCream),
        roughness: 0.55,
        metalness: 0.04,
      })
    );
    const coralMat = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(ISLAND_COLORS.beaconCoral),
        roughness: 0.55,
        metalness: 0.04,
      })
    );
    this._beaconGlowMat = this._trackMaterial(
      new THREE.MeshStandardMaterial({
        color: toThreeColor(ISLAND_COLORS.beaconGlow),
        emissive: 0xffe49e,
        emissiveIntensity: 0.45,
        roughness: 0.4,
      })
    );

    // Outer shallow sandbank extending below wave troughs to stay grounded.
    const shoalGeo = this._trackGeometry(
      new THREE.CylinderGeometry(2.65, 3.35, 0.52, 16)
    );
    const shoal = new THREE.Mesh(shoalGeo, wetSandMat);
    shoal.position.set(0, -0.02, 0);
    this._enableShadows(shoal);
    this.group.add(shoal);

    // Warm main sandy beach mound.
    const beachGeo = this._trackGeometry(
      new THREE.CylinderGeometry(1.95, 2.75, 0.52, 14)
    );
    const beach = new THREE.Mesh(beachGeo, sandMat);
    beach.position.set(-0.1, 0.24, 0.08);
    this._enableShadows(beach);
    this.group.add(beach);

    // Gentle sage/mint grassy hill.
    const hillGeo = this._trackGeometry(
      new THREE.SphereGeometry(1.55, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)
    );
    const hill = new THREE.Mesh(hillGeo, grassMat);
    hill.scale.set(1.08, 0.56, 0.96);
    hill.position.set(-0.22, 0.42, -0.05);
    this._enableShadows(hill);
    this.group.add(hill);

    // Secondary grassy knoll for organic asymmetry.
    const knollGeo = this._trackGeometry(
      new THREE.SphereGeometry(0.95, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55)
    );
    const knoll = new THREE.Mesh(knollGeo, grassMat);
    knoll.scale.set(1.0, 0.52, 0.9);
    knoll.position.set(0.65, 0.36, 0.52);
    this._enableShadows(knoll);
    this.group.add(knoll);

    // Stylized curved low-poly palm tree.
    const palmBase = new THREE.Group();
    palmBase.position.set(-0.45, 0.92, -0.18);
    this.group.add(palmBase);

    const segGeo = this._trackGeometry(
      new THREE.CylinderGeometry(0.1, 0.14, 0.58, 7)
    );
    const seg1 = new THREE.Mesh(segGeo, trunkMat);
    seg1.position.set(0, 0.25, 0);
    seg1.rotation.z = -0.14;
    this._enableShadows(seg1);
    palmBase.add(seg1);

    const seg2 = new THREE.Mesh(segGeo, trunkMat);
    seg2.scale.set(0.86, 1, 0.86);
    seg2.position.set(0.1, 0.74, 0.03);
    seg2.rotation.z = -0.26;
    seg2.rotation.x = 0.08;
    this._enableShadows(seg2);
    palmBase.add(seg2);

    const seg3 = new THREE.Mesh(segGeo, trunkMat);
    seg3.scale.set(0.72, 0.95, 0.72);
    seg3.position.set(0.24, 1.18, 0.08);
    seg3.rotation.z = -0.16;
    seg3.rotation.x = 0.05;
    this._enableShadows(seg3);
    palmBase.add(seg3);

    this._palmCrown = new THREE.Group();
    this._palmCrown.position.set(0.3, 1.44, 0.1);
    palmBase.add(this._palmCrown);

    const frondGeo = this._trackGeometry(new THREE.ConeGeometry(0.28, 1.25, 5));
    const frondCount = 5;
    for (let i = 0; i < frondCount; i++) {
      const angle = (i / frondCount) * Math.PI * 2 + 0.2;
      const frondPivot = new THREE.Group();
      frondPivot.rotation.y = angle;

      const frond = new THREE.Mesh(frondGeo, frondMat);
      frond.scale.set(1.0, 1.0, 0.32);
      frond.rotation.z = -Math.PI * 0.37;
      frond.position.set(0.52, -0.08, 0);
      this._enableShadows(frond);
      frondPivot.add(frond);

      this._palmCrown.add(frondPivot);
    }

    // Coastal pebble rocks along the shoreline.
    const rockGeo = this._trackGeometry(new THREE.DodecahedronGeometry(0.36, 0));
    const rockSpecs = [
      { pos: [1.55, 0.24, -0.82], scale: [1.15, 0.72, 0.95], rot: 0.4 },
      { pos: [1.88, 0.18, -0.32], scale: [0.78, 0.58, 0.72], rot: 1.2 },
      { pos: [-1.52, 0.22, 1.05], scale: [1.05, 0.65, 0.9], rot: 2.1 },
    ];
    for (const spec of rockSpecs) {
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      rock.scale.set(spec.scale[0], spec.scale[1], spec.scale[2]);
      rock.rotation.y = spec.rot;
      this._enableShadows(rock);
      this.group.add(rock);
    }

    // Small coastal lantern beacon matching the boat's cream & coral palette.
    const beaconGroup = new THREE.Group();
    beaconGroup.position.set(0.88, 0.68, 0.56);
    this.group.add(beaconGroup);

    const postGeo = this._trackGeometry(
      new THREE.CylinderGeometry(0.11, 0.16, 0.68, 8)
    );
    const post = new THREE.Mesh(postGeo, creamMat);
    post.position.y = 0.34;
    this._enableShadows(post);
    beaconGroup.add(post);

    const lanternGeo = this._trackGeometry(
      new THREE.CylinderGeometry(0.1, 0.1, 0.16, 8)
    );
    const lantern = new THREE.Mesh(lanternGeo, this._beaconGlowMat);
    lantern.position.y = 0.74;
    beaconGroup.add(lantern);

    const capGeo = this._trackGeometry(new THREE.ConeGeometry(0.17, 0.16, 8));
    const cap = new THREE.Mesh(capGeo, coralMat);
    cap.position.y = 0.9;
    this._enableShadows(cap);
    beaconGroup.add(cap);
  }

  /**
   * Returns pre-allocated circular shoreline colliders in world XZ coordinates.
   * @returns {Array<{ x: number, z: number, radius: number }>}
   */
  getColliders() {
    return this._colliders;
  }

  /**
   * Updates gentle ambient sway on the palm fronds and subtle beacon pulse.
   * @param {number} _delta - Frame delta in seconds.
   * @param {number} elapsed - Total elapsed time in seconds.
   */
  update(_delta, elapsed) {
    if (this._palmCrown) {
      this._palmCrown.rotation.z = Math.sin(elapsed * 1.15) * 0.045;
      this._palmCrown.rotation.x = Math.cos(elapsed * 0.9) * 0.03;
    }
    if (this._beaconGlowMat) {
      this._beaconGlowMat.emissiveIntensity =
        0.42 + Math.sin(elapsed * 2.1) * 0.12;
    }
  }

  /**
   * Removes the island from the scene and disposes all geometries and materials.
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
    this._palmCrown = null;
    this._beaconGlowMat = null;
  }
}
