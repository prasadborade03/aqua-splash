import * as THREE from 'three';
import Ocean from './Ocean.js';
import Seabed from './Seabed.js';
import UnderwaterFlora from './UnderwaterFlora.js';
import UnderwaterLife from './UnderwaterLife.js';
import Boat from './Boat.js';
import FloatingCards from './FloatingCards.js';
import Island from './Island.js';
import WakeParticles from './WakeParticles.js';
import WakeField from './ocean/WakeField.js';

/**
 * Coordinates the 3D scene contents: sunlit lighting, ocean, seabed,
 * underwater flora & life, boat, wake foam particles, starter island,
 * and floating cards.
 */
export default class World {
  /**
   * @param {import('../Experience.js').default} experience
   */
  constructor(experience) {
    this.experience = experience;
    this.scene = experience.scene;

    this.lights = [];
    this.hemisphereLight = null;
    this.directionalLight = null;
    this._sunOffset = new THREE.Vector3(14, 24, 12);
    this._sunDirection = this._sunOffset.clone().normalize();

    this._setupLights();

    this.ocean = new Ocean(this.experience, {
      sunDirection: this._sunDirection,
    });
    this.boat = new Boat(this.experience);
    this.seabed = new Seabed(this.experience, {
      sunDirection: this._sunDirection,
    });
    this.underwaterFlora = new UnderwaterFlora(this.experience, {
      sunDirection: this._sunDirection,
    });
    this.underwaterLife = new UnderwaterLife(this.experience, {
      sunDirection: this._sunDirection,
    });
    this.wakeField = new WakeField(this.experience);
    this.wakeParticles = new WakeParticles(this.experience);
    this.floatingCards = new FloatingCards(this.experience);
    this.island = new Island(this.experience);
  }

  /**
   * Sets up calm, sunlit coastal lighting with soft shadows.
   */
  _setupLights() {
    this.hemisphereLight = new THREE.HemisphereLight(0xffffff, 0x85ced1, 1.15);
    this.hemisphereLight.position.set(0, 20, 0);
    this.scene.add(this.hemisphereLight);
    this.lights.push(this.hemisphereLight);

    this.directionalLight = new THREE.DirectionalLight(0xfff6e8, 1.5);
    this.directionalLight.position.copy(this._sunOffset);
    this.directionalLight.castShadow = true;

    const shadow = this.directionalLight.shadow;
    shadow.mapSize.set(1024, 1024);
    shadow.camera.near = 1;
    shadow.camera.far = 65;
    const frustumSize = 20;
    shadow.camera.left = -frustumSize;
    shadow.camera.right = frustumSize;
    shadow.camera.top = frustumSize;
    shadow.camera.bottom = -frustumSize;
    shadow.bias = -0.0005;
    shadow.normalBias = 0.02;

    this.scene.add(this.directionalLight);
    this.scene.add(this.directionalLight.target);
    this.lights.push(this.directionalLight);
  }

  /**
   * Forward quality preset updates to world subsystems.
   * @param {'high' | 'medium' | 'low'} preset
   */
  setQuality(preset) {
    this.underwaterFlora?.setQuality?.(preset);
    this.underwaterLife?.setQuality?.(preset);
  }

  /**
   * Updates all world entities each frame.
   * @param {number} delta - Frame delta in seconds.
   * @param {number} elapsed - Total elapsed time in seconds.
   */
  update(delta, elapsed) {
    this.boat.update(delta, elapsed);
    this.seabed.update(delta, elapsed);
    this.underwaterFlora.update(delta, elapsed);
    this.underwaterLife.update(delta, elapsed);
    this.floatingCards.update(delta, elapsed);
    this.wakeField.update(
      delta,
      elapsed,
      this.boat.group.position,
      this.boat.yaw,
      this.boat.speed
    );
    this.ocean.syncWakeField(this.wakeField);
    this.ocean.update(delta, elapsed);
    this.wakeParticles.update(
      delta,
      elapsed,
      this.boat.group.position,
      this.boat.yaw,
      this.boat.speed
    );
    this.island.update(delta, elapsed);

    // Keep directional shadow frustum centered around the boat's XZ position.
    if (this.directionalLight && this.boat?.group) {
      const { x, z } = this.boat.group.position;
      this.directionalLight.position.set(
        x + this._sunOffset.x,
        this._sunOffset.y,
        z + this._sunOffset.z
      );
      this.directionalLight.target.position.set(x, 0, z);
      this.directionalLight.target.updateMatrixWorld();
    }
  }

  /**
   * Disposes all world entities and removes lights from the scene.
   */
  destroy() {
    this.ocean?.destroy();
    this.seabed?.destroy();
    this.underwaterFlora?.destroy();
    this.underwaterLife?.destroy();
    this.boat?.destroy();
    this.wakeField?.destroy();
    this.wakeParticles?.destroy();
    this.floatingCards?.destroy();
    this.island?.destroy();

    if (this.directionalLight?.target) {
      this.scene.remove(this.directionalLight.target);
    }

    for (const light of this.lights) {
      this.scene.remove(light);
      if (typeof light.dispose === 'function') {
        light.dispose();
      }
    }
    this.lights = [];
    this.hemisphereLight = null;
    this.directionalLight = null;
  }
}
