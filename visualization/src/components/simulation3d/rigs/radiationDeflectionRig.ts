/**
 * 放射线磁场偏转 rig — α/β/γ 在匀强磁场中的径迹
 * α(正)下弯、β(负电子)上弯、γ(光子)直线;
 * 曲率半径 r = p/(|q|B), 动能越大越直、磁场越强越弯
 * 用于 radiation-deflection
 */
import * as THREE from 'three';
import type { SimulationResult } from 'physics-core';
import { SceneRig } from '../EquipmentStage';
import { makeBox, makeLine, makeTextSprite, updateTextSprite } from '../primitives';
import { num } from './params';

const WORLD_SCALE = 0.16;

const TYPE_NAME = ['α (氦核)', 'β (电子)', 'γ (光子)'];

const SOURCE_X = -2.2;
const SOURCE_Y = 1.4;

function visualPosition(pos: { x: number; y: number }, result?: SimulationResult | null): THREE.Vector3 {
    const scale = 1.15 / Math.max(1, result?.diagnostics.maxValues.alphaRadius ?? 0);
    return new THREE.Vector3(SOURCE_X + pos.x * scale, SOURCE_Y - pos.y * scale, 0);
}

interface RadiationHandles {
    curve: THREE.Line;
    label: THREE.Sprite;
    poles: THREE.Object3D[];
}

export const radiationDeflectionRig: SceneRig = {
    worldScale: WORLD_SCALE,

    buildEquipment(scene, params, result) {
        const group = new THREE.Group();
        const sy = 1.4;

        // 放射源 (左)
        const source = makeBox(0.3, 0.4, 0.4, 0x334155, 0.4, 0.4);
        source.position.set(-2.4, sy, 0);
        group.add(source);

        // 磁场极板 (上/下)，示意匀强磁场
        const poleTop = makeBox(3.0, 0.12, 1.2, 0xb91c1c, 0.5, 0.1);
        poleTop.position.set(0, sy + 1.1, 0);
        group.add(poleTop);
        const poleBot = makeBox(3.0, 0.12, 1.2, 0x1d4ed8, 0.5, 0.1);
        poleBot.position.set(0, sy - 1.1, 0);
        group.add(poleBot);
        const poles: THREE.Object3D[] = [poleTop, poleBot];

        // 偏转径迹 (动态)
        const curve = makeLine([], 0xef4444, 0.85);
        group.add(curve);

        const label = makeTextSprite('α 射线', '#b91c1c', 28, { x: 0.7, y: 0.22 });
        label.position.set(0, sy + 1.5, 0);
        group.add(label);

        scene.add(group);

        const handles: RadiationHandles = { curve, label, poles };
        updateRadiation(handles, params, result);
        return { group, handles };
    },

    updateEquipment(handles, params, result) {
        updateRadiation(handles as RadiationHandles, params, result);
    },

    getVisualPosition(pos, _params, result) {
        return visualPosition(pos, result);
    },

    getOrigin() {
        return new THREE.Vector3(SOURCE_X, SOURCE_Y, 0);
    }
};

function updateRadiation(h: RadiationHandles, params: Record<string, number>, result?: SimulationResult | null): void {
    const values = result?.diagnostics.maxValues;
    const type = values?.particleTypeFlag ?? Math.round(num(params['particleType'], 0));
    const B = values?.B ?? num(params['Bfield'], 0.5);
    const E = values?.E_MeV ?? num(params['particleEnergy'], 5);
    const color = type === 1 ? 0x22c55e : type === 2 ? 0x6b7280 : 0xef4444;
    h.curve.geometry.dispose();
    const points = result?.trajectories[0]?.map(({ position }) => visualPosition(position, result)) ?? [];
    h.curve.geometry = new THREE.BufferGeometry().setFromPoints(points);
    (h.curve.material as THREE.LineBasicMaterial).color.setHex(color);
    const name = TYPE_NAME[type] ?? 'α (氦核)';
    const radius = values?.r;
    const radiusLabel = type === 2 ? ' | 直线' : radius === undefined ? '' : ` | r=${radius.toPrecision(3)} m`;
    const txt = `${name}  B=${B.toFixed(2)}T  E=${E.toFixed(1)}MeV${radiusLabel}`;
    updateTextSprite(h.label, txt, type === 1 ? '#15803d' : type === 2 ? '#374151' : '#b91c1c', 22);
}
