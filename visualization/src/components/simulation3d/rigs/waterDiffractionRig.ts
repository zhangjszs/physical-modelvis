/**
 * 水波槽衍射 3D 实验 Rig (#202)
 * 替代此前误用光学激光双缝 waveOpticsRig 的水波衍射场景 (water-diffraction)：
 * - 所有参数采用水波厘米量纲：波长 λ (cm)、缝宽 a (cm)、缝-挡板距离 L (cm)、振幅 A (cm)
 * - 障碍物狭缝开口随 a 动态调节，衍射半圆形水波弧的发散角随 a/λ 实时变化
 * - 远端衍射强度剖面曲线消费引擎 charts.intensity_angle
 */
import * as THREE from 'three';
import { chartsOf, type SimulationResult } from 'physics-core';
import type { SceneFraming, SceneRig } from '../EquipmentStage';
import { makeBox, makeLine, makeTextSprite } from '../primitives';
import { num, setLabel, STAGE_CENTER_X } from './params';

const TANK_Y = 0.25;
const WATER_Y = 0.36;
const BARRIER_X = STAGE_CENTER_X - 0.35;
const TANK_HALF_Z = 0.85;

export interface WaterDiffractionReadouts {
    wavelengthCm: number;
    slitWidthCm: number;
    screenDistCm: number;
    waveAmpCm: number;
    ratio: number;
    halfWidthAngleDeg: number;
    strengthLabel: string;
}

export interface WaterDiffractionHandles {
    group: THREE.Group;
    barrierTop: THREE.Mesh;
    barrierBottom: THREE.Mesh;
    incidentWaves: THREE.Mesh[];
    diffractedArcs: THREE.Line[];
    profileLine: THREE.Line;
    statusLabel: THREE.Sprite;
    dataLabel: THREE.Sprite;
    readouts: WaterDiffractionReadouts;
    slitGapWorld: number;
    spreadAngleRad: number;
}

export function waterDiffractionReadouts(
    params: Record<string, number>,
    result: SimulationResult | null | undefined
): WaterDiffractionReadouts {
    const mv = result?.diagnostics?.maxValues as Record<string, number> | undefined;
    const wavelengthCm = Math.max(0.1, num(params['wavelength'], 4));
    const slitWidthCm = Math.max(0.1, num(params['slitWidth'], 5));
    const screenDistCm = Math.max(1, num(params['screenDist'], 50));
    const waveAmpCm = Math.max(0.05, num(params['waveAmp'], 1));
    const ratio = mv?.ratio ?? slitWidthCm / wavelengthCm;
    const halfWidthAngleDeg =
        mv?.halfWidthAngle ?? (Math.asin(Math.min(1, wavelengthCm / slitWidthCm)) * 180) / Math.PI;
    const strengthLabel =
        ratio < 1 ? '显著衍射 (近似点波源)' : ratio <= 3 ? '明显衍射' : ratio <= 8 ? '较弱衍射' : '直线传播为主';
    return { wavelengthCm, slitWidthCm, screenDistCm, waveAmpCm, ratio, halfWidthAngleDeg, strengthLabel };
}

function buildArcPoints(radius: number, halfAngleRad: number): THREE.Vector3[] {
    const seg = 28;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= seg; i++) {
        const a = -halfAngleRad + (2 * halfAngleRad * i) / seg;
        pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
    }
    return pts;
}

