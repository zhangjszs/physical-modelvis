/** α 粒子散射：引擎提供的 fm 示意径迹直接交给舞台，不另画固定的伪散射线。 */
import * as THREE from 'three';
import type { SceneRig } from '../EquipmentStage';
import { makeSphere, makeLabelSprite } from '../primitives';
import { STAGE_CENTER_X } from './params';

/** 示意尺度，不将 fm 误作 SI 米。所有粒子和径迹采用一致的缩放。 */
const WORLD_SCALE = 0.026;
const CENTER_Y = 0.9;

export const nuclearRig: SceneRig = {
    worldScale: WORLD_SCALE,
    ballRadius: 0.055,
    clampToGround: false,

    buildEquipment() {
        const group = new THREE.Group();
        // 引擎的散射中心为 (0, 0)，球体尺寸仅用于示意。
        const nucleus = makeSphere(0.13, 0xfbbf24, { emissive: 0xb45309, emissiveIntensity: 0.2 });
        nucleus.position.set(STAGE_CENTER_X, CENTER_Y, 0);
        group.add(nucleus);

        const label = makeLabelSprite('原子核（示意）', '#334155', 28, 0.15);
        label.position.set(STAGE_CENTER_X, CENTER_Y + 0.48, 0.05);
        group.add(label);

        return { group, handles: {} };
    },

    updateEquipment() {},

    getVisualPosition(pos) {
        return new THREE.Vector3(STAGE_CENTER_X + pos.x * WORLD_SCALE, CENTER_Y + pos.y * WORLD_SCALE, 0);
    },

    getOrigin() {
        return new THREE.Vector3(STAGE_CENTER_X, CENTER_Y, 0);
    }
};
