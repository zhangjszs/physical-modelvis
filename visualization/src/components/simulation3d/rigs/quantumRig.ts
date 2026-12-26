/**
 * 量子物理 rig — 光电效应/玻尔模型/原子光谱
 * 用于 photoelectric、bohr、bohr-orbit
 */
import * as THREE from 'three';
import { SceneRig } from '../EquipmentStage';
import { makeSphere, makeLine, makeLabelSprite } from '../primitives';

const WORLD_SCALE = 0.16;

export const quantumRig: SceneRig = {
    worldScale: WORLD_SCALE,
    framing() {
        return { position: [2.1, 2.5, 3.5], target: [0, 1.3, 0], distance: 4.2 };
    },

    buildEquipment(_scene, _params) {
        const group = new THREE.Group();
        // 原子核
        const nucleus = makeSphere(0.12, 0xdc2626, { emissive: 0x7f1d1d, emissiveIntensity: 0.2 });
        nucleus.position.set(0, 1.5, 0);
        group.add(nucleus);

        // 电子轨道
        const orbitPoints = Array.from({ length: 48 }, (_, i) => {
            const a = (i / 47) * Math.PI * 2;
            return new THREE.Vector3(Math.cos(a) * 0.8, 1.5 + Math.sin(a) * 0.5, 0);
        });
        const orbit = makeLine(orbitPoints, 0x94a3b8, 0.4);
        group.add(orbit);

        // 电子
        const electron = makeSphere(0.06, 0x3b82f6, { emissive: 0x1d4ed8, emissiveIntensity: 0.3 });
        electron.position.set(0.8, 1.5, 0);
        group.add(electron);

        // 光子（能量箭头）
        const photon = new THREE.ArrowHelper(
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(0, 0.8, 0),
            0.4,
            0xfbbf24,
            0.08,
            0.05
        );
        group.add(photon);

        const label = makeLabelSprite('hν', '#b45309', 24, 0.14);
        label.position.set(0.3, 0.8, 0);
        group.add(label);

        return { group, handles: {} };
    },

    updateEquipment(_handles, _params) {},

    getVisualPosition(pos, _params) {
        return new THREE.Vector3(pos.x * WORLD_SCALE, 1.5 + pos.y * WORLD_SCALE, 0);
    },

    getOrigin(_params) {
        return new THREE.Vector3(0, 1.5, 0);
    }
};