export const waterDiffractionRig: SceneRig = {
    worldScale: 1,
    minFramingAspect: 1.25,
    clampToGround: true,
    ownParticles: true,

    framing(): SceneFraming {
        const target: [number, number, number] = [STAGE_CENTER_X, 0.45, 0];
        const distance = 4.6;
        return {
            target,
            position: [target[0] + 0.4, target[1] + 2.5, distance * 0.72],
            distance
        };
    },

    buildEquipment(scene, params, result) {
        const group = new THREE.Group();

        // 1. 浅水水波槽底座与透明水面
        const tankBase = makeBox(3.1, 0.14, 1.85, 0x1e293b, 0.5, 0.25);
        tankBase.position.set(STAGE_CENTER_X, TANK_Y - 0.04, 0);
        tankBase.receiveShadow = true;
        group.add(tankBase);

        const waterSurface = new THREE.Mesh(
            new THREE.BoxGeometry(2.96, 0.06, 1.72),
            new THREE.MeshPhysicalMaterial({
                color: 0x0284c7,
                transparent: true,
                opacity: 0.55,
                roughness: 0.12,
                metalness: 0.05
            })
        );
        waterSurface.position.set(STAGE_CENTER_X, WATER_Y - 0.04, 0);
        group.add(waterSurface);

        // 2. 左侧直线起波振动条
        const vibrator = makeBox(0.08, 0.14, 1.62, 0xf59e0b, 0.35, 0.5);
        vibrator.position.set(STAGE_CENTER_X - 1.38, WATER_Y + 0.04, 0);
        group.add(vibrator);

        // 3. 入射平面波波峰条 (左侧推进至障碍物狭缝)
        const incidentWaves: THREE.Mesh[] = [];
        for (let i = 0; i < 4; i++) {
            const bar = makeBox(0.03, 0.025, 1.6, 0x7dd3fc, 0.2, 0.1);
            bar.position.set(STAGE_CENTER_X - 1.2 + i * 0.24, WATER_Y + 0.01, 0);
            group.add(bar);
            incidentWaves.push(bar);
        }

        // 4. 中央可调狭缝障碍物挡板 (上下两翼，开口宽度随 slitWidth 变化)
        const barrierTop = makeBox(0.07, 0.18, 0.72, 0x475569, 0.45, 0.4);
        barrierTop.position.set(BARRIER_X, WATER_Y + 0.05, 0.52);
        const barrierBottom = makeBox(0.07, 0.18, 0.72, 0x475569, 0.45, 0.4);
        barrierBottom.position.set(BARRIER_X, WATER_Y + 0.05, -0.52);
        group.add(barrierTop, barrierBottom);

        // 5. 狭缝后方衍射扩散水波弧 (6 条同心波前)
        const diffractedArcs: THREE.Line[] = [];
        for (let i = 0; i < 6; i++) {
            const arc = makeLine(buildArcPoints(0.2 + i * 0.24, Math.PI / 3), 0x38bdf8, 0.75);
            arc.position.set(BARRIER_X, WATER_Y + 0.02, 0);
            group.add(arc);
            diffractedArcs.push(arc);
        }

        // 6. 右侧远端挡板上的引擎衍射强度剖面曲线
        const profileLine = makeLine(
            [new THREE.Vector3(0, WATER_Y + 0.05, -0.75), new THREE.Vector3(0, WATER_Y + 0.05, 0.75)],
            0x22c55e,
            0.95
        );
        group.add(profileLine);

        // 7. HUD 标注
        const statusLabel = makeTextSprite('水波槽单缝衍射', '#0f172a', 22, { x: 1.9, y: 0.28 });
        statusLabel.position.set(STAGE_CENTER_X, 1.38, 0);
        group.add(statusLabel);

        const dataLabel = makeTextSprite('a/λ 越小，衍射越明显', '#0284c7', 20, { x: 2.0, y: 0.24 });
        dataLabel.position.set(STAGE_CENTER_X, 1.12, 0);
        group.add(dataLabel);

        scene.add(group);

        const handles: WaterDiffractionHandles = {
            group,
            barrierTop,
            barrierBottom,
            incidentWaves,
            diffractedArcs,
            profileLine,
            statusLabel,
            dataLabel,
            readouts: waterDiffractionReadouts(params, result),
            slitGapWorld: 0.25,
            spreadAngleRad: Math.PI / 3
        };
        this.updateEquipment(handles, params, result);
        return { group, handles };
    },

    updateEquipment(handles, params, result) {
        const h = handles as WaterDiffractionHandles;
        const r = waterDiffractionReadouts(params, result);
        h.readouts = r;

        // 狭缝宽度按厘米参数映射至水波槽开口 (0.08 ~ 0.90 m)
        const slitGapWorld = THREE.MathUtils.clamp(0.08 + (r.slitWidthCm / 50) * 0.82, 0.08, 0.9);
        h.slitGapWorld = slitGapWorld;
        const wingLen = Math.max(0.15, TANK_HALF_Z - slitGapWorld / 2);
        const wingScale = wingLen / 0.72;
        const wingCenterZ = slitGapWorld / 2 + wingLen / 2;
        h.barrierTop.scale.set(1, 1, wingScale);
        h.barrierTop.position.z = wingCenterZ;
        h.barrierBottom.scale.set(1, 1, wingScale);
        h.barrierBottom.position.z = -wingCenterZ;

        // 衍射扩散半角随 halfWidthAngleDeg 联动 (明显衍射近 ±82°，弱衍射收窄至 ±18°)
        const spreadAngleRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(r.halfWidthAngleDeg, 18, 82));
        h.spreadAngleRad = spreadAngleRad;
        const ampScale = THREE.MathUtils.clamp(0.7 + r.waveAmpCm * 0.25, 0.7, 1.8);

        h.diffractedArcs.forEach((arc, idx) => {
            const radius = 0.2 + idx * 0.24;
            arc.geometry.dispose();
            arc.geometry = new THREE.BufferGeometry().setFromPoints(buildArcPoints(radius, spreadAngleRad));
            arc.position.y = WATER_Y + 0.02 * ampScale;
        });

        // Map the 5–200 cm screen setting to reachable positions inside the schematic tank.
        const screenFraction = THREE.MathUtils.clamp((r.screenDistCm - 5) / 195, 0, 1);
        h.profileLine.position.x = BARRIER_X + THREE.MathUtils.lerp(0.24, 1.72, screenFraction);
        // 更新远端挡板强度剖面 (消费引擎 charts.intensity_angle)
        const intensityChart = result ? chartsOf(result, 'water-diffraction')?.intensity_angle : undefined;
        if (intensityChart && intensityChart.points.length >= 2) {
            const pts = intensityChart.points;
            const maxY = Math.max(0.01, ...pts.map(p => (Number.isFinite(p.y) ? p.y : 0)));
            const worldPts = pts.map(p => {
                const z = THREE.MathUtils.clamp((p.x / 90) * 0.78, -0.78, 0.78);
                const y = WATER_Y + 0.05 + (Math.max(0, p.y) / maxY) * 0.42;
                return new THREE.Vector3(0, y, z);
            });
            h.profileLine.geometry.dispose();
            h.profileLine.geometry = new THREE.BufferGeometry().setFromPoints(worldPts);
        }

        setLabel(
            h.statusLabel,
            `水波槽衍射 | λ=${r.wavelengthCm.toFixed(1)}cm | 缝宽 a=${r.slitWidthCm.toFixed(1)}cm | 屏距 L=${r.screenDistCm.toFixed(0)}cm`,
            '#0f172a'
        );
        setLabel(
            h.dataLabel,
            `a/λ = ${r.ratio.toFixed(2)} (${r.strengthLabel}) | 主极大半角 ${r.halfWidthAngleDeg.toFixed(1)}° | 振幅 A=${r.waveAmpCm.toFixed(1)}cm`,
            '#0284c7'
        );
    },

    onAnimate(handles, ctx) {
        const h = handles as WaterDiffractionHandles;
        const lambdaVis = THREE.MathUtils.clamp(0.14 + (h.readouts.wavelengthCm / 20) * 0.26, 0.14, 0.4);
        const speed = 0.38;

        // 入射平面波波峰向右推进
        const leftSpan = BARRIER_X - (STAGE_CENTER_X - 1.32);
        h.incidentWaves.forEach((bar, i) => {
            const offset = (ctx.time * speed + i * lambdaVis) % Math.max(0.2, leftSpan);
            bar.position.x = STAGE_CENTER_X - 1.32 + offset;
        });

        // 衍射水波弧向外扩散
        const maxRadius = 1.55;
        h.diffractedArcs.forEach((arc, i) => {
            const phase = (ctx.time * speed + i * lambdaVis) % maxRadius;
            const radius = Math.max(0.08, phase);
            const scale = radius / (0.2 + i * 0.24);
            arc.scale.set(scale, 1, scale);
            const mat = arc.material as THREE.LineBasicMaterial;
            mat.opacity = THREE.MathUtils.clamp(0.85 * (1 - phase / maxRadius), 0.12, 0.85);
        });
    },

    getVisualPosition(pos) {
        return new THREE.Vector3(STAGE_CENTER_X + pos.x * 0.02, WATER_Y + 0.05, pos.y * 0.02);
    },

    getOrigin() {
        return new THREE.Vector3(BARRIER_X, WATER_Y, 0);
    }
};
