/**
 * 电子衍射 rig — 电子枪 → 晶体 → 衍射环
 * 衍射环半径 ∝ 1/√V (德布罗意波长随加速电压升高而减小)
 * 用于 electron-diffraction
 */
import * as THREE from 'three';
import { chartsOf, PHYSICS_CONSTANTS, type SimulationResult } from 'physics-core';
import { SceneRig } from '../EquipmentStage';
import { makeBox, makeCylinder, makeSphere, makeLine, makeTextSprite, updateTextSprite } from '../primitives';
import { num } from './params';

const WORLD_SCALE = 0.16;
const EXPECTED_RING_ORDER_COUNT = 4; // 引擎计算 1–4 级

function ringLine(radius: number, color: number): THREE.Line {
    const pts = Array.from({ length: 49 }, (_, i) => {
        const a = (i / 48) * Math.PI * 2;
        return new THREE.Vector3(0, Math.cos(a) * radius, Math.sin(a) * radius);
    });
    return makeLine(pts, color, 0.9);
}

interface ElectronDiffractionHandles {
    rings: THREE.Line[];
    label: THREE.Sprite;
    accVoltage: number;
    lambdaNm: number;
    ringRadiiCm: number[];
}

export const electronDiffractionRig: SceneRig = {
    worldScale: WORLD_SCALE,
    minFramingAspect: 1.2,
    framing() {
        return { position: [-4.2, 3.1, 5.3], target: [0, 1.25, 0] };
    },

    buildEquipment(scene, params, result) {
        const group = new THREE.Group();
        const cy = 1.4;

        // 电子枪 (左)
        const gun = makeCylinder(0.16, 0.5, 0x475569, 0.4, 0.4);
        gun.rotation.z = Math.PI / 2;
        gun.position.set(-2.2, cy, 0);
        group.add(gun);
        const filament = makeSphere(0.1, 0xfbbf24, { emissive: 0xb45309, emissiveIntensity: 0.4 });
        filament.position.set(-1.95, cy, 0);
        group.add(filament);

        // 入射电子束
        const beam = makeLine([new THREE.Vector3(-1.8, cy, 0), new THREE.Vector3(-0.5, cy, 0)], 0x3b82f6, 0.7);
        group.add(beam);

        // 晶体薄片 (中)
        const crystal = makeBox(0.08, 0.9, 0.9, 0x94a3b8, 0.3, 0.5);
        crystal.position.set(-0.4, cy, 0);
        group.add(crystal);

        // 荧光屏 (右) + 衍射环
        const screen = makeBox(0.06, 1.6, 1.6, 0x0f172a, 0.6, 0.1);
        group.add(screen);
        const screenX = 1.9;
        screen.position.set(screenX, cy, 0);

        const rings: THREE.Line[] = [];
        for (let i = 0; i < EXPECTED_RING_ORDER_COUNT; i++) {
            const ring = ringLine(0.3 + i * 0.22, i === 0 ? 0xef4444 : i === 1 ? 0x22c55e : 0x3b82f6);
            // 电子从左入射，衍射环应位于屏幕入射面之前而非埋在不透明屏中。
            ring.position.set(screenX - 0.04, cy, 0);
            group.add(ring);
            rings.push(ring);
        }

        const label = makeTextSprite('电子衍射环', '#334155', 22, { x: 1.7, y: 0.28 });
        label.position.set(screenX, cy + 1.0, 0);
        group.add(label);

        scene.add(group);

        const handles: ElectronDiffractionHandles = {
            rings,
            label,
            accVoltage: 10000,
            lambdaNm: 0.0123,
            ringRadiiCm: []
        };
        updateElectronDiffraction(handles, params, result);
        return { group, handles };
    },

    updateEquipment(handles, params, result) {
        updateElectronDiffraction(handles as ElectronDiffractionHandles, params, result);
    },

    getVisualPosition(pos) {
        return new THREE.Vector3(pos.x * WORLD_SCALE, 1.4 + pos.y * WORLD_SCALE, 0);
    },

    getOrigin() {
        return new THREE.Vector3(0, 1.4, 0);
    }
};

function updateElectronDiffraction(
    h: ElectronDiffractionHandles,
    params: Record<string, number>,
    result?: SimulationResult | null
): void {
    const mv = result?.diagnostics?.maxValues as Record<string, number> | undefined;
    const V = Math.max(10, num(mv?.U ?? params['accVoltage'], 10000));
    const hConst = PHYSICS_CONSTANTS.h.value;
    const mConst = PHYSICS_CONSTANTS.electronMass.value;
    const eConst = PHYSICS_CONSTANTS.e.value;
    const lambdaNm = mv?.lambdaNm ?? (hConst / Math.sqrt(2 * mConst * eConst * V)) * 1e9;
    const dNm = mv?.d_nm ?? 0.213;

    // 优先消费引擎布拉格衍射环半径 (charts.y_t, 单位 cm)；无引擎结果时用同一布拉格前向公式兜底
    const engineRingChart = result ? chartsOf(result, 'electron-diffraction')?.y_t : undefined;
    let ringRadiiCm: number[];
    if (engineRingChart) {
        ringRadiiCm = engineRingChart.points.map(p => p.y).filter(y => Number.isFinite(y) && y > 0);
    } else {
        ringRadiiCm = [];
        for (let n = 1; n <= EXPECTED_RING_ORDER_COUNT; n++) {
            const sinT = (n * lambdaNm) / (2 * dNm);
            if (sinT < Math.SQRT1_2 - 1e-6) {
                const r = 50 * Math.tan(2 * Math.asin(sinT));
                if (Number.isFinite(r) && r > 0) ringRadiiCm.push(r);
            }
        }
    }

    h.accVoltage = V;
    h.lambdaNm = lambdaNm;
    h.ringRadiiCm = ringRadiiCm;

    // 将真实半径 (cm) 单调映射至 3D 荧光屏可视半径 (0.06 ~ 0.74)
    // 使用平滑双曲压缩保留同屏各环比例及随 1/√U 单调变化，避免低压超出屏面
    const mapRadiusToScreen = (rCm: number) => 0.74 * (rCm / (rCm + 12));

    h.rings.forEach((ring, i) => {
        const rCm = ringRadiiCm[i];
        if (rCm === undefined || rCm <= 0) {
            ring.visible = false;
            return;
        }
        ring.visible = true;
        const r = Math.max(0.05, mapRadiusToScreen(rCm));
        const pts = Array.from({ length: 49 }, (_, k) => {
            const a = (k / 48) * Math.PI * 2;
            return new THREE.Vector3(0, Math.cos(a) * r, Math.sin(a) * r);
        });
        ring.geometry.dispose();
        ring.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    });

    if (h.label) {
        const r1Text = ringRadiiCm[0] !== undefined ? `r₁=${ringRadiiCm[0].toFixed(2)}cm` : '无前向衍射环';
        updateTextSprite(h.label, `U=${V.toFixed(0)}V | λ=${lambdaNm.toFixed(4)}nm | ${r1Text}`, '#334155', 20);
    }
}
