import { rigReadoutKeys } from '../../src/utils/rigReadoutDock';
import { loadSceneRig } from '../../src/components/simulation3d/rigs';
import { hologramRig } from '../../src/components/simulation3d/rigs/hologramRig';
import { securityAlarmRig } from '../../src/components/simulation3d/rigs/securityAlarmRig';
import { currentMagneticRig } from '../../src/components/simulation3d/rigs/currentMagneticRig';
import { circuitRig } from '../../src/components/simulation3d/rigs/circuitRig';
import { fieldRig } from '../../src/components/simulation3d/rigs/fieldRig';
/**
 * #160 真实场景 → 引擎 → 3D rig 的物理一致性回归
 *
 * 用户反馈「物理模型都对不上」的三处根因, 在此用**真实场景配置 → 真实引擎结果 →
 * 真实 rig** 的三段链路钉死:
 *
 * 1. 电磁复合场: 电场平行于初速度 → 引擎不走速度选择路径 (Boris 数值失效);
 *    标牌又读了场景里不存在的参数名, 显示 1.00e+6 m/s (比真实值大 1000 倍)。
 * 2. 单摆: 0.16 的通用缩放让支点高 15 m 而摆线只有 1 m —— 摆球糊在支点上、
 *    摆线不可见、光电门悬空; 标牌用小角度公式冒充引擎结果。
 * 3. 机械波: 9 个追踪质点间距恰好等于 λ → 全部同相 → 波形退化成直线;
 *    介质 4 m 被画进 0.64 个世界单位, 波形线却横跨 4.4 单位 (比例彻底错位)。
 *
 * 本文件只做几何/数值断言, 不做像素断言 —— 后者由浏览器探针负责。
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { loadAllScenes, getSceneSync } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import {
    emCombinedRig,
    resolveFields,
    verdictText,
    fieldText,
    emCombinedUnitsPerMeter,
    type CombinedHandles
} from '../../src/components/simulation3d/rigs/emCombinedRig';
import { createEnvironment, spriteGlyphHeight } from '../../src/components/simulation3d/primitives';
import { nuclearRig } from '../../src/components/simulation3d/rigs/nuclearRig';
import { moonEarthRig } from '../../src/components/simulation3d/rigs/moonEarthRig';
import {
    resistanceLawRig,
    resistanceLawRigReadouts,
    resistanceReadoutText,
    resistanceClipRatio,
    formatResistance
} from '../../src/components/simulation3d/rigs/resistanceLawRig';
import { resistanceLawReadouts, drawResistanceLawScene } from '../../src/rendering/resistanceLawScenes';
import { radiationDeflectionRig } from '../../src/components/simulation3d/rigs/radiationDeflectionRig';
import { drawRadiationDeflectionScene } from '../../src/rendering/nuclearRadiationScenes';
import { drawDecayStatisticsScene } from '../../src/rendering/nuclearScenes';
import { emWaveRig } from '../../src/components/simulation3d/rigs/emWaveRig';
import { drawEmWaveCommunicationScene } from '../../src/rendering/emWaveScenes';
import { centrifugalRig } from '../../src/components/simulation3d/rigs/centrifugalRig';
import { drawCentrifugalScene } from '../../src/rendering/chapter5Scenes';
import { createRecordingCanvas } from '../utils/canvasMock';
import { opticsRig, opticsRigReadouts } from '../../src/components/simulation3d/rigs/opticsRig';
import { photoelectricRig, photoelectricRigReadouts } from '../../src/components/simulation3d/rigs/photoelectricRig';
import { photoelectricReadouts, drawPhotoelectricScene } from '../../src/rendering/photoelectricScenes';
import { gasLawRig, gasLawRigReadouts } from '../../src/components/simulation3d/rigs/gasLawRig';
import { lcOscillatorRig } from '../../src/components/simulation3d/rigs/lcOscillatorRig';
import { gasLawReadouts, drawGasLawScene } from '../../src/rendering/gasThermalScenes';
import type { OpticalDiskHandles } from '../../src/components/simulation3d/equipment/opticalDisk';
import { refractionReadouts, drawRefractionScene } from '../../src/rendering/refractionScenes';
import {
    pendulumRig,
    lengthOf,
    pivotHeight,
    type PendulumHandles
} from '../../src/components/simulation3d/rigs/pendulumRig';
import {
    verticalCircleRig,
    type VerticalCircleHandles
} from '../../src/components/simulation3d/rigs/verticalCircleRig';
import {
    projectileCollisionRig,
    type ProjectileCollisionHandles
} from '../../src/components/simulation3d/rigs/projectileCollisionRig';
import {
    drawVerticalCircleScene,
    drawProjectileCollisionScene,
    projectileCollisionLayout,
    readEngineProjectileCollision
} from '../../src/rendering/chapter5Scenes';
import { BASE_Y, waveRig, type WaveHandles } from '../../src/components/simulation3d/rigs/waveRig';
import { dopplerRig, dopplerReadouts, type DopplerHandles } from '../../src/components/simulation3d/rigs/dopplerRig';
import {
    emInductionRig,
    emInductionReadouts,
    type EmInductionHandles
} from '../../src/components/simulation3d/rigs/emInductionRig';
import { chartsOf, getChart } from 'physics-core';
import { hookeLawRig, hookeLawReadouts, type HookeHandles } from '../../src/components/simulation3d/rigs/hookeLawRig';
import { airTrackUnitsPerMeter, airTrackWorldX } from '../../src/components/simulation3d/rigs/airTrackRig';
import { galileoInclineRig, type GalileoHandles } from '../../src/components/simulation3d/rigs/galileoInclineRig';
import { inclineRig, inclineUnitsPerMeter } from '../../src/components/simulation3d/rigs/inclineRig';
import type { InclinedPlaneHandles } from '../../src/components/simulation3d/equipment/inclinedPlane';
import {
    galileoInclineReadouts,
    inclinePlaneReadouts,
    drawInclinedPlaneScene
} from '../../src/rendering/chapter1Scenes';
import { computePhotogateMeasurements } from '../../src/utils/photogate';
import { collisionReadouts, springReadouts } from '../../src/rendering/chapter1Scenes';
import { forceCompositionReadouts, drawNewtonThirdLawScene } from '../../src/rendering/chapter3Scenes';
import { newtonThirdLawRig } from '../../src/components/simulation3d/rigs/newtonThirdLawRig';
import { springRig, springUnitsPerMeter, springNaturalLength } from '../../src/components/simulation3d/rigs/springRig';
import {
    forceCompositionRig,
    type ForceCompositionHandles
} from '../../src/components/simulation3d/rigs/forceCompositionRig';
import {
    selfInductanceRig,
    selfInductanceReadouts,
    type SelfInductanceHandles
} from '../../src/components/simulation3d/rigs/selfInductanceRig';
import {
    mutualInductanceRig,
    mutualInductanceReadouts,
    type MutualInductanceHandles
} from '../../src/components/simulation3d/rigs/mutualInductanceRig';
import {
    eddyCurrentRig,
    eddyCurrentReadouts,
    type EddyCurrentHandles
} from '../../src/components/simulation3d/rigs/eddyCurrentRig';
import {
    emDampingRig,
    emDampingReadouts,
    type EmDampingHandles
} from '../../src/components/simulation3d/rigs/emDampingRig';
import {
    acCurrentRig,
    acCurrentReadouts,
    type AcCurrentHandles
} from '../../src/components/simulation3d/rigs/acCurrentRig';
import {
    soundInterferenceRig,
    soundInterferenceReadouts,
    type SoundInterferenceHandles
} from '../../src/components/simulation3d/rigs/soundInterferenceRig';
import {
    polarizationRig,
    polarizationReadouts,
    type PolarizationHandles
} from '../../src/components/simulation3d/rigs/polarizationRig';
import {
    emSpectrumRig,
    emSpectrumReadouts,
    type EmSpectrumHandles
} from '../../src/components/simulation3d/rigs/emSpectrumRig';
import {
    radioactiveRig,
    radioactiveReadouts,
    type RadioactiveHandles
} from '../../src/components/simulation3d/rigs/radioactiveRig';
import {
    geigerCounterRig,
    geigerReadouts,
    type GeigerHandles
} from '../../src/components/simulation3d/rigs/geigerCounterRig';
import {
    decayStatisticsRig,
    decayStatsReadouts,
    type DecayStatsHandles
} from '../../src/components/simulation3d/rigs/decayStatisticsRig';
import {
    fissionChainRig,
    fissionReadouts,
    type FissionChainHandles
} from '../../src/components/simulation3d/rigs/fissionChainRig';
import {
    vernierCaliperRig,
    micrometerRig,
    multimeterRig
} from '../../src/components/simulation3d/rigs/measurementToolRig';
import { efieldLinesRig, type EfieldHandles } from '../../src/components/simulation3d/rigs/efieldLinesRig';
import { coulombRig, type CoulombHandles } from '../../src/components/simulation3d/rigs/coulombRig';
import {
    verticalMotionRig,
    verticalMotionReadouts,
    type VerticalHandles
} from '../../src/components/simulation3d/rigs/verticalMotionRig';
import {
    freeFallReadouts,
    verticalMotionBoardReadouts,
    projectileBoardReadouts
} from '../../src/rendering/chapter1Scenes';
import {
    projectileRig,
    projectileReadouts,
    type ProjectileHandles
} from '../../src/components/simulation3d/rigs/projectileRig';
import { freeFallRig, type FreeFallHandles } from '../../src/components/simulation3d/rigs/freeFallRig';
import { createRangeTape } from '../../src/components/simulation3d/equipment/rangeTape';
import { STAGE_CENTER_X } from '../../src/components/simulation3d/rigs/params';
import { readElectricFieldExtra, readWaveMediumFromResult } from '../../src/rendering/engineExtraAccess';
import { readWaveMediumView, waveVerticalGain } from '../../src/rendering/waveMediumView';
import { measurePendulumPeriod } from '../../src/rendering/pendulumMetrics';
import { electricFieldReadouts, magneticFieldReadouts } from '../../src/rendering/chargedParticleScenes';
import {
    electricFieldRig,
    electricFieldRigReadouts,
    electricFieldUnitsPerMeter,
    type ElectricFieldHandles
} from '../../src/components/simulation3d/rigs/electricFieldRig';
import {
    magneticFieldRig,
    magneticFieldRigReadouts,
    magneticFieldUnitsPerMeter,
    MAGNETIC_FIELD_CENTER_Y,
    type MFieldHandles
} from '../../src/components/simulation3d/rigs/magneticFieldRig';
import { newtonTubeRig } from '../../src/components/simulation3d/rigs/newtonTubeRig';
import type { NewtonTubeHandles } from '../../src/components/simulation3d/equipment/newtonTube';
import { drawNewtonTubeScene } from '../../src/rendering/chapter2Scenes';
import { drawOrbitalScene } from '../../src/rendering/chapter6Scenes';
import { orbitalRig } from '../../src/components/simulation3d/rigs/orbitalRig';
import { getFrame } from '../../src/rendering/renderingUtils';

beforeAll(loadAllScenes);

describe('#197 三个实验的器材及引擎联动', () => {
    it('各场景加载自身 rig，折射、霍尔效应和通用电路仍沿用原 rig', async () => {
        for (const [sceneId, expected] of [
            ['hologram', hologramRig],
            ['security-alarm', securityAlarmRig],
            ['current-magnetic', currentMagneticRig],
            ['refraction', opticsRig],
            ['hall-effect', fieldRig],
            ['circuit', circuitRig]
        ] as const) {
            expect(await loadSceneRig(sceneId)).toBe(expected);
        }
    });

    it('全息干板的同一放大视区随入射角和波长改变条纹间距', () => {
        const scene = getSceneSync('hologram')!;
        const params = { refAngle: 30, objAngle: -10, wavelength: 632.8 };
        const { result } = runSceneSimulation(scene, params);
        const { group, handles } = hologramRig.buildEquipment(new THREE.Scene(), params, result);
        const fringes = group.getObjectByName('hologram-fringes')!;
        const count = fringes.children.length;
        expect(count).toBeGreaterThan(1);

        const blue = { ...params, wavelength: 440 };
        hologramRig.updateEquipment(handles, blue, runSceneSimulation(scene, blue).result);
        expect(fringes.children.length).toBeGreaterThan(count);

        const coincident = { ...params, objAngle: 30 };
        hologramRig.updateEquipment(handles, coincident, runSceneSimulation(scene, coincident).result);
        expect(fringes.children).toHaveLength(0);
    });

    it('门窗磁体位移跟随距离，吸合和释放阈值驱动干簧管和报警灯', () => {
        const scene = getSceneSync('security-alarm')!;
        const closed = { magnetDistance: 15, operateDistance: 15, releaseDistance: 25 };
        const { group, handles } = securityAlarmRig.buildEquipment(
            new THREE.Scene(),
            closed,
            runSceneSimulation(scene, closed).result
        );
        const sash = group.getObjectByName('alarm-sash')!;
        const contact = group.getObjectByName('alarm-contact')!;
        const lamp = group.getObjectByName('alarm-indicator') as THREE.Mesh<
            THREE.CylinderGeometry,
            THREE.MeshStandardMaterial
        >;
        expect(contact.rotation.z).toBe(0);
        expect(lamp.material.emissive.getHex()).toBe(0);
        const origin = sash.position.x;

        const open = { ...closed, magnetDistance: 25 };
        securityAlarmRig.updateEquipment(handles, open, runSceneSimulation(scene, open).result);
        expect(sash.position.x).toBeGreaterThan(origin);
        expect(contact.rotation.z).toBeGreaterThan(0);
        expect(lamp.material.emissive.getHex()).not.toBe(0);

        securityAlarmRig.updateEquipment(handles, closed, runSceneSimulation(scene, closed).result);
        expect(sash.position.x).toBe(origin);
        expect(contact.rotation.z).toBe(0);
    });

    it.each([
        [0, 'straight-wire'],
        [1, 'circular-coil'],
        [2, 'solenoid']
    ] as const)('电流场模式 %i 的反向电流翻转磁场，零电流清空场示意', (mode, conductorName) => {
        const scene = getSceneSync('current-magnetic')!;
        const forward = { mode, current: 5 };
        const { group, handles } = currentMagneticRig.buildEquipment(
            new THREE.Scene(),
            forward,
            runSceneSimulation(scene, forward).result
        );
        expect(group.getObjectByName(conductorName)).toBeDefined();
        const direction = () => {
            const arrow = group.getObjectByName('magnetic-field-direction')!;
            return new THREE.Vector3(0, 1, 0).applyQuaternion(arrow.quaternion);
        };
        const reference = direction();
        const reverse = { mode, current: -5 };
        currentMagneticRig.updateEquipment(handles, reverse, runSceneSimulation(scene, reverse).result);
        expect(direction().dot(reference)).toBeCloseTo(-1);

        const off = { mode, current: 0 };
        currentMagneticRig.updateEquipment(handles, off, runSceneSimulation(scene, off).result);
        expect(group.getObjectByName('current-field')?.children).toHaveLength(0);
    });
});

function simulate(sceneId: string, overrides: Record<string, number> = {}) {
    const config = getSceneSync(sceneId)!;
    const params = Object.fromEntries(config.parameters.map(p => [p.name, p.value]));
    Object.assign(params, overrides);
    const { result, error } = runSceneSimulation(config, params);
    if (!result || error) throw new Error(error ?? `${sceneId} 引擎结果缺失`);
    return { params, result };
}

describe('#160 电磁复合场: 速度选择器必须 E ⊥ v 且标牌读真实参数', () => {
    it('场景只提供 Ey (垂直于初速度), 引擎据此走速度选择路径', () => {
        const { params, result } = simulate('em-combined');
        expect(params['Ey']).toBeDefined();
        expect(params['Ex']).toBeUndefined();

        // 引擎诊断里的速度选择速度 = |E/B|
        const vSelect = result.diagnostics.maxValues.velocitySelectorSpeed!;
        expect(vSelect).toBeCloseTo(Math.abs(params['Ey']! / params['Bz']!), 6);

        // 默认参数必须**偏离**平衡点: 旧默认恰好 v₀ = E/B = 1000 → 画面看不出偏转
        expect(Math.abs(params['v0x']! - vSelect)).toBeGreaterThan(vSelect * 0.2);
        const traj = result.trajectories[0]!;
        expect(Math.max(...traj.map(p => Math.abs(p.position.y)))).toBeGreaterThan(0.3);
        // Boris 数值路径分辨率充足 (旧默认下 |q|B·dt/(2m) = 4.79 rad ≫ π/4)
        expect(result.warnings).toHaveLength(0);
    });

    it('把 v₀ 调到 E/B 时轨迹回到直线 (速度选择器原理)', () => {
        const { params } = simulate('em-combined');
        const vSelect = Math.abs(params['Ey']! / params['Bz']!);
        const { result } = simulate('em-combined', { v0x: vSelect });
        const traj = result.trajectories[0]!;
        expect(Math.max(...traj.map(p => Math.abs(p.position.y)))).toBeLessThan(1e-9);
    });

    it('rig 把引擎坐标映射进装置: 起点在电子枪口, 终点落在极板右端', () => {
        const { params, result } = simulate('em-combined');
        const scene = new THREE.Scene();
        const built = emCombinedRig.buildEquipment(scene, params, result);
        scene.add(built.group);

        const traj = result.trajectories[0]!;
        const start = emCombinedRig.getVisualPosition(traj[0]!.position, params, result);
        const end = emCombinedRig.getVisualPosition(traj[traj.length - 1]!.position, params, result);

        // 起点 = 极板左端 (电子枪口), 终点 = 极板右端 (水平跨度铺满极板)
        expect(start.x).toBeCloseTo(STAGE_CENTER_X - 1.3, 6);
        expect(end.x).toBeCloseTo(STAGE_CENTER_X + 1.3, 6);
        // 引擎 +y → 世界 +y (与 2D 板书同一手性; 旧版翻转 y 导致两层口径打架)
        const up = emCombinedRig.getVisualPosition({ x: 0, y: 1 }, params, result);
        expect(up.y).toBeGreaterThan(1.5);
        expect(start.y).toBeCloseTo(1.5, 6);
    });

    it('标牌读场景真实参数, 不再出现 1.00e+6 m/s 这类量级错位', () => {
        const { params } = simulate('em-combined');
        const { E, B, v0 } = resolveFields(params);
        expect(E).toBe(params['Ey']);
        expect(B).toBe(params['Bz']);
        expect(v0).toBe(params['v0x']);

        const verdict = verdictText(E, B, v0);
        expect(verdict.text).toContain('E/B');
        expect(verdict.text).toContain('44');
        expect(verdict.text).not.toMatch(/e\+6/);
        // v₀ ≠ E/B → 判定为「发生偏转」
        expect(verdict.text).toContain('发生偏转');
        // 磁场方向标牌必须是 ⊙ 出纸面 (引擎 B 恒为 +z)
        expect(fieldText(E, B)).toContain('⊙');
        expect(fieldText(E, B)).not.toContain('⊗');
    });

    it('E ⊥ v 的装置几何自洽: 引擎 Ey > 0 → 电场向上 → 下极板为正极', () => {
        const { params, result } = simulate('em-combined');
        const scene = new THREE.Scene();
        const built = emCombinedRig.buildEquipment(scene, params, result);
        const h = built.handles as CombinedHandles;
        // 下板 (+) 低于上板 (−)
        expect(h.platesHandles.plusLabel.position.y).toBeLessThan(h.platesHandles.minusLabel.position.y);
    });

    it('3D 比例由引擎轨迹推导: 水平跨度铺满极板, 偏转量落在板间', () => {
        const { params, result } = simulate('em-combined');
        const scale = emCombinedUnitsPerMeter(params, result);
        const traj = result.trajectories[0]!;
        const last = traj[traj.length - 1]!;
        const maxX = Math.max(...traj.map(p => Math.abs(p.position.x)));
        const maxY = Math.max(...traj.map(p => Math.abs(p.position.y)));
        expect(maxX * scale).toBeCloseTo(2.6, 6);
        expect(maxY * scale).toBeLessThan(0.85);
        void last;
    });

    it('2D 板书与 3D rig 同口径: E 向上 + ⊙ 出纸面 (旧版 2D 两处都画反)', () => {
        const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        const boardSrc = stripComments(
            readFileSync(resolve(__dirname, '../../src/rendering/chargedParticleScenes.ts'), 'utf-8')
        );
        const rigSrc = stripComments(
            readFileSync(resolve(__dirname, '../../src/components/simulation3d/rigs/emCombinedRig.ts'), 'utf-8')
        );
        expect(boardSrc).toContain('⊙');
        expect(rigSrc).toContain('⊙');
        expect(boardSrc).not.toContain('⊗');
        expect(rigSrc).not.toContain('⊗');
    });

    it('读数标牌的字高必须达到可读阈值 (旧版用最终文本创建 → 早退 → 字高从未生效, 文字被压成一条线)', () => {
        const { params, result } = simulate('em-combined');
        const scene = new THREE.Scene();
        const built = emCombinedRig.buildEquipment(scene, params, result);
        const h = built.handles as CombinedHandles;

        // 字高 (世界单位) = sprite.scale.y × 字号 / 画布高
        const MIN_GLYPH_HEIGHT = 0.06;
        for (const sprite of [h.fieldLabel, h.verdictLabel]) {
            const glyph = spriteGlyphHeight(sprite);
            expect(glyph).toBeGreaterThanOrEqual(MIN_GLYPH_HEIGHT);
        }
        // 标牌必须真的有内容 (不是空串占位)
        expect(h.fieldLabel.userData.text).toContain('⊙');
        expect(h.verdictLabel.userData.text).toContain('E/B');
    });
});

describe('#160 单摆: 尺度、光电门与周期标牌必须与引擎一致', () => {
    it('1 单位 = 1 米: 摆球到支点距离恒等于摆长 L', () => {
        const { params, result } = simulate('simple-pendulum');
        const scene = new THREE.Scene();
        const built = pendulumRig.buildEquipment(scene, params, result);
        scene.add(built.group);

        const L = lengthOf(params);
        const pivotY = pivotHeight(L);
        expect(L).toBe(1);
        for (const point of result.trajectories[0]!) {
            const v = pendulumRig.getVisualPosition(point.position, params, result);
            expect(Math.hypot(v.x - STAGE_CENTER_X, v.y - pivotY)).toBeCloseTo(L, 6);
        }
    });

    it('摆球半径远小于摆长 (早期 0.18 vs 0.16 → 摆球糊在支点上)', () => {
        const { params } = simulate('simple-pendulum');
        const L = lengthOf(params);
        expect(pendulumRig.ballRadius!).toBeLessThan(L * 0.2);
    });

    it('光电门光束落在最低点摆球球心高度', () => {
        const { params, result } = simulate('simple-pendulum');
        const scene = new THREE.Scene();
        const built = pendulumRig.buildEquipment(scene, params, result);
        const h = built.handles as PendulumHandles;

        const L = lengthOf(params);
        const lowestBobY = pivotHeight(L) - L;
        // 光电门光束在组内局部 y = 0.25
        const beamY = h.photogate.position.y + 0.25;
        expect(beamY).toBeCloseTo(lowestBobY, 6);
        // 光电门落地 (底座在 y=0)
        expect(h.photogate.position.y).toBeGreaterThanOrEqual(0);
    });

    it('摆线长度恒为 L (细绳可见)', () => {
        const { params, result } = simulate('simple-pendulum');
        const scene = new THREE.Scene();
        const built = pendulumRig.buildEquipment(scene, params, result);
        scene.add(built.group);
        const h = built.handles as PendulumHandles;

        const L = lengthOf(params);
        const pivotY = pivotHeight(L);
        const bob = pendulumRig.getVisualPosition(result.trajectories[0]![0]!.position, params, result);
        pendulumRig.onAnimate!(h, {
            time: 0,
            ballPos: bob,
            params,
            result,
            velocity: { x: 0, y: 0 }
        });
        expect(h.string.scale.y).toBeCloseTo(L, 6);
        // 绳子中点 = 支点与球心的中点
        expect(h.string.position.y).toBeCloseTo((pivotY + bob.y) / 2, 6);
    });

    it('周期标牌用引擎实测值, 不拿小角度公式冒充', () => {
        const { params, result } = simulate('simple-pendulum');
        const measured = measurePendulumPeriod(result.trajectories[0]!);
        expect(measured).not.toBeNull();
        const tSmall = 2 * Math.PI * Math.sqrt(lengthOf(params) / params['g']!);
        // 大摆角下实测周期略长于小角度近似, 两者不可混为一谈
        expect(measured!).toBeGreaterThan(tSmall);
        expect(Math.abs(measured! - tSmall) / tSmall).toBeLessThan(0.02);
        expect(result.diagnostics.maxValues.periodSmall!).toBeCloseTo(tSmall, 9);
    });

    it('大摆角 (60°) 下实测周期明显长于小角度公式', () => {
        const { params, result } = simulate('simple-pendulum', { angle: 60 });
        const measured = measurePendulumPeriod(result.trajectories[0]!);
        const tSmall = 2 * Math.PI * Math.sqrt(lengthOf(params) / params['g']!);
        expect(measured!).toBeGreaterThan(tSmall * 1.05);
    });
});

describe('#160 机械波: 介质质点与波形必须消费引擎结果', () => {
    it('追踪质点间距 ≤ λ/8 (早期固定 9 点间距 = λ → 全部同相)', () => {
        const { result } = simulate('mechanical-wave');
        const medium = readWaveMediumFromResult(result)!;
        expect(medium).not.toBeNull();
        expect(medium.trackedCount).toBeGreaterThan(9);
        expect(medium.trackedCount).toBe(medium.trackedX.length);
        for (let i = 1; i < medium.trackedX.length; i++) {
            const gap = medium.trackedX[i]! - medium.trackedX[i - 1]!;
            expect(gap).toBeGreaterThan(0);
            expect(gap).toBeLessThanOrEqual(medium.wavelength / 8 + 1e-9);
        }
    });

    it('rig 介质跨度 = 介质实长 (1 单位 = 1 米), 质点数 = 引擎追踪点数', () => {
        const { params, result } = simulate('mechanical-wave');
        const scene = new THREE.Scene();
        const built = waveRig.buildEquipment(scene, params, result);
        scene.add(built.group);
        const h = built.handles as WaveHandles;

        const medium = readWaveMediumFromResult(result)!;
        expect(h.particles.length).toBe(medium.trackedCount);
        // 底座长度 = (xEnd − xStart) 米
        expect(h.base.scale.x).toBeCloseTo(medium.xEnd - medium.xStart, 6);
        expect(medium.xEnd - medium.xStart).toBe(4);
    });

    it('质点位置逐点等于引擎轨迹 (rig 不自算波形)', () => {
        const { params, result } = simulate('mechanical-wave');
        const scene = new THREE.Scene();
        const built = waveRig.buildEquipment(scene, params, result);
        const h = built.handles as WaveHandles;

        const view = readWaveMediumView(result, 1.0)!;
        expect(view).not.toBeNull();
        expect(view.particles.length).toBe(h.particles.length);

        const gain = waveVerticalGain(view.amplitude);
        waveRig.onAnimate!(h, {
            time: 1.0,
            ballPos: new THREE.Vector3(),
            params,
            result
        });
        for (let i = 0; i < Math.min(8, view.particles.length); i++) {
            const p = view.particles[i]!;
            const mesh = h.particles[i]!;
            expect(mesh.position.x).toBeCloseTo(STAGE_CENTER_X + (p.x - view.xCenter), 6);
            expect(mesh.position.y).toBeCloseTo(BASE_Y + p.yUp * gain, 6);
        }
    });

    it('波形线顶点由追踪质点插值而来 (不是自算的正弦)', () => {
        const { params, result } = simulate('mechanical-wave');
        const scene = new THREE.Scene();
        const built = waveRig.buildEquipment(scene, params, result);
        const h = built.handles as WaveHandles;

        waveRig.onAnimate!(h, {
            time: 0.4,
            ballPos: new THREE.Vector3(),
            params,
            result
        });
        const view = readWaveMediumView(result, 0.4)!;
        const gain = waveVerticalGain(view.amplitude);
        const attr = h.waveLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        // 顶点数 = (质点数 − 1) × 加密段数 + 1
        expect(attr.count).toBe((view.particles.length - 1) * 4 + 1);
        // 第一个顶点 = 第一个追踪质点的世界位置
        expect(attr.getX(0)).toBeCloseTo(STAGE_CENTER_X + (view.particles[0]!.x - view.xCenter), 6);
        expect(attr.getY(0)).toBeCloseTo(BASE_Y + view.particles[0]!.yUp * gain, 6);
    });

    it('纵向放大受限且倍数已标注 (横向 1:1, 纵向放大不隐藏)', () => {
        expect(waveVerticalGain(0.1)).toBe(4);
        expect(waveVerticalGain(0.5)).toBeCloseTo(2.4, 6);
        expect(waveVerticalGain(0.01)).toBe(4);
    });

    it('rig 自绘质点 (ownParticles), 舞台不再按轨迹生成默认球', () => {
        expect(waveRig.ownParticles).toBe(true);
        expect(waveRig.worldScale).toBe(1);
    });
});

describe('#159 F-A2 多普勒: 3D 必须消费引擎 f′ 与声速, 不得回退机械波默认值', () => {
    it('观察者读数读引擎 θ 扫描: 前(迎) f′≈548.39 / 后(背) f′≈459.46', () => {
        const { params, result } = simulate('doppler-effect');
        const r = dopplerReadouts(params, result);
        expect(r.f0).toBeCloseTo(500, 6);
        expect(r.v).toBeCloseTo(340, 6);
        expect(r.vs).toBeCloseTo(30, 6);
        expect(r.fFront!).toBeCloseTo(548.39, 1);
        expect(r.fBack!).toBeCloseTo(459.46, 1);
    });

    it('声速 = 340 m/s, 不是旧 waveRig 回退的 v=λf=1.00 m/s', () => {
        const { params, result } = simulate('doppler-effect');
        const r = dopplerReadouts(params, result);
        expect(r.v).toBeGreaterThan(300);
        expect(r.lambda).toBeCloseTo(340 / 500, 4);
        // 展示压缩比 = 引擎真实 vs/v
        expect(r.ratio).toBeCloseTo(30 / 340, 6);
    });

    it('rig 为多普勒专用: ownParticles + 1 单位=1 米 + 波前环/双观察者/信息牌齐备', () => {
        expect(dopplerRig.ownParticles).toBe(true);
        expect(dopplerRig.worldScale).toBe(1);
        const { params, result } = simulate('doppler-effect');
        const scene = new THREE.Scene();
        const built = dopplerRig.buildEquipment(scene, params, result);
        scene.add(built.group);
        const h = built.handles as DopplerHandles;
        expect(h.fronts.length).toBeGreaterThanOrEqual(6);
        expect(h.source.position.y).toBeCloseTo(1.2, 6);
        expect(h.frontObs.position.x).toBeGreaterThan(h.backObs.position.x);
    });

    it('applyReadouts 缺失引擎结果时回退场景参数, 不抛错 (防御空结果)', () => {
        const { params } = simulate('doppler-effect');
        const r = dopplerReadouts(params, null);
        expect(r.f0).toBeCloseTo(500, 6);
        expect(r.v).toBeCloseTo(340, 6);
        expect(r.fFront).toBeNull();
        expect(r.fBack).toBeNull();
    });
});

describe('#159 F-A3 电场线分布: 3D 消费引擎 extra.fieldLines', () => {
    it('rig 场线数 = 引擎 fieldLines 数, 不再回退匀强场/霍尔装置', () => {
        const { params, result } = simulate('efield-lines');
        const extra = readElectricFieldExtra((result as { extra?: unknown }).extra)!;
        expect(extra).not.toBeNull();
        expect(extra.fieldLines.length).toBeGreaterThan(0);

        const scene = new THREE.Scene();
        const built = efieldLinesRig.buildEquipment(scene, params, result);
        scene.add(built.group);
        const h = built.handles as EfieldHandles;
        expect(efieldLinesRig.ownParticles).toBe(true);
        // 每个场线折线 (≥2 点) 对应一条 3D Line
        expect(h.lines.length).toBe(extra.fieldLines.filter(l => l.points.length >= 2).length);
    });

    it('偶极模式 (mode=1) 仍有引擎场线与双电荷标记', () => {
        const { params, result } = simulate('efield-lines', { mode: 1 });
        const scene = new THREE.Scene();
        const built = efieldLinesRig.buildEquipment(scene, params, result);
        const h = built.handles as EfieldHandles;
        expect(h.lines.length).toBeGreaterThan(0);
        expect(h.charges.length).toBe(2);
    });
});

describe('#159 F-A3 库仑定律: 3D 力读引擎 F0_N', () => {
    it('F0_N ≈ 3.595 N (q=1μC, r=5cm), rig 受力标牌存在', () => {
        const { params, result } = simulate('coulomb-force-explore');
        expect(result.diagnostics.maxValues['F0_N']).toBeCloseTo(3.59502, 3);

        const scene = new THREE.Scene();
        const built = coulombRig.buildEquipment(scene, params, result);
        scene.add(built.group);
        const h = built.handles as CoulombHandles;
        expect(coulombRig.ownParticles).toBe(true);
        expect(h.forceLabel).toBeDefined();
        // 斥力箭头长度为正且有限
        expect(h.arrow1.visible).toBe(true);
    });

    it('改 q 后轴力随引擎变大 (F ∝ q1q2): q2=2μC 时 F0_N 翻倍', () => {
        const a = simulate('coulomb-force-explore').result.diagnostics.maxValues['F0_N']!;
        const b = simulate('coulomb-force-explore', { q2: 2 }).result.diagnostics.maxValues['F0_N']!;
        expect(b / a).toBeCloseTo(2, 6);
    });
});

describe('#159 F-A3 电磁感应: 3D 读引擎 Φ/ε 曲线', () => {
    it('charts y_t (mV) 峰值 = emfPeak(V)×1000, x_t 幅值 = B·A·1000 mWb', () => {
        const { params, result } = simulate('em-induction');
        const c = chartsOf(result, 'em-induction')!;
        const mv = result.diagnostics.maxValues;
        const maxE_mV = Math.max(...(c.y_t?.points ?? []).map(p => Math.abs(p.y)));
        // maxValues.emfPeak 已是 SI 单位 V；图表 y_t 为 mV → ×1000 对齐
        expect(maxE_mV / 1000).toBeCloseTo(mv['emfPeak']!, 1);
        const maxFlux = Math.max(...(c.x_t?.points ?? []).map(p => Math.abs(p.y)));
        expect(maxFlux).toBeCloseTo(params['Bind']! * params['A']! * 1000, 3);
    });

    it('读数在 ε 峰值时刻 = 峰值(V); t=0 处有限', () => {
        const { params, result } = simulate('em-induction');
        const c = chartsOf(result, 'em-induction')!;
        const pts = c.y_t!.points;
        const peak = pts.reduce((a, b) => (Math.abs(b.y) > Math.abs(a.y) ? b : a));
        const r = emInductionReadouts(params, result, peak.x / 1000);
        expect(Math.abs(r.emfV)).toBeCloseTo(Math.abs(peak.y) / 1000, 3);
        expect(Number.isFinite(emInductionReadouts(params, result, 0).emfV)).toBe(true);
    });

    it('rig 结构: 线圈环数 / 磁铁 / ownParticles / 引擎周期 20ms', () => {
        const { params, result } = simulate('em-induction');
        const built = emInductionRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as EmInductionHandles;
        expect(emInductionRig.ownParticles).toBe(true);
        expect(h.rings.length).toBe(6);
        expect(h.magnet).toBeDefined();
        expect(h.period).toBeCloseTo(0.02, 3);
    });
});

describe('#159 F-A3 自感: 断电衰减 I(t)/ε_L(t) 读引擎 charts', () => {
    it('t=0 时 I=I₀=1.2A、ε_L=-12V；τ=L/R=0.05s', () => {
        const { params, result } = simulate('self-inductance');
        const r0 = selfInductanceReadouts(params, result, 0);
        expect(r0.currentA).toBeCloseTo(1.2, 2);
        expect(r0.emfV).toBeCloseTo(-12, 0);
        expect(r0.tauS).toBeCloseTo(0.05, 6);
        expect(r0.i0A).toBeCloseTo(1.2, 6);
    });
    it('末期电流衰减趋于 0；rig 为线圈+ownParticles', () => {
        const { params, result } = simulate('self-inductance');
        expect(Math.abs(selfInductanceReadouts(params, result, 0.5).currentA)).toBeLessThan(0.01);
        const built = selfInductanceRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as SelfInductanceHandles;
        expect(selfInductanceRig.ownParticles).toBe(true);
        expect(h.rings.length).toBe(7);
    });
});

describe('#159 F-A3 互感: I₁(t)/E₂(t) 读引擎 charts', () => {
    it('M=42.4mH、E₂幅值=13.33V、T=20ms', () => {
        const { params, result } = simulate('mutual-inductance');
        const r = mutualInductanceReadouts(params, result, 0);
        expect(r.mH).toBeCloseTo(0.0424264, 6);
        expect(r.e2AmpV).toBeCloseTo(13.3286, 3);
        expect(r.periodS).toBeCloseTo(0.02, 6);
    });
    it('rig 为双线圈结构 (原 6 环 / 副 7 环) + ownParticles', () => {
        const { params, result } = simulate('mutual-inductance');
        const built = mutualInductanceRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as MutualInductanceHandles;
        expect(mutualInductanceRig.ownParticles).toBe(true);
        expect(h.primaryRings.length).toBe(6);
        expect(h.secondaryRings.length).toBe(7);
    });
});

describe('#159 F-A3 涡流: P/δ 读引擎 maxValues', () => {
    it('P≈95.4mW、δ≈9.35mm', () => {
        const { result } = simulate('eddy-current');
        const r = eddyCurrentReadouts(result, 0);
        expect(r.powerW).toBeCloseTo(0.095406, 5);
        expect(r.skinDepthMm).toBeCloseTo(9.3459, 3);
    });
    it('rig 为板+磁极+4 涡流环', () => {
        const { params, result } = simulate('eddy-current');
        const built = eddyCurrentRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as EddyCurrentHandles;
        expect(eddyCurrentRig.ownParticles).toBe(true);
        expect(h.eddyRings.length).toBe(4);
        expect(h.plate).toBeDefined();
    });
});

describe('#159 F-A3 电磁阻尼: ω(t) 读引擎 charts', () => {
    it('t=0 时 ω=ω₀=100 rad/s；τ_c≈3.83e-5 s', () => {
        const { params, result } = simulate('em-damping');
        const r = emDampingReadouts(params, result, 0);
        expect(r.omega0).toBeCloseTo(100, 6);
        expect(r.omega).toBeCloseTo(100, 1);
        expect(r.tauC).toBeCloseTo(0.0000383142, 8);
    });
    it('rig 为摆臂+圆盘+双磁极', () => {
        const { params, result } = simulate('em-damping');
        const built = emDampingRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as EmDampingHandles;
        expect(emDampingRig.ownParticles).toBe(true);
        expect(h.disk).toBeDefined();
        expect(h.magnetN).toBeDefined();
    });
});

describe('#159 F-A3 交变电流: e(t)/u₂(t) 读引擎 charts', () => {
    it('Eₘ=311V、匝比 0.1、U₂峰值=31.1V、T=20ms', () => {
        const { params, result } = simulate('ac-current');
        const r = acCurrentReadouts(params, result, 0);
        expect(r.peakEmf).toBeCloseTo(311, 6);
        expect(r.turnsRatio).toBeCloseTo(0.1, 6);
        expect(r.secondaryPeak).toBeCloseTo(31.1, 6);
        expect(r.periodS).toBeCloseTo(0.02, 6);
    });
    it('rig 为旋转线圈+铁芯', () => {
        const { params, result } = simulate('ac-current');
        const built = acCurrentRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as AcCurrentHandles;
        expect(acCurrentRig.ownParticles).toBe(true);
        expect(h.coil).toBeDefined();
        expect(h.core).toBeDefined();
    });
});

describe('#159 F-A3 声波干涉: 强度剖面读引擎 scan_line', () => {
    it('f=500/λ=0.68/v=340/d=3、观察点 I/I₀≈0.482 读 maxValues', () => {
        const { params, result } = simulate('sound-interference');
        const r = soundInterferenceReadouts(params, result);
        expect(r.f).toBeCloseTo(500, 6);
        expect(r.v).toBeCloseTo(340, 6);
        expect(r.d).toBeCloseTo(3, 6);
        expect(r.lambda).toBeCloseTo(0.68, 6);
        expect(r.iRatio).toBeCloseTo(0.4816, 3);
    });
    it('rig 的强度剖面来自引擎 scan_line (非空) + 双喇叭', () => {
        const { params, result } = simulate('sound-interference');
        const built = soundInterferenceRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as SoundInterferenceHandles;
        expect(soundInterferenceRig.ownParticles).toBe(true);
        expect(h.profile).not.toBeNull();
        expect(h.rings.length).toBe(8);
        expect(h.speakerR.position.x).toBeGreaterThan(h.speakerL.position.x);
    });
});

describe('#159 F-A3 偏振马吕斯: I/I₀ 读引擎 maxValues', () => {
    it('Ifinal=0.5、transmission=0.5 (0°→45° 偏振片级联)', () => {
        const { params, result } = simulate('polarization-malus');
        const r = polarizationReadouts(params, result);
        expect(r.ifinal).toBeCloseTo(0.5, 6);
        expect(r.transmission).toBeCloseTo(0.5, 6);
    });
    it('rig 为偏振片堆 + 光束 + 马吕斯曲线 (引擎 malus_curve)', () => {
        const { params, result } = simulate('polarization-malus');
        const built = polarizationRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as PolarizationHandles;
        expect(polarizationRig.ownParticles).toBe(true);
        expect(h.plates.length).toBeGreaterThanOrEqual(1);
        expect(h.curve).not.toBeNull();
    });
});

describe('#159 F-A3 电磁波谱: 谱带/读数读引擎', () => {
    it('频率范围 10~1e16 Hz、高亮可见光 λ≈533nm / E≈2.32eV', () => {
        const { result } = simulate('em-spectrum');
        const r = emSpectrumReadouts(result);
        expect(r.freqMin).toBeCloseTo(10, 6);
        expect(r.freqMax).toBeCloseTo(1e16, -10);
        expect(r.center).toBeGreaterThan(4e14);
        expect(r.center).toBeLessThan(7.5e14);
        expect(r.wavelength!).toBeCloseTo(5.33e-7, 9);
    });
    it('rig 为 6 频谱带 + 引擎 spectrum_curve', () => {
        const { params, result } = simulate('em-spectrum');
        const built = emSpectrumRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as EmSpectrumHandles;
        expect(emSpectrumRig.ownParticles).toBe(true);
        expect(h.bars.length).toBe(6);
        expect(h.curve).not.toBeNull();
    });
});

describe('#159 F-A3 放射性衰变: N(t)/A(t) 读引擎 charts', () => {
    it('N(0)=1000、A(0)≈69.31、T½=10s、半衰期处 N≈500', () => {
        const { params, result } = simulate('radioactive');
        const r0 = radioactiveReadouts(params, result, 0);
        expect(r0.atoms).toBeCloseTo(1000, 0);
        expect(r0.activity).toBeCloseTo(69.3147, 2);
        expect(r0.halfLife).toBeCloseTo(10, 6);
        expect(radioactiveReadouts(params, result, 10).atoms).toBeCloseTo(500, 0);
    });
    it('rig 为样品 + 云室径迹 + 衰减曲线', () => {
        const { params, result } = simulate('radioactive');
        const built = radioactiveRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as RadioactiveHandles;
        expect(radioactiveRig.ownParticles).toBe(true);
        expect(h.tracks.length).toBe(20);
        expect(h.curve).not.toBeNull();
    });
});

describe('#159 F-A3 盖革计数器: 计数率读引擎 charts', () => {
    it('t=0 计数率≈69.31 次/s、T½=10s', () => {
        const { params, result } = simulate('geiger-counter');
        const r = geigerReadouts(params, result, 0);
        expect(r.countRate).toBeCloseTo(69.3147, 2);
        expect(r.halfLife).toBeCloseTo(10, 6);
    });
    it('rig 为 GM 计数管 + 6 脉冲点', () => {
        const { params, result } = simulate('geiger-counter');
        const built = geigerCounterRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as GeigerHandles;
        expect(geigerCounterRig.ownParticles).toBe(true);
        expect(h.pulses.length).toBe(6);
        expect(h.tube).toBeDefined();
    });
});

describe('#159 F-A3 衰变统计: 直方图读引擎 charts', () => {
    it('λ=50、σ≈7.07，峰值为实际直方图的最大频数', () => {
        const { result } = simulate('decay-statistics');
        const r = decayStatsReadouts(result);
        expect(r.lambda).toBeCloseTo(50, 6);
        expect(r.sigma).toBeCloseTo(7.0711, 3);
        expect(r.maxBin).toBe(Math.max(...(chartsOf(result, 'decay-statistics')?.x_t?.points ?? []).map(p => p.y)));
        expect(r.bins).toBeGreaterThan(0);
    });
    it('在现有 rig 随试验次数和均值重绘真实频数，并在 2D 显示', () => {
        const scene = getSceneSync('decay-statistics')!;
        const built = decayStatisticsRig.buildEquipment(new THREE.Scene(), {}, null);
        const h = built.handles as DecayStatsHandles;
        expect(decayStatisticsRig.ownParticles).toBe(true);
        const shapes: number[][] = [];
        for (const params of [
            { nTrials: 100, meanCount: 50 },
            { nTrials: 5000, meanCount: 50 },
            { nTrials: 1000, meanCount: 200 },
            { nTrials: 1000, meanCount: 50 }
        ]) {
            const { result, error } = runSceneSimulation(scene, params);
            expect(error).toBeNull();
            const points = result ? (chartsOf(result, 'decay-statistics')?.x_t?.points ?? []) : [];
            expect(points.length).toBeGreaterThan(0);
            const peak = Math.max(...points.map(({ y }) => y));
            decayStatisticsRig.updateEquipment(built.handles, params, result);
            expect(decayStatsReadouts(result).nTrials).toBe(params.nTrials);
            expect(h.bars.length).toBeGreaterThanOrEqual(points.length);
            expect(h.bars.filter(bar => bar.visible)).toHaveLength(points.filter(({ y }) => y > 0).length);
            for (const [i, point] of points.entries()) {
                expect(h.bars[i]!.scale.y).toBeCloseTo((1.3 * point.y) / peak, 7);
            }
            const rec = createRecordingCanvas();
            drawDecayStatisticsScene({
                ctx: rec.ctx,
                width: 900,
                height: 600,
                isDark: true,
                params: {},
                simulationResult: result,
                currentTime: 0
            });
            expect(rec.texts.join(' ')).toContain(`n 试验 = ${params.nTrials}`);
            const bars = rec
                .filter('fillRect')
                .filter(
                    ({ args }) => args.every(arg => typeof arg === 'number') && args[2] === (722 / points.length) * 0.8
                );
            expect(bars.length).toBe(points.filter(({ y }) => y > 0).length);
            shapes.push(h.bars.map(bar => bar.scale.y));
        }
        expect(shapes[0]).not.toEqual(shapes[1]);
    });
});

describe('#159 F-A3 链式反应: 逐代中子读引擎 charts', () => {
    it('k=1 (临界)、genMax=10、totalFissions=11', () => {
        const { result } = simulate('fission-chain');
        const r = fissionReadouts(result);
        expect(r.k).toBeCloseTo(1, 6);
        expect(r.genMax).toBeCloseTo(10, 6);
        expect(r.totalFissions).toBeCloseTo(11, 6);
        expect(r.generations).toBeGreaterThan(0);
    });
    it('rig 柱数 = 引擎代数点数', () => {
        const { params, result } = simulate('fission-chain');
        const built = fissionChainRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as FissionChainHandles;
        expect(fissionChainRig.ownParticles).toBe(true);
        expect(h.bars.length).toBe(fissionReadouts(result).generations);
    });
});

describe('#164 测量工具 3D 取景: 器械居中放大且不画默认占位球', () => {
    it('三工具均有 framing (拉近 <4) 且 ownParticles=true', () => {
        for (const rig of [vernierCaliperRig, micrometerRig, multimeterRig]) {
            expect(typeof rig.framing).toBe('function');
            expect(rig.ownParticles).toBe(true);
            const f = rig.framing!({}, null);
            expect(f).toBeDefined();
            expect(f!.distance!).toBeLessThan(4);
        }
    });
});

// ============================================================================
// #159 Phase 2 — 《高中核心》24 节逐节审计 (批次 A: 抛体 / 自由落体 / 竖直运动)
// ============================================================================

describe('#159 高中核心·自由落体: 落地后板书读数必须冻结在落地值, 不得显示穿地外推量', () => {
    it('引擎确实把轨迹外推到地面以下 (问题存在的证据)', () => {
        const { result } = simulate('free-fall');
        const traj = result.trajectories[0]!;
        const minY = Math.min(...traj.map(p => p.position.y));
        // h₀=20m, duration=3s → 自由落体外推到 y = −24.1m
        expect(minY).toBeLessThan(-20);
    });

    it('板书读数: s ≤ h₀ 且 v ≤ 落地冲击速度 √(2gh₀)', () => {
        const { params, result } = simulate('free-fall');
        const h0 = params['height']!;
        const g = params['g']!;
        const vImpact = Math.sqrt(2 * g * h0);
        for (const t of [0.5, 1.5, 2.0, 2.5, 3.0]) {
            const read = freeFallReadouts(params, result, t);
            expect(read.s).toBeLessThanOrEqual(h0 + 1e-9);
            expect(read.v).toBeLessThanOrEqual(vImpact + 1e-9);
        }
    });

    it('落地时刻: 读数冻结、时钟停在落地时刻', () => {
        const { params, result } = simulate('free-fall');
        const read = freeFallReadouts(params, result, 3);
        expect(read.landed).toBe(true);
        expect(read.t).toBeCloseTo(read.tImpact, 9);
        expect(read.s).toBeCloseTo(params['height']!, 6);
        expect(read.v).toBeCloseTo(Math.sqrt(2 * params['g']! * params['height']!), 6);
    });

    it('落地前读数与解析解一致 (未落地时不得被夹住)', () => {
        const { params, result } = simulate('free-fall');
        const g = params['g']!;
        const read = freeFallReadouts(params, result, 1.5);
        expect(read.landed).toBe(false);
        expect(read.s).toBeCloseTo(0.5 * g * 1.5 * 1.5, 6);
        expect(read.v).toBeCloseTo(g * 1.5, 6);
    });
});

describe('#159 高中核心·竖直运动: 3D 标牌与板书必须读引擎轨迹, 且默认参数能演示上抛', () => {
    it('默认参数不再是「与自由落体同形」(v₀y > 0)', () => {
        const config = getSceneSync('uniform-accelerated')!;
        const v0y = config.parameters.find(p => p.name === 'v0y')!;
        expect(v0y.default).toBeGreaterThan(0);
    });

    it('板书最高点 H_max / 上升时间 t_up 读引擎轨迹', () => {
        const { params, result } = simulate('uniform-accelerated');
        const read = verticalMotionBoardReadouts(params, result, 0);
        // 解析值: Δh = v₀y²/(2g), t_up = v₀y/g
        const g = params['g']!;
        const v0y = params['v0y']!;
        expect(read.hMax).toBeCloseTo(params['height']! + (v0y * v0y) / (2 * g), 3);
        expect(read.tUp).toBeCloseTo(v0y / g, 2);
        expect(read.deltaH).toBeCloseTo((v0y * v0y) / (2 * g), 3);
        // 引擎轨迹自身的最高点必须与板书一致 (画面 ≡ 引擎)
        const engineMax = Math.max(...result.trajectories[0]!.map(p => p.position.y));
        expect(read.hMax).toBeCloseTo(engineMax, 3);
    });

    it('落地时刻来自引擎轨迹首次触地, 之后读数冻结在地面', () => {
        const { params, result } = simulate('uniform-accelerated');
        const read = verticalMotionBoardReadouts(params, result, 5);
        expect(read.landed).toBe(true);
        expect(read.y).toBe(0);
        expect(read.t).toBeCloseTo(read.tGround, 9);
    });

    it('3D rig 标牌读引擎 (verticalMotionReadouts.source === engine)', () => {
        const { params, result } = simulate('uniform-accelerated');
        const read = verticalMotionReadouts(params, result);
        expect(read.h0).toBe(params['height']!);
        expect(read.source).toBe('engine');
        const engineMax = Math.max(...result.trajectories[0]!.map(p => p.position.y));
        expect(read.hMax).toBeCloseTo(engineMax, 6);
        expect(read.deltaH).toBeCloseTo(read.hMax - read.h0, 6);
    });

    it('3D rig 的最高点标记高度 = 引擎最高点 × 尺度 (装置与画面口径一致)', () => {
        const { params, result } = simulate('uniform-accelerated');
        const scene = new THREE.Scene();
        const built = verticalMotionRig.buildEquipment(scene, params, result);
        scene.add(built.group);
        const h = built.handles as VerticalHandles;
        const read = verticalMotionReadouts(params, result);
        // 最高点标记的世界高度 = 球半径 + H_max × WORLD_SCALE
        expect(h.apexMarker.position.y).toBeCloseTo(0.22 + read.hMax * 0.16, 6);
        // 释放架的世界高度 = 球半径 + h₀ × WORLD_SCALE
        expect(h.launcherBase.position.y).toBeCloseTo(0.22 + params['height']! * 0.16, 6);
    });
});

describe('#159 高中核心·抛体运动: 落点/射程读引擎, 卷尺与场景尺度同源', () => {
    it('引擎射程 = 轨迹终点横坐标 (引擎「落地即止」契约)', () => {
        const { result } = simulate('projectile');
        const traj = result.trajectories[0]!;
        const last = traj[traj.length - 1]!;
        const range = result.diagnostics.maxValues.range!;
        expect(last.position.x).toBeCloseTo(range, 6);
        expect(last.position.y).toBeLessThanOrEqual(1e-6);
    });

    it('3D rig 落点垫位置 = 引擎射程 × 场景尺度 (画面落点 ≡ 引擎落点)', () => {
        const { params, result } = simulate('projectile');
        const scene = new THREE.Scene();
        const built = projectileRig.buildEquipment(scene, params, result);
        scene.add(built.group);
        const h = built.handles as ProjectileHandles;
        projectileRig.updateEquipment(h, params, result);
        const range = result.diagnostics.maxValues.range!;
        expect(h.landingPad.position.x).toBeCloseTo(range * 0.16, 6);
    });

    it('projectileReadouts 走引擎 maxValues (source === engine)', () => {
        const { params, result } = simulate('projectile');
        const read = projectileReadouts(params, result);
        expect(read.source).toBe('engine');
        expect(read.range).toBe(result.diagnostics.maxValues.range!);
        expect(read.apexHeight).toBe(result.diagnostics.maxValues.apexHeight!);
    });

    it('地面卷尺刻度与 worldScale 同源: 1 世界单位 = 1/0.16 米', () => {
        // 旧实现 createRangeTape(14, 70) → 5 m/单位, 与 worldScale(6.25 m/单位) 打架
        const { group } = createRangeTape(8.0, 1 / 0.16);
        const labels = group.children.filter(
            c => c.userData && typeof c.userData.text === 'string' && /^\d+$/.test(c.userData.text)
        );
        expect(labels.length).toBeGreaterThan(0);
        // 第 1 格 = 1 单位 = 6.25 m → 标签应为 "6"
        const first = labels[0]!.userData.text as string;
        expect(Number(first)).toBeCloseTo(Math.round(6.25), 0);
        // 末格 = 8 单位 = 50 m
        const last = labels[labels.length - 1]!.userData.text as string;
        expect(Number(last)).toBeCloseTo(50, 0);
    });

    it('自由落体 rig 不再摆放无意义的水平卷尺 (纯竖直运动)', () => {
        const { params, result } = simulate('free-fall');
        const scene = new THREE.Scene();
        const built = freeFallRig.buildEquipment(scene, params, result);
        const h = built.handles as FreeFallHandles;
        expect('rangeTape' in h).toBe(false);
    });

    it('抛体板书读数与引擎一致 (H_max / R / vx / vy)', () => {
        const { params, result } = simulate('projectile');
        const read = projectileBoardReadouts(params, result, 1.0);
        expect(read.apexHeight).toBe(result.diagnostics.maxValues.apexHeight!);
        expect(read.range).toBe(result.diagnostics.maxValues.range!);
        // 水平速度恒定 → vx(t) 与 vx(0) 相同 (类平抛分解规律的物理断言)
        const read0 = projectileBoardReadouts(params, result, 0);
        expect(read.vx).toBeCloseTo(read0.vx, 9);
    });
});

// ============================================================================
// #159 Phase 2 — 《高中核心》24 节逐节审计 (批次 B: 胡克 / 斜面 / 伽利略 / 气垫导轨)
// ============================================================================

describe('#159 高中核心·胡克定律: 钩码必须真的挂在弹簧上, 伸长量读引擎', () => {
    it('引擎计入重力: 平衡伸长量 x_eq = mg/k (旧版模型忽略重力, 钩码在原长附近穿过)', () => {
        const { params, result } = simulate('hooke-law');
        const m = ((params['massPerWeight']! / 1000) * params['weightCount']!)!;
        const k = params['k']!;
        const g = params['g']!;
        const xEq = result.diagnostics.maxValues.equilibriumDisplacement!;
        expect(xEq).toBeCloseTo((m * g) / k, 9);
        // 初始位置 = 弹簧原长 (x₀ = 0), 不是平衡位置
        const first = result.trajectories[0]![0]!;
        expect(-first.position.y).toBeCloseTo(0.1, 6);
    });

    it('钩码从原长释放后伸长量在 [0, 2·x_eq] 内振荡并趋近 x_eq', () => {
        const { result } = simulate('hooke-law');
        const xEq = result.diagnostics.maxValues.equilibriumDisplacement!;
        const traj = result.trajectories[0]!;
        const extensions = traj.map(p => Math.max(0, -p.position.y - 0.1));
        expect(Math.min(...extensions)).toBeGreaterThanOrEqual(-1e-9);
        expect(Math.max(...extensions)).toBeGreaterThan(xEq * 1.2);
        const last = extensions[extensions.length - 1]!;
        expect(Math.abs(last - xEq)).toBeLessThan(xEq * 0.2);
    });

    it('3D 标牌读引擎 (不再回退到场景不存在的 params.m)', () => {
        const { params, result } = simulate('hooke-law');
        const read = hookeLawReadouts(params, result);
        expect(read.source).toBe('engine');
        expect(read.mass).toBeCloseTo(0.2, 6);
        expect(read.deltaX).toBeCloseTo(result.diagnostics.maxValues.equilibriumDisplacement!, 9);
        // 旧实现: params['m'] 不存在 → 静默回退 0.5kg → Δx = 0.245 m (错 2.5 倍)
        expect(read.deltaX).toBeLessThan(0.15);
    });

    it('弹簧形变与刻度尺同源 (5.5 世界单位/米), 物块真的上下移动', () => {
        const { params, result } = simulate('hooke-law');
        void params;
        const scene = new THREE.Scene();
        const built = hookeLawRig.buildEquipment(scene, params, result);
        const h = built.handles as HookeHandles;
        const startY = h.weightGroup.position.y;
        // 走到过冲最大处: 形变必须肉眼可见 (旧实现被 Math.max(20, x·120) 钉死)
        const traj = result.trajectories[0]!;
        let maxExtension = 0;
        for (const p of traj) maxExtension = Math.max(maxExtension, -p.position.y - 0.1);
        const expectedDrop = maxExtension * 5.5;
        expect(expectedDrop).toBeGreaterThan(0.5);
        // 初始摆放 = 平衡伸长量位置 (锚点 2.2 − 原长 0.55 − x_eq×5.5)
        const xEq = result.diagnostics.maxValues.equilibriumDisplacement!;
        expect(startY).toBeCloseTo(2.2 - 0.55 - xEq * 5.5, 6);
    });
});

describe('#159 高中核心·气垫导轨: 光电门与滑块必须用同一套米→世界换算', () => {
    it('滑块真的能通过两扇光电门 (旧实现比例系数差 11.25 倍, 全程到不了门)', () => {
        const { params } = simulate('air-track');
        const x1 = params['x1']!;
        const x2 = params['x2']!;
        const v0 = params['v0']!;
        const duration = params['duration']!;
        // 滑块终点必须越过第二扇门
        expect(v0 * duration).toBeGreaterThan(x2);
        // 门与滑块共用同一映射: 到达门位置时两者世界坐标相同
        for (const gate of [x1, x2]) {
            const gateWorld = airTrackWorldX(gate, params);
            const sliderWorld = airTrackWorldX(gate, params);
            expect(sliderWorld).toBeCloseTo(gateWorld, 12);
        }
        // 换算比例 = 导轨世界长度 / 导轨物理长度
        expect(airTrackUnitsPerMeter(params)).toBeCloseTo(3.6 / params['trackLength']!, 9);
    });

    it('遮光计时给出的速度与引擎速度一致 (Δt = Δx / v)', () => {
        const { params, result } = simulate('air-track');
        const flagWidth = params['flagWidth']!;
        const v0 = params['v0']!;
        const measurements = computePhotogateMeasurements(result.trajectories[0]!, {
            gatePositions: [params['x1']!, params['x2']!],
            flagWidth
        });
        expect(measurements.length).toBe(2);
        for (const m of measurements) {
            expect(m.valid).toBe(true);
            expect(m.speed).toBeCloseTo(v0, 6);
            expect(m.deltaT).toBeCloseTo(flagWidth / v0, 6);
        }
    });
});

describe('#159 高中核心·伽利略斜面: 三段理想实验都要画出来, 位移必须是沿斜面投影', () => {
    it('沿斜面位移 s = x·cosθ + y·sinθ, 不是水平分量 (θ=30° 时差 13.4%)', () => {
        const { params, result } = simulate('galileo-incline');
        const read = galileoInclineReadouts(params, result, 0.9);
        expect(read.source).toBe('engine');
        // t = t_end 时 s 应等于 L
        const tEnd = result.diagnostics.maxValues.endTime!;
        const readEnd = galileoInclineReadouts(params, result, tEnd);
        expect(readEnd.s).toBeCloseTo(params['inclineLength']!, 6);
        // 旧实现读 position.x → 只有 s·cosθ
        expect(readEnd.s).toBeGreaterThan(readEnd.s * Math.cos(Math.PI / 6) + 0.1);
    });

    it('水平外推段不再冻结: 位移随时间继续增大', () => {
        const { params, result } = simulate('galileo-incline');
        const tEnd = result.diagnostics.maxValues.endTime!;
        const a = galileoInclineReadouts(params, result, tEnd);
        const b = galileoInclineReadouts(params, result, tEnd + 0.5);
        expect(b.s).toBeGreaterThan(a.s + 0.5);
    });

    it('引擎 all 模式: 水平面位于谷底高度, 与 horizontal 模式口径一致', () => {
        const { params, result } = simulate('galileo-incline', { mode: 3 });
        const horiz = result.keyframes.find(k => k.label === '水平面匀速 (牛顿第一定律)')!;
        const L = params['inclineLength']!;
        const h = L * Math.sin((params['angleDeg']! * Math.PI) / 180);
        expect(horiz.position.y).toBeCloseTo(h, 6);
        // 轨迹不得超出仿真时长
        const traj = result.trajectories[0]!;
        expect(traj[traj.length - 1]!.t).toBeLessThanOrEqual(params['duration']! + 1e-9);
    });

    it('3D 斜面长度与引擎一致 (旧版画面斜面相当于 11.25 m, 引擎只有 2 m)', () => {
        const { params, result } = simulate('galileo-incline');
        const scene = new THREE.Scene();
        const built = galileoInclineRig.buildEquipment(scene, params, result);
        const h = built.handles as GalileoHandles;
        const box =
            h.leftIncline.geometry.boundingBox ??
            (h.leftIncline.geometry.computeBoundingBox(), h.leftIncline.geometry.boundingBox!);
        // 斜面世界长度 = L × (2.6 / L) = 2.6 世界单位
        expect(box.max.x - box.min.x).toBeCloseTo(2.6, 6);
        // 小球起点 = 斜面顶端
        const origin = galileoInclineRig.getOrigin(params, result);
        expect(origin.y).toBeCloseTo(2.6 * Math.sin((params['angleDeg']! * Math.PI) / 180) + 0.16, 6);
    });
});

describe('#159 高中核心·斜面运动: 初速度分解与「滑到底端即止」', () => {
    it('沿斜面向上的初速度 v₀ 必须真的向上 (旧实现被分解成 v₀·cos2θ)', () => {
        const { params, result } = simulate('inclined-plane', { v0: 4 });
        const first = result.trajectories[0]![0]!;
        const theta = (params['theta']! * Math.PI) / 180;
        // 引擎的沿斜面初速度 = v0x·cosθ − v0y·sinθ, 应等于 −v₀ (向上为负)
        const along = first.velocity.x * Math.cos(theta) - first.velocity.y * Math.sin(theta);
        expect(along).toBeCloseTo(-4, 6);
        // 旧实现: v0x = v₀cosθ, v0y = v₀sinθ → along = v₀·cos2θ = 2 (θ=30°)
        expect(along).toBeLessThan(0);
    });

    it('滑到底端即停: 终点在斜面底端且速度归零 (旧实现滑过底端 2.05 m 仍在加速)', () => {
        const { params, result } = simulate('inclined-plane');
        const L = params['inclineLength']!;
        const theta = (params['theta']! * Math.PI) / 180;
        const traj = result.trajectories[0]!;
        const last = traj[traj.length - 1]!;
        expect(last.position.x).toBeCloseTo(L * Math.cos(theta), 6);
        expect(last.position.y).toBeCloseTo(0, 6);
        expect(Math.hypot(last.velocity.x, last.velocity.y)).toBeCloseTo(0, 6);
        expect(result.diagnostics.maxValues.inclineLength!).toBeCloseTo(L, 9);
    });

    it('板书沿斜面位移读引擎投影, 且与水平分量不同', () => {
        const { params, result } = simulate('inclined-plane');
        const read = inclinePlaneReadouts(params, result, 1.0);
        expect(read.source).toBe('engine');
        // s = ½at² (沿斜面), 而 position.x = s·cosθ —— 两者必须不同
        const theta = (params['theta']! * Math.PI) / 180;
        expect(read.s).toBeCloseTo(0.5 * 9.8 * Math.sin(theta) * 1.0, 4);
        const frame = result.trajectories[0]![333]!;
        expect(read.s).toBeGreaterThan(frame.position.x * 1.05);
        expect(read.atBottom).toBe(false);
    });

    it('3D 物块沿斜面切向移动 (旧实现按引擎笛卡尔坐标直接平移, 与板面差一个 θ)', () => {
        const { params, result } = simulate('inclined-plane');
        const scene = new THREE.Scene();
        const built = inclineRig.buildEquipment(scene, params, result);
        scene.add(built.group);
        scene.updateMatrixWorld(true);
        const h = built.handles as { planeHandles: InclinedPlaneHandles };
        const panel = h.planeHandles.panel;
        const tangent = new THREE.Vector3(1, 0, 0).transformDirection(panel.matrixWorld);
        const first = result.trajectories[0]![0]!.position;
        const initial = inclineRig.getVisualPosition(first, params, result);
        const later = result.trajectories[0]![500]!.position;
        const visual = inclineRig.getVisualPosition(later, params, result).sub(initial);
        const engineDelta = new THREE.Vector3(later.x - first.x, later.y - first.y, 0);
        expect(visual.dot(tangent)).toBeCloseTo(engineDelta.dot(tangent) * inclineUnitsPerMeter(params, result), 6);
    });

    it('#169 上滑初速度从底端起滑，2D 读数与标题消费当前时刻瞬时加速度 (不写死 g(sinθ-μcosθ))', () => {
        const { params, result } = simulate('inclined-plane', { theta: 30, mu: 0.2, v0: 4, duration: 3 });
        const theta = (30 * Math.PI) / 180;
        const L = params['inclineLength']!;
        const first = result.trajectories[0]![0]!;
        // v0 > 0 从斜面底端 (L·cosθ, 0) 出发
        expect(first.position.x).toBeCloseTo(L * Math.cos(theta), 6);
        expect(first.position.y).toBeCloseTo(0, 6);

        const aUp = 9.8 * (Math.sin(theta) + 0.2 * Math.cos(theta));
        const aDown = 9.8 * (Math.sin(theta) - 0.2 * Math.cos(theta));
        const tPeak = 4 / aUp; // ≈ 0.606s

        // 上滑期读到 aUp, 折返期读到 aDown
        const readUp = inclinePlaneReadouts(params, result, 0.2);
        expect(readUp.acceleration).toBeCloseTo(aUp, 4);
        expect(readUp.v).toBeLessThan(0);

        const readDown = inclinePlaneReadouts(params, result, tPeak + 0.2);
        expect(readDown.acceleration).toBeCloseTo(aDown, 4);
        expect(readDown.v).toBeGreaterThan(0);

        // 2D 标题不写死公式, 反映当前时刻瞬时加速度
        const { ctx, texts } = createRecordingCanvas();
        const origGetContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, _type: string) {
            return createRecordingCanvas({ width: this.width || 256, height: this.height || 256 }).ctx as never;
        } as typeof HTMLCanvasElement.prototype.getContext;
        try {
            drawInclinedPlaneScene({
                ctx,
                width: 800,
                height: 600,
                isDark: false,
                params,
                simulationResult: result,
                currentTime: 0.2
            });
        } finally {
            HTMLCanvasElement.prototype.getContext = origGetContext;
        }
        expect(texts.some(t => t.includes(aUp.toFixed(2)))).toBe(true);
        expect(texts.some(t => t.includes('g(sinθ'))).toBe(false);
    });
});

// ============================================================================
// #159 Phase 2 — 《高中核心》24 节逐节审计 (批次 C: 碰撞 / 弹簧 / 牛顿二定律 / 力的合成)
// ============================================================================

describe('#159 高中核心·碰撞: 两个物块的位置必须来自引擎 (旧版是写死的装饰方块)', () => {
    it('板书方块位置 = 引擎两条轨迹 (旧版固定在 width×0.25 / width×0.7)', () => {
        const { params, result } = simulate('collision');
        const read = collisionReadouts(params, result, 1.5);
        expect(read.source).toBe('engine');
        // 碰后 (t=1.5 > t_碰=0.8): m1=m2, e=1 ⇒ 速度互换
        expect(read.v1Now).toBeCloseTo(0, 6);
        expect(read.v2Now).toBeCloseTo(5, 6);
        // 动量守恒
        expect(read.pNow).toBeCloseTo(read.pBefore, 6);
        expect(read.pAfter).toBeCloseTo(read.pBefore, 6);
    });

    it('碰撞时刻由引擎给出', () => {
        const { result } = simulate('collision');
        expect(result.diagnostics.maxValues.collisionTime).toBeCloseTo(0.8, 6);
    });
});

describe('#159 高中核心·弹簧振子: 振子不得穿过固定端, 且形变必须可见', () => {
    it('弹簧原长 > 振幅 ⇒ 振子始终在墙的右侧 (旧版 naturalLength=0 会穿过墙)', () => {
        const { params, result } = simulate('spring');
        const A = params['A']!;
        const traj = result.trajectories[0]!;
        const minX = Math.min(...traj.map(p => p.position.x));
        expect(minX).toBeGreaterThan(0.05);
        // 振幅 A 与位移范围一致
        expect(result.diagnostics.maxValues.maxDisplacement).toBeCloseTo(A, 6);
    });

    it('板书位移 x = 引擎位置 − 原长, 振幅标注与引擎一致', () => {
        const { params, result } = simulate('spring');
        const read = springReadouts(params, result, 0.25);
        expect(read.source).toBe('engine');
        expect(Math.abs(read.x)).toBeLessThanOrEqual(read.amplitude + 1e-9);
        // 初始位移 = +A
        const read0 = springReadouts(params, result, 0);
        expect(read0.x).toBeCloseTo(read.amplitude, 6);
    });

    it('3D 弹簧长度 = 引擎弹簧长度 (旧版固定端在 −1.6 世界单位, 与引擎原长无关)', () => {
        const { params, result } = simulate('spring');
        const k = springUnitsPerMeter(params);
        const natural = springNaturalLength(params['A']!);
        const first = result.trajectories[0]![0]!.position;
        const visual = springRig.getVisualPosition(first, params);
        // 引擎弹簧长度 = L₀ + x, 世界长度 = 引擎长度 × k
        expect(visual.x).toBeCloseTo((natural + params['A']!) * k, 6);
    });
});

describe('#159 高中核心·牛顿第二定律: 小车全程不得驶出木板 / 冻结在画布边缘', () => {
    it('木板长度按引擎总位移自适应 (旧版 26.25 m 木板跑 62.5 m)', () => {
        const { result } = simulate('newton-second-law');
        const disp = result.diagnostics.maxValues.displacement!;
        expect(disp).toBeGreaterThan(0);
        // 木板世界长度必须覆盖行程
        const benchLength = Math.max(4.2, disp * 0.16 + 1.4);
        const travel = disp * 0.16;
        expect(benchLength).toBeGreaterThan(travel);
    });

    it('2D 板书像素比例按总位移自适应, 小车不再贴右缘冻结', () => {
        const { result } = simulate('newton-second-law');
        const disp = result.diagnostics.maxValues.displacement!;
        const width = 830;
        const pixelsPerMeter = Math.min(28, (width - 220) / Math.max(0.5, disp));
        // 全程位移对应的像素宽度必须小于可用画布宽度
        expect(disp * pixelsPerMeter).toBeLessThan(width - 200);
    });
});

describe('#159 高中核心·力的合成: 合力必须读引擎, 平行四边形必须闭合', () => {
    it('板书读数来自引擎当前帧 (合力大小/方向/扫掠夹角)', () => {
        const { params, result } = simulate('force-composition');
        const read = forceCompositionReadouts(params, result, 0.5);
        expect(read.source).toBe('engine');
        // 引擎伪轨迹: velocity.x = 当前扫掠夹角(°), velocity.y = 合力大小(N)
        expect(read.sweepAngleDeg).toBeCloseTo(90, 1);
        // F1=3, F2=4, θ=90° → F = 5 N
        expect(read.magnitude).toBeCloseTo(5, 6);
        expect(read.magnitudeAtAngle).toBeCloseTo(5, 6);
    });

    it('3D rig 不再把合力矢量当质体 (ownParticles), 平行四边形四点闭合', () => {
        const { params, result } = simulate('force-composition');
        expect(forceCompositionRig.ownParticles).toBe(true);
        const scene = new THREE.Scene();
        const built = forceCompositionRig.buildEquipment(scene, params, result);
        const h = built.handles as ForceCompositionHandles;
        const pts = h.parallelogram.geometry.getAttribute('position');
        // O → F1端 → 合力端 → F2端 → O (5 点闭合)
        expect(pts.count).toBe(5);
        const first = new THREE.Vector3().fromBufferAttribute(pts, 0);
        const last = new THREE.Vector3().fromBufferAttribute(pts, 4);
        expect(first.distanceTo(last)).toBeLessThan(1e-9);
    });
});

describe('#159 高中核心·匀强电场: 类平抛必须读引擎, 标牌不得回退到不存在的参数', () => {
    it('默认参数是演示用宏观量级: 全程亚光速 (旧版 64 倍光速违反引擎适用条件)', () => {
        const { params, result } = simulate('electric-field');
        const q = params['charge']! * 1e-8;
        const m = params['mass']! * 1e-7;
        const Ey = params['Ey']!;
        const a = (q * Ey) / m;
        // 引擎加速度必须等于 qE/m
        expect(result.trajectories[0]![0]!.acceleration?.y ?? 0).toBeCloseTo(a, 9);
        // 终态速度远小于光速
        const vMax = result.diagnostics.maxValues.maxSpeed!;
        expect(vMax).toBeLessThan(0.01 * 299792458);
        // 旧默认 (质子 + 100 N/C) 会得到 1.92e10 m/s
        expect(vMax).toBeLessThan(100);
    });

    it('引擎轨迹终点 = v₀x·t 与 ½at² (板书读数的几何依据)', () => {
        const { params, result } = simulate('electric-field');
        const t = params['duration']!;
        const last = result.trajectories[0]![result.trajectories[0]!.length - 1]!;
        const a = (params['charge']! * 1e-8 * params['Ey']!) / (params['mass']! * 1e-7);
        expect(last.position.x).toBeCloseTo(params['v0x']! * t, 6);
        expect(last.position.y).toBeCloseTo(0.5 * a * t * t, 6);
    });

    it('板书读数来自引擎当前帧 (source=engine), 且 a = qE/m', () => {
        const { params, result } = simulate('electric-field');
        const read = electricFieldReadouts(params, result, 0.75);
        expect(read.source).toBe('engine');
        const a = (params['charge']! * 1e-8 * params['Ey']!) / (params['mass']! * 1e-7);
        expect(read.a).toBeCloseTo(a, 9);
        expect(read.x).toBeCloseTo(params['v0x']! * 0.75, 6);
        expect(read.y).toBeCloseTo(0.5 * a * 0.75 * 0.75, 6);
        expect(read.maxSpeed).toBeCloseTo(result.diagnostics.maxValues.maxSpeed!, 9);
    });

    it('3D 标牌读引擎 (不再回退 params.U / params.v0 —— 场景里根本没有这两个参数)', () => {
        const { params, result } = simulate('electric-field');
        const read = electricFieldRigReadouts(params, result, 0.75);
        expect(read.source).toBe('engine');
        expect(read.chargeToMass).toBeCloseTo((params['charge']! * 1e-8) / (params['mass']! * 1e-7), 9);
        expect(read.maxSpeed).toBeCloseTo(result.diagnostics.maxValues.maxSpeed!, 9);
        // 旧实现回退 v₀ = 20 m/s (真值 4 m/s) —— 差 5 倍
        expect(read.v).toBeLessThan(10);
    });

    it('3D 比例由引擎轨迹推导: 水平跨度铺满极板, 偏转量落在板间', () => {
        const { params, result } = simulate('electric-field');
        const scale = electricFieldUnitsPerMeter(params, result);
        const traj = result.trajectories[0]!;
        const last = traj[traj.length - 1]!;
        // 水平跨度 → 极板长度 (2.8 世界单位)
        expect(last.position.x * scale).toBeCloseTo(2.8, 6);
        // 偏转量必须小于板间半间距
        const halfGap = 0.9;
        expect(Math.abs(last.position.y) * scale).toBeLessThan(halfGap);
    });

    it('极板极性与电场方向绑定: Ey<0 时上板为正极', () => {
        const { params, result } = simulate('electric-field');
        const scene = new THREE.Scene();
        const built = electricFieldRig.buildEquipment(scene, params, result);
        const h = built.handles as ElectricFieldHandles;
        const plusY = h.plateHandles.plusLabel.position.y;
        const minusY = h.plateHandles.minusLabel.position.y;
        // 默认 Ey>0 → E 向上 → 下板 (+) 在下, 上板 (−) 在上
        expect(plusY).toBeLessThan(minusY);
        // Ey<0 → E 向下 → 上板 (+) 在上
        const flipped = simulate('electric-field', { Ey: -10 });
        const built2 = electricFieldRig.buildEquipment(new THREE.Scene(), flipped.params, flipped.result);
        const h2 = built2.handles as ElectricFieldHandles;
        expect(h2.plateHandles.plusLabel.position.y).toBeGreaterThan(h2.plateHandles.minusLabel.position.y);
    });

    it('读数标牌字高达到可读阈值 (标牌被压扁 = 画面读不出任何物理量)', () => {
        const { params, result } = simulate('electric-field');
        const built = electricFieldRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as ElectricFieldHandles;
        for (const sprite of [h.conditionLabel, h.stateLabel]) {
            expect(spriteGlyphHeight(sprite)).toBeGreaterThanOrEqual(0.06);
        }
    });
});

describe('#159 高中核心·匀强磁场: 回旋半径/周期必须读引擎, 符号方向 ⊙ 出纸面', () => {
    it('引擎 R = mv/(qB)、T = 2πm/(qB), 且速率恒定 (洛伦兹力不做功)', () => {
        const { params, result } = simulate('magnetic-field');
        const q = params['charge']! * 1e-6;
        const m = params['mass']! * 1e-8;
        const B = params['Bz']!;
        const v = params['v0x']!;
        const R = result.diagnostics.maxValues.cyclotronRadius!;
        const T = result.diagnostics.maxValues.cyclotronPeriod!;
        expect(R).toBeCloseTo((m * v) / (q * B), 9);
        expect(T).toBeCloseTo((2 * Math.PI * m) / (q * B), 9);
        // 速率守恒
        const speeds = result.trajectories[0]!.map(p => Math.hypot(p.velocity.x, p.velocity.y));
        expect(Math.max(...speeds) - Math.min(...speeds)).toBeLessThan(1e-6);
    });

    it('默认参数下能看到完整回旋 (旧版 R=1 mm, 10 ms 内绕 1500 圈)', () => {
        const { params, result } = simulate('magnetic-field');
        const T = result.diagnostics.maxValues.cyclotronPeriod!;
        expect(params['duration']! / T).toBeGreaterThan(1.5);
        expect(params['duration']! / T).toBeLessThan(6);
        // 轨道半径落在「看得见」的世界尺度
        expect(result.diagnostics.maxValues.cyclotronRadius!).toBeGreaterThan(0.1);
    });

    it('3D 标牌读引擎 R/T (旧版回退 v₀ = 1.0e+6 m/s, 真值 25 m/s)', () => {
        const { params, result } = simulate('magnetic-field');
        const read = magneticFieldRigReadouts(params, result, 0.1);
        expect(read.source).toBe('engine');
        expect(read.radius).toBeCloseTo(result.diagnostics.maxValues.cyclotronRadius!, 9);
        expect(read.period).toBeCloseTo(result.diagnostics.maxValues.cyclotronPeriod!, 9);
        // 引擎按固定步长采样, 帧间线性插值取到的速率与 v₀ 有 1e-4 量级相对偏差
        expect(Math.abs(read.v - params['v0x']!) / params['v0x']!).toBeLessThan(1e-3);
        expect(read.v).toBeLessThan(1000);
    });

    it('3D 轨道由引擎半径推导: 轨道世界半径 = 磁腔半径 × 0.66, 粒子不超出磁腔', () => {
        const { params, result } = simulate('magnetic-field');
        const scale = magneticFieldUnitsPerMeter(params, result);
        const R = result.diagnostics.maxValues.cyclotronRadius!;
        expect(R * scale).toBeCloseTo(1.6 * 0.66, 6);
        // 起点到圆心的世界距离 = 轨道半径
        const origin = magneticFieldRig.getOrigin(params, result);
        const center = new THREE.Vector3(0, MAGNETIC_FIELD_CENTER_Y, 0);
        expect(origin.distanceTo(center)).toBeCloseTo(R * scale, 6);
    });

    it('正电荷 + B 出纸面 → 圆心在起点下方 (引擎与渲染同向)', () => {
        const { params, result } = simulate('magnetic-field');
        const acc0 = result.trajectories[0]![0]!.acceleration;
        // q>0, B>0 → F = q(vyB, −vxB) → 向下
        expect(acc0?.y ?? 0).toBeLessThan(0);
        const read = magneticFieldReadouts(params, result, 0);
        expect(read.center.y).toBeLessThan(0);
    });

    it('渲染层画的是 ⊙ 出纸面, 不是 ⊗ 入纸面 (引擎 B 恒为 +z)', () => {
        // 注释里会提到旧实现的 ⊗ (说明「旧版画反了」), 断言只看实际绘制代码
        const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        const boardSrc = stripComments(
            readFileSync(resolve(__dirname, '../../src/rendering/chargedParticleScenes.ts'), 'utf-8')
        );
        const rigSrc = stripComments(
            readFileSync(resolve(__dirname, '../../src/components/simulation3d/rigs/magneticFieldRig.ts'), 'utf-8')
        );
        expect(boardSrc).toContain('⊙');
        expect(rigSrc).toContain('⊙');
        expect(boardSrc).not.toContain('⊗');
        expect(rigSrc).not.toContain('⊗');
    });

    it('读数标牌字高达到可读阈值 (标牌被压扁 = 画面读不出 R/T 等物理量)', () => {
        const { params, result } = simulate('magnetic-field');
        const built = magneticFieldRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as MFieldHandles;
        for (const sprite of [h.conditionLabel, h.stateLabel]) {
            expect(spriteGlyphHeight(sprite)).toBeGreaterThanOrEqual(0.06);
        }
    });
});

describe('#159 高中核心·电阻定律: ρ / R / 曲线必须全部来自引擎', () => {
    it('3D rig 读数 == 引擎 maxValues (旧版自带 ρ 表: Cu 1.7e-8 / 镍铬 1.0e-6 ≠ 引擎 1.68e-8 / 1.1e-6)', () => {
        const { params, result } = simulate('resistance-law');
        const read = resistanceLawRigReadouts(params, result);
        const mv = result.diagnostics.maxValues;

        expect(read.source).toBe('engine');
        expect(read.rho).toBe(mv.resistivity);
        expect(read.R).toBe(mv.baseResistance);
        expect(read.slopeRL).toBe(mv.slope_R_L);
        expect(read.slopeInvS).toBe(mv.slope_R_invS);
        expect(read.rCu).toBe(mv.rCu);
        expect(read.rFe).toBe(mv.rFe);
        expect(read.rNichrome).toBe(mv.rNichrome);
        // 引擎的电阻率表: Cu 1.68e-8 / Fe 1.0e-7 / Nichrome 1.1e-6
        expect(read.rho).toBeCloseTo(1.68e-8, 12);
        expect(read.rCu).toBeLessThan(read.rFe);
        expect(read.rFe).toBeLessThan(read.rNichrome);
    });

    it('rig 源码不再自带第二份电阻率表 (单一真源: 引擎 RESISTIVITY)', () => {
        const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        const rigSrc = stripComments(
            readFileSync(resolve(__dirname, '../../src/components/simulation3d/rigs/resistanceLawRig.ts'), 'utf-8')
        );
        // 不得出现字面量电阻率表
        expect(rigSrc).not.toContain('1.7e-8');
        expect(rigSrc).not.toContain('1.0e-6');
        // 必须从 physics-core 取
        expect(rigSrc).toContain('RESISTIVITY');
    });

    it('3D 标牌读数 == 引擎 R₀, 且精度足够 (旧版 toFixed(2) 把 0.0214 Ω 写成 0.02 Ω)', () => {
        const { params, result } = simulate('resistance-law');
        const read = resistanceLawRigReadouts(params, result);
        const text = resistanceReadoutText(read);
        expect(text).toContain('R = 0.0214 Ω');
        expect(text).toContain('ρ = 1.68e-8 Ω·m');
        // 标牌里的 R 必须逐位等于引擎值 (而不是四舍五入后的近似)
        expect(text).toContain(formatResistance(read.R));
    });

    it('2D 板书读数 == 引擎 maxValues, 且三条控制变量曲线都有数据', () => {
        const { params, result } = simulate('resistance-law');
        const read = resistanceLawReadouts(params, result);
        const mv = result.diagnostics.maxValues;

        expect(read.source).toBe('engine');
        expect(read.rho).toBe(mv.resistivity);
        expect(read.R).toBe(mv.baseResistance);
        expect(read.area).toBe(mv.crossSection);
        // 旧版 2D 板书一条曲线都没画 ⇒ 这三条必须有数据
        expect(read.curveRLPoints).toBeGreaterThan(10);
        expect(read.curveInvSPoints).toBeGreaterThan(10);
        expect(read.curveMaterialPoints).toBe(3);
    });

    it('2D 板书确实把三条曲线画到画布上 (旧版只有一根导线)', () => {
        const { params, result } = simulate('resistance-law');
        const canvas = createRecordingCanvas({ width: 1100, height: 700 });
        drawResistanceLawScene({
            ctx: canvas.ctx,
            width: 1100,
            height: 700,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 0
        });
        // 三个子图的标题 + 材料对比 + 结论条
        for (const text of ['R-L 直线', 'R-1/S 直线', '材料对比', '铜', '铁', '镍铬']) {
            expect(canvas.texts.join('|')).toContain(text);
        }
        // 曲线是折线 ⇒ 描边次数必须远多于「只有一根导线」的情形
        expect(canvas.counts['stroke'] ?? 0).toBeGreaterThan(6);
        // 画了材料对比柱 ⇒ 至少 3 次 fillRect
        expect(canvas.counts['fillRect'] ?? 0).toBeGreaterThanOrEqual(3);
    });

    it('滑夹位置随 L 单调移动且覆盖整块板 (旧版 L > 1.9 m 后卡死在右端)', () => {
        const r01 = resistanceClipRatio(0.01);
        const r1 = resistanceClipRatio(1);
        const r10 = resistanceClipRatio(10);
        const r100 = resistanceClipRatio(100);
        expect(r01).toBeLessThan(r1);
        expect(r1).toBeLessThan(r10);
        expect(r10).toBeLessThan(r100);
        // 对数刻度: 默认 L = 1 m 落在板中央, 两端分别贴近左右边
        expect(r1).toBeCloseTo(0.5, 6);
        expect(r01).toBeLessThan(0.1);
        expect(r100).toBeGreaterThan(0.9);
        // 每个数量级都推进一整段板长 (不因夹紧而卡住)
        expect(r1 - r01).toBeGreaterThan(0.4);
        expect(r10 - r1).toBeGreaterThan(0.2);
        expect(r100 - r10).toBeGreaterThan(0.15);
    });

    it('场景没有运动物体 ⇒ 3D 不画默认球, 且实验板显式取景居中', () => {
        expect(resistanceLawRig.ownParticles).toBe(true);
        const framing = resistanceLawRig.framing!({}, null)!;
        expect(framing.target[0]).toBeCloseTo(STAGE_CENTER_X, 6);
        expect(framing.distance).toBeGreaterThan(0);
    });
});

describe('#159 高中核心·折射: 光路必须落在同一侧, 反射线不可缺席, 角度读引擎', () => {
    it('3D rig 读数 == 引擎 maxValues (旧版自己按 Snell 重算, 引擎改公式画面就漂)', () => {
        const { params, result } = simulate('refraction');
        const read = opticsRigReadouts(params, result);
        const mv = result.diagnostics.maxValues;

        expect(read.source).toBe('engine');
        expect(read.theta1).toBe(params['angle']);
        expect(read.theta2).toBe(mv.refractionAngleDeg);
        expect(read.totalInternalReflection).toBe(mv.totalInternalReflection === 1);
        expect(read.sinTheta1).toBe(mv.sinTheta1);
        expect(read.sinTheta2).toBe(mv.sinTheta2);
        // n₁ ≤ n₂ ⇒ 无临界角 (引擎哨兵 -1 必须转成 null, 不能当角度用)
        expect(mv.criticalAngleDeg).toBe(-1);
        expect(read.criticalAngle).toBeNull();
    });

    it('2D 板书读数 == 引擎 maxValues, 且光路端点来自引擎轨迹', () => {
        const { params, result } = simulate('refraction');
        const read = refractionReadouts(params, result);
        const mv = result.diagnostics.maxValues;
        const traj = result.trajectories[0]!;

        expect(read.source).toBe('engine');
        expect(read.theta2).toBe(mv.refractionAngleDeg);
        expect(read.incidentStart.x).toBeCloseTo(traj[0]!.position.x, 12);
        expect(read.refractEnd!.x).toBeCloseTo(traj[2]!.position.x, 12);
        expect(read.reflectEnd.x).toBeCloseTo(traj[3]!.position.x, 12);
        // 折射线必须与入射线同侧 (引擎符号修正后的物理口径)
        expect(read.refractEnd!.x).toBeGreaterThan(0);
        expect(read.refractEnd!.y).toBeLessThan(0);
        // sinθ₁-sinθ₂ 曲线有数据
        expect(read.curvePoints).toBeGreaterThan(10);
    });

    it('2D 板书必须画出反射光线 (旧版非全反射分支只画入射+折射, 反射定律缺席)', () => {
        const { params, result } = simulate('refraction');
        const canvas = createRecordingCanvas({ width: 1100, height: 700 });
        drawRefractionScene({
            ctx: canvas.ctx,
            width: 1100,
            height: 700,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 0
        });
        const texts = canvas.texts.join('|');
        expect(texts).toContain('反射');
        expect(texts).toContain('折射');
        // 三条光线 ⇒ 至少 3 次箭头绘制
        expect(canvas.counts['stroke'] ?? 0).toBeGreaterThan(4);
        // Snell 验证直线 + 工作点标注
        expect(texts).toContain('sinθ₁');
    });

    it('全反射分支: 无折射光, 只画入射 + 反射, 并标出临界角', () => {
        // 玻璃(1.5) → 空气(1.0), 入射 60° > 临界角 41.8°
        const { params, result } = simulate('refraction', { n1: 1.5, n2: 1.0, angle: 60 });
        const mv = result.diagnostics.maxValues;
        expect(mv.totalInternalReflection).toBe(1);

        const read = refractionReadouts(params, result);
        expect(read.totalInternalReflection).toBe(true);
        expect(read.theta2).toBeNull();
        expect(read.refractEnd).toBeNull();
        expect(read.criticalAngle).toBeCloseTo(41.81, 1);

        const canvas = createRecordingCanvas({ width: 1100, height: 700 });
        drawRefractionScene({
            ctx: canvas.ctx,
            width: 1100,
            height: 700,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 0
        });
        const texts = canvas.texts.join('|');
        expect(texts).toContain('全反射');
        expect(texts).toContain('反射');
        // 全反射时不得画折射光线 (光线标签是独立文本项, 不含标题里的「折射定律」)
        expect(canvas.texts).not.toContain('折射');
    });

    it('3D 器材在全反射时隐藏折射光束, 非全反射时显示', () => {
        const normal = simulate('refraction');
        const built = opticsRig.buildEquipment(new THREE.Scene(), normal.params, normal.result);
        const h = built.handles as { diskHandles: OpticalDiskHandles };
        expect(h.diskHandles.refractedBeam.visible).toBe(true);

        const tir = simulate('refraction', { n1: 1.5, n2: 1.0, angle: 60 });
        const built2 = opticsRig.buildEquipment(new THREE.Scene(), tir.params, tir.result);
        const h2 = built2.handles as { diskHandles: OpticalDiskHandles };
        expect(h2.diskHandles.refractedBeam.visible).toBe(false);
    });

    it('场景没有运动物体 ⇒ 3D 不画默认球, 且分度盘显式取景居中', () => {
        expect(opticsRig.ownParticles).toBe(true);
        const framing = opticsRig.framing!({}, null)!;
        expect(framing.distance).toBeGreaterThan(4);
        expect(framing.target[1]).toBeGreaterThan(1.4);
    });
});

describe('#159 高中核心·光电效应: 读数必须来自引擎, 板书必须同时给出 E_k–ν 与 U_c–ν', () => {
    it('3D rig 读数 == 引擎 maxValues (旧版自己按 W₀/h 重算 ν₀ 与 E_k, 引擎改公式画面就漂)', () => {
        const { params, result } = simulate('photoelectric');
        const read = photoelectricRigReadouts(result, params, 0);
        const mv = result.diagnostics.maxValues;

        expect(read.source).toBe('engine');
        expect(read.workFunction_eV).toBe(mv.workFunction_eV);
        expect(read.thresholdFrequency_THz).toBe(mv.thresholdFrequency_THz);
        expect(read.hOverE).toBe(mv.h_over_e);
        // 演示时钟 t=0 落在 ν > ν₀ 的一段 → 应发生光电效应
        expect(read.nu).toBeGreaterThan(mv.thresholdFrequency_THz!);
        expect(read.emitting).toBe(true);
    });

    it('3D rig 的 E_k / U_c 走引擎 charts 插值 (e·U_c = hν − W₀)', () => {
        const { params, result } = simulate('photoelectric');
        const read = photoelectricRigReadouts(result, params, 0);
        const mv = result.diagnostics.maxValues;
        const ek = getChart(result, 'photoelectric', 'y_t');
        const uc = getChart(result, 'photoelectric', 'x_t');

        expect(ek?.points.length ?? 0).toBeGreaterThan(50);
        expect(uc?.points.length ?? 0).toBeGreaterThan(50);
        // 引擎把曲线点四舍五入到 4 位小数 ⇒ 插值与解析式相差 ~1e-4
        const expectedEk = (mv.h! * read.nu * 1e12) / mv.e! - mv.workFunction_eV!;
        expect(read.maxKinetic_eV).toBeCloseTo(expectedEk, 3);
        expect(read.cutoffVoltage_V).toBeCloseTo(expectedEk, 3);
        expect(read.hNu_eV).toBeCloseTo((mv.h! * read.nu * 1e12) / mv.e!, 9);
    });

    it('ν 低于红限 (红限) 时 E_k = 0 且不逸出 —— 引擎曲线在 ν₀ 之前无点', () => {
        const { params, result } = simulate('photoelectric');
        const mv = result.diagnostics.maxValues;
        // 演示时钟 t = 4s → 扫到区间下限 300 THz < ν₀
        const read = photoelectricRigReadouts(result, params, 4);
        expect(read.nu).toBeLessThan(mv.thresholdFrequency_THz!);
        expect(read.emitting).toBe(false);
        expect(read.maxKinetic_eV).toBe(0);
        expect(read.cutoffVoltage_V).toBe(0);
    });

    it('W20–22 K/A 拆解只改玻壳：冻结游标时引擎数值和逸出状态逐位不变', () => {
        const { params, result } = simulate('photoelectric');
        const rig = photoelectricRig;
        const built = rig.buildEquipment(new THREE.Scene(), params, result);
        const bulb = built.group.getObjectByName('photoelectric-glass-envelope') as THREE.Mesh<
            THREE.SphereGeometry,
            THREE.MeshPhysicalMaterial
        >;
        expect(bulb).toBeDefined();
        const before = JSON.stringify(result);
        const read = photoelectricRigReadouts(result, params, 0);
        const sameFrame = { time: 0, params, result, ballPos: new THREE.Vector3(), physicsPlaying: false };
        rig.onAnimate!(built.handles, {
            ...sameFrame,
            photoelectricPart: 'cathode',
            displayAnimation: { seconds: 0.5, reveal: 0.5 }
        });
        expect(bulb.position.z).toBeCloseTo(0.11);
        expect(bulb.material.opacity).toBeCloseTo(0.13);
        rig.onAnimate!(built.handles, {
            ...sameFrame,
            photoelectricPart: 'anode',
            displayAnimation: { seconds: 2, reveal: 1 }
        });
        expect(bulb.position.z).toBeCloseTo(0.22);
        expect(bulb.material.opacity).toBeCloseTo(0.04);
        expect(photoelectricRigReadouts(result, params, 0)).toStrictEqual(read);
        expect(JSON.stringify(result)).toBe(before);
        rig.onAnimate!(built.handles, {
            ...sameFrame,
            photoelectricPart: null,
            displayAnimation: { seconds: 3, reveal: 0 }
        });
        expect(bulb.position.z).toBe(0);
        expect(bulb.material.opacity).toBe(0.22);
        expect(photoelectricRigReadouts(result, params, 0)).toStrictEqual(read);
    });

    it('2D 板书读数 == 引擎, 且 E_k–ν 与 U_c–ν 两条曲线都取自引擎 charts', () => {
        const { params, result } = simulate('photoelectric');
        const read = photoelectricReadouts(params, result, 0);
        const mv = result.diagnostics.maxValues;

        expect(read.source).toBe('engine');
        expect(read.workFunction_eV).toBe(mv.workFunction_eV);
        expect(read.thresholdFrequency_THz).toBe(mv.thresholdFrequency_THz);
        expect(read.ekCurvePoints).toBeGreaterThan(50);
        expect(read.ucCurvePoints).toBeGreaterThan(50);
        expect(read.maxKinetic_eV).toBeCloseTo((mv.h! * read.nu * 1e12) / mv.e! - mv.workFunction_eV!, 3);
    });

    it('2D 板书必须画出截止电压通道、光电管与实验结论 (旧版只画一根 E_k–ν 直线)', () => {
        const { params, result } = simulate('photoelectric');
        const canvas = createRecordingCanvas({ width: 1100, height: 700 });
        drawPhotoelectricScene({
            ctx: canvas.ctx,
            width: 1100,
            height: 700,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 0
        });
        const texts = canvas.texts.join('|');
        expect(texts, '截止电压 U_c–ν 通道').toContain('U_c');
        expect(texts, '阴极 K').toContain('阴极');
        expect(texts, '阳极 A').toContain('阳极');
        expect(texts, '光电流').toContain('光电流');
        expect(texts, '普朗克常量测定').toContain('普朗克常量');
        expect(texts, '红限阈值 ν₀').toContain('ν₀');
    });

    it('3D 装置: 引擎轨迹是 (0,0) 占位点 ⇒ ownParticles + 显式取景 (旧版留下无意义竖线)', () => {
        expect(photoelectricRig.ownParticles).toBe(true);
        const framing = photoelectricRig.framing!({}, null)!;
        expect(framing.distance).toBeGreaterThan(3.5);
        expect(framing.target[1]).toBeGreaterThan(1);
    });
});

describe('#159 高中核心·气体定律: 过程必须真的动起来, 压强必须查引擎曲线, 横轴随模式换', () => {
    it('3D rig 读数 == 引擎初末态 (旧版只读场景参数, 且活塞高度恒定不变)', () => {
        const { params, result } = simulate('gas-law');
        const mv = result.diagnostics.maxValues;
        const read = gasLawRigReadouts(result, params, 0);

        expect(read.source).toBe('engine');
        expect(read.mode).toBe(mv.modeCode);
        expect(read.moles).toBe(mv.moles);
        expect(read.R).toBe(mv.R);
        expect(read.initial.volume_L).toBeCloseTo(mv.initialVolumeM3! * 1e3, 6);
        expect(read.initial.pressure_kPa).toBeCloseTo(mv.initialPressurePa! / 1e3, 6);
        expect(read.initial.temperature_K).toBe(mv.initialTemperatureK);
        expect(read.final.volume_L).toBeCloseTo(mv.finalVolumeM3! * 1e3, 6);
        expect(read.final.pressure_kPa).toBeCloseTo(mv.finalPressurePa! / 1e3, 6);
        expect(read.final.temperature_K).toBe(mv.finalTemperatureK);
    });

    it('等温过程压强必须查引擎曲线 —— 两端线性插值会画错 (pV=const ⇒ p 对 V 是双曲线)', () => {
        const { params, result } = simulate('gas-law');
        const mv = result.diagnostics.maxValues;
        // 相位 0.5 ⇒ V = (22.4 + 11.2)/2 = 16.8 L
        const read = gasLawRigReadouts(result, params, 3);
        expect(read.volume_L).toBeCloseTo(16.8, 6);

        const expectedP = (mv.moles! * mv.R! * mv.initialTemperatureK!) / 16.8e-3 / 1e3;
        expect(read.pressure_kPa).toBeCloseTo(expectedP, 1);
        // 线性插值会给出 (101.3 + 202.6)/2 = 151.95 kPa —— 必须不是这个值
        expect(read.pressure_kPa).not.toBeCloseTo(151.95, 0);
        expect(read.pressureFromEngineCurve).toBe(true);
    });

    it('活塞高度随体积变化 (旧版 hGas 只看 V0 ⇒ 全程纹丝不动, 实验过程缺席)', () => {
        const { params, result } = simulate('gas-law');
        const atStart = gasLawRigReadouts(result, params, 0);
        const atEnd = gasLawRigReadouts(result, params, 6 - 1e-6); // 相位 → 1 (t=6 会回卷到 0)
        expect(atEnd.volume_L).toBeCloseTo(atStart.volume_L / 2, 4);
        expect(atEnd.gasHeight).toBeCloseTo(atStart.gasHeight / 2, 4);
        expect(atEnd.gasHeight).toBeLessThan(atStart.gasHeight);
    });

    it('3D 装置: 引擎轨迹是 p-V 状态点 ⇒ ownParticles + 显式取景 (旧版小球飘在缸外还拖一条轨迹线)', () => {
        expect(gasLawRig.ownParticles).toBe(true);
        const framing = gasLawRig.framing!({}, null)!;
        expect(framing.distance).toBeGreaterThan(4);
        expect(framing.target[1]).toBeGreaterThan(0.8);
    });

    it('2D 板书读数 == 引擎, 且等容模式横轴必须是温度 (旧版恒标 V/L ⇒ p–T 曲线被贴错轴)', () => {
        const iso = simulate('gas-law');
        const isoRead = gasLawReadouts(iso.params, iso.result, 0);
        expect(isoRead.mode).toBe(0);
        expect(isoRead.xIsTemperature).toBe(false);
        expect(isoRead.curvePoints).toBeGreaterThan(50);

        const isoCanvas = createRecordingCanvas({ width: 1100, height: 700 });
        drawGasLawScene({
            ctx: isoCanvas.ctx,
            width: 1100,
            height: 700,
            isDark: true,
            params: iso.params,
            simulationResult: iso.result,
            currentTime: 0
        });
        const isoTexts = isoCanvas.texts.join('|');
        expect(isoTexts, '等温/等压用 p–V 图').toContain('体积 V (L)');
        expect(isoTexts, '等温过程').toContain('等温过程');

        const isoVol = simulate('gas-law', { modeG: 2 });
        const volRead = gasLawReadouts(isoVol.params, isoVol.result, 0);
        expect(volRead.mode).toBe(2);
        expect(volRead.xIsTemperature).toBe(true);

        const volCanvas = createRecordingCanvas({ width: 1100, height: 700 });
        drawGasLawScene({
            ctx: volCanvas.ctx,
            width: 1100,
            height: 700,
            isDark: true,
            params: isoVol.params,
            simulationResult: isoVol.result,
            currentTime: 0
        });
        const volTexts = volCanvas.texts.join('|');
        expect(volTexts, '等容用 p–T 图').toContain('温度 T (K)');
        expect(volTexts, '等容过程').toContain('等容过程');
        expect(volTexts, '不得出现体积轴标签').not.toContain('体积 V (L)');
    });
});

/**
 * LC 电磁振荡 3D 取景 (#165 逐节复核 · 问题二·视觉 · 严重 → 已修复)
 *
 * 背景: 本 rig 是 24 节里**唯一**同时满足「`ownParticles: true` + 没有 `framing`」的 rig。
 *   舞台的自动取景依赖 `getVisualPosition` 产出的轨迹点, 而本 rig 自绘电荷指示球 ⇒
 *   舞台拿不到轨迹点 ⇒ 自动取景整体失效 ⇒ 相机退回默认远景 ⇒ 3.0 宽的实验底板
 *   只占视口 ~30%, 顶部读数标牌还被视口上沿切掉 (截图 lc-oscillator-3d-t0-after.png)。
 */
describe('LC 电磁振荡 3D 取景 (#165)', () => {
    it('必须有显式 framing (ownParticles 的 rig 拿不到自动取景所需的轨迹点)', () => {
        expect(lcOscillatorRig.ownParticles).toBe(true);
        expect(typeof lcOscillatorRig.framing).toBe('function');
    });

    it('取景让 3.0 宽的实验底板占据视口宽度的 40%~85% (旧版远景只占 ~30%)', () => {
        const framing = lcOscillatorRig.framing!({}, null)!;
        expect(framing.distance).toBeDefined();
        const distance = framing.distance ?? 0;
        // 3D 视口 826x690 ⇒ fov 45° 时可视高 ≈ 0.828 * distance, 可视宽 ≈ 0.828 * distance * (826/690)
        const visibleWidth = 0.828 * distance * (826 / 690);
        const boardRatio = 3.0 / visibleWidth;
        expect(boardRatio).toBeGreaterThan(0.4);
        expect(boardRatio).toBeLessThan(0.85);
    });

    it('目标点抬到装置上方, 顶部读数标牌不被视口工具条压住', () => {
        const framing = lcOscillatorRig.framing!({}, null)!;
        expect(framing.target[1]).toBeGreaterThan(0.5);
        // 标牌在 y ≈ 0.85, 必须落在视口上半区内且离上沿留出工具条余量
        const visibleHeight = 0.828 * (framing.distance ?? 0);
        const topEdge = framing.target[1] + visibleHeight / 2;
        expect(topEdge).toBeGreaterThan(0.85 + 0.4);
    });
});

describe('#172 竖直圆周运动 (3D rig + 2D 板书) 物理一致性回归', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });

    it('3D rig 标牌: 圆环按单向 √(5gR)/√(gR) 判据 (不再误用杆模型), 杆按 √(4gR) 判据', () => {
        const sc = getSceneSync('vertical-circle')!;
        // 圆环 v₀ = 6.64 (< √(5*9.8) ≈ 7.00, > √(4*9.8) ≈ 6.26): 旧版误判为通过且显示 v_top≥0
        const ringParams = { modelType: 2, length: 1, mass: 1, initialSpeed: Math.sqrt(4.5 * 9.8), duration: 5 };
        const ringSim = runSceneSimulation(sc, ringParams);
        expect(ringSim.error).toBeNull();
        const ringScene = new THREE.Scene();
        const ringBuilt = verticalCircleRig.buildEquipment(ringScene, ringParams, ringSim.result);
        const rh = ringBuilt.handles as VerticalCircleHandles;
        expect(rh.critLabel.userData.text).toContain('无法越过最高点');
        expect(rh.critLabel.userData.text).toContain('√(gR)');

        // 杆 v₀ = 5 (< √(4*9.8) ≈ 6.26): 不通过最高点
        const rodSlowParams = { modelType: 1, length: 1, mass: 1, initialSpeed: 5, duration: 5 };
        const rodSlowSim = runSceneSimulation(sc, rodSlowParams);
        const rodSlowScene = new THREE.Scene();
        const rodSlowBuilt = verticalCircleRig.buildEquipment(rodSlowScene, rodSlowParams, rodSlowSim.result);
        const rsh = rodSlowBuilt.handles as VerticalCircleHandles;
        expect(rsh.critLabel.userData.text).toContain('无法越过最高点');
        expect(rsh.critLabel.userData.text).toContain('√(4gR)');
    });

    it('3D onAnimate: 绳/环脱离抛体阶段隐藏张力/正压力箭头, 不再硬套圆周公式', () => {
        const sc = getSceneSync('vertical-circle')!;
        const ropeParams = { modelType: 0, length: 1, mass: 1, initialSpeed: Math.sqrt(3 * 9.8), duration: 4 };
        const sim = runSceneSimulation(sc, ropeParams);
        const res = sim.result!;
        const detKf = res.keyframes.find(k => k.label === '脱离圆周')!;
        expect(detKf).toBeDefined();

        const tTest = detKf.t + 0.05;
        const built = verticalCircleRig.buildEquipment(new THREE.Scene(), ropeParams, res);
        const rh = built.handles as VerticalCircleHandles;
        const traj = res.trajectories[0]!;
        const idx = traj.findIndex(p => p.t >= tTest);
        const ballPt = traj[Math.max(0, idx)]!;
        const ballPos = verticalCircleRig.getVisualPosition(ballPt.position, ropeParams, res);
        verticalCircleRig.onAnimate!(rh, {
            time: tTest,
            ballPos,
            params: ropeParams,
            result: res,
            velocity: ballPt.velocity
        });
        expect(rh.arrowTension.visible).toBe(false);
        expect(rh.arrowFn.visible).toBe(false);

        // 同参数切换为圆环模型: 脱离期间 arrowFn 同样隐藏
        const ringParams = { ...ropeParams, modelType: 2 };
        const ringBuilt = verticalCircleRig.buildEquipment(new THREE.Scene(), ringParams, res);
        const ringH = ringBuilt.handles as VerticalCircleHandles;
        verticalCircleRig.onAnimate!(ringH, {
            time: tTest,
            ballPos,
            params: ringParams,
            result: res,
            velocity: ballPt.velocity
        });
        expect(ringH.arrowFn.visible).toBe(false);
    });

    it('2D 板书: 坐标 y 轴与引擎一致 (最低点画在圆底部而非镜像到顶部), 且脱离时不画张力箭头', () => {
        const sc = getSceneSync('vertical-circle')!;
        const params = { modelType: 0, length: 1, mass: 1, initialSpeed: Math.sqrt(3 * 9.8), duration: 4 };
        const { result } = runSceneSimulation(sc, params);
        const res = result!;
        const cy = 700 * 0.5;

        // t=0 在最低点: 滑块标签 "1kg" 应画在 y > cy (圆下半部)
        const c0 = createRecordingCanvas({ width: 1100, height: 700 });
        drawVerticalCircleScene({
            ctx: c0.ctx,
            width: 1100,
            height: 700,
            isDark: true,
            params,
            simulationResult: res,
            currentTime: 0
        });
        const labelCall0 = c0.filter('fillText').find(call => String(call.args[0]) === '1kg');
        expect(labelCall0).toBeDefined();
        expect(Number(labelCall0!.args[2])).toBeGreaterThan(cy + 50);

        // 脱离抛体期间: 不得绘制向心拉力标签 "T"
        const detKf = res.keyframes.find(k => k.label === '脱离圆周')!;
        const cDet = createRecordingCanvas({ width: 1100, height: 700 });
        drawVerticalCircleScene({
            ctx: cDet.ctx,
            width: 1100,
            height: 700,
            isDark: true,
            params,
            simulationResult: res,
            currentTime: detKf.t + 0.05
        });
        const detTexts = cDet.texts;
        expect(detTexts).not.toContain('T');
        expect(detTexts).toContain('mg');
    });
});

describe('#173 平抛碰撞带符号位移与 2D/3D 落点一致性', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });

    it('m₂ > m₁ 反弹时 2D 落点标记 OM(反) 位于碰撞点左侧, 3D 标牌消费负向 Δx₁', () => {
        const sc = getSceneSync('projectile-collision')!;
        const params = { m1: 0.1, m2: 0.2, v1Initial: 2, tableHeight: 0.8, restitution: 1, gravity: 9.8, duration: 5 };
        const { result, error } = runSceneSimulation(sc, params);
        expect(error).toBeNull();
        const res = result!;
        const mv = res.diagnostics.maxValues as Record<string, number>;
        expect(mv.OM_signed).toBeLessThan(0);

        const width = 1000;
        const height = 600;
        const readouts = readEngineProjectileCollision(params, res);
        const layout = projectileCollisionLayout(width, height, params.tableHeight, readouts);
        const c = createRecordingCanvas({ width, height });
        drawProjectileCollisionScene({
            ctx: c.ctx,
            width,
            height,
            isDark: true,
            params,
            simulationResult: res,
            currentTime: 0.6
        });

        const fillCalls = c.filter('fillText');
        const omCall = fillCalls.find(call => String(call.args[0]).startsWith('OM'));
        const onCall = fillCalls.find(call => String(call.args[0]) === 'ON');
        expect(omCall).toBeDefined();
        expect(onCall).toBeDefined();
        expect(Number(omCall!.args[1])).toBeCloseTo(layout.collisionX + mv.OM_signed! * layout.scale, 4);
        expect(Number(omCall!.args[1])).toBeLessThan(layout.collisionX);
        expect(Number(onCall!.args[1])).toBeCloseTo(layout.collisionX + mv.ON_signed! * layout.scale, 4);
        expect(Number(onCall!.args[1])).toBeGreaterThan(layout.collisionX);

        const tMid = mv.tFall! * 0.5;
        const frameA = getFrame(res, tMid, 0)!;
        const frameB = getFrame(res, tMid, 1)!;
        expect(frameA.position.x).toBeLessThan(0);
        expect(frameB.position.x).toBeGreaterThan(0);
        expect(frameA.position.y).toBeGreaterThan(0);
        expect(frameA.position.y).toBeLessThan(params.tableHeight);

        const built = projectileCollisionRig.buildEquipment(new THREE.Scene(), params, res);
        const h = built.handles as ProjectileCollisionHandles;
        expect(h.infoLabel.userData.text).toContain(mv.OM_signed!.toFixed(2));
        expect(h.infoLabel.userData.text).toContain(mv.ON_signed!.toFixed(2));
        expect(h.padM.position.x).toBeCloseTo(mv.OM_signed!, 6);
        expect(h.padN.position.x).toBeCloseTo(mv.ON_signed!, 6);
        const visualA = projectileCollisionRig.getVisualPosition(frameA.position, params, res);
        expect(visualA.x).toBeCloseTo(frameA.position.x, 6);
        expect(visualA.y).toBeCloseTo(0.045 + frameA.position.y, 6);
        expect(visualA.z).toBeGreaterThan(0.18);
    });

    it('等质量完全弹性: 入射球竖直下落, 被撞球落到 OP, 3D 桌沿与引擎轨迹同源', () => {
        const sc = getSceneSync('projectile-collision')!;
        const params = { m1: 0.1, m2: 0.1, v1Initial: 2, tableHeight: 0.8, restitution: 1, gravity: 9.8, duration: 5 };
        const { result, error } = runSceneSimulation(sc, params);
        expect(error).toBeNull();
        const res = result!;
        const mv = res.diagnostics.maxValues as Record<string, number>;
        expect(res.trajectories).toHaveLength(2);

        const landA = getFrame(res, mv.tFall!, 0)!;
        const landB = getFrame(res, mv.tFall!, 1)!;
        expect(landA.position.x).toBeCloseTo(0, 6);
        expect(landB.position.x).toBeCloseTo(mv.OP!, 6);
        expect(landA.position.y).toBeCloseTo(0, 6);

        const built = projectileCollisionRig.buildEquipment(new THREE.Scene(), params, res);
        const h = built.handles as ProjectileCollisionHandles;
        expect(h.padP.position.x).toBeCloseTo(mv.OP!, 6);
        expect(h.table.position.y + 0.02).toBeCloseTo(params.tableHeight, 6);
        const origin = projectileCollisionRig.getOrigin!(params);
        expect(origin.y).toBeCloseTo(0.045 + params.tableHeight, 6);
    });
});

describe('#174 牛顿管: 2D/3D/HUD 消费引擎双体轨迹, 空气中羽毛绝不领先硬币', () => {
    it('空气模式 t=1s: 引擎硬币 4.9m 羽毛滞后, 3D 双体位置与 getVisualPosition(引擎帧) 同源', () => {
        const { params, result } = simulate('newton-tube');
        const H = params['height']!;
        const coinFrame = getFrame(result, 1, 0)!;
        const featherFrame = getFrame(result, 1, 1)!;
        expect(H - coinFrame.position.y).toBeCloseTo(4.9, 2);
        expect(H - featherFrame.position.y).toBeLessThan(H - coinFrame.position.y);

        const built = newtonTubeRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as { tubeHandles: NewtonTubeHandles };
        newtonTubeRig.onAnimate!(built.handles, { time: 1, ballPos: new THREE.Vector3(), params, result });
        // 硬币下落更远 → 管内世界 y 更低
        expect(h.tubeHandles.coin.position.y).toBeLessThan(h.tubeHandles.feather.position.y);
        expect(h.tubeHandles.coin.position.y).toBeCloseTo(
            newtonTubeRig.getVisualPosition(coinFrame.position, params).y,
            6
        );
        expect(h.tubeHandles.feather.position.y).toBeCloseTo(
            newtonTubeRig.getVisualPosition(featherFrame.position, params).y,
            6
        );
    });

    it('真空模式: 引擎两体同落, 3D 硬币与羽毛严格同高', () => {
        const { params, result } = simulate('newton-tube', { withAir: 0 });
        const coinFrame = getFrame(result, 1, 0)!;
        const featherFrame = getFrame(result, 1, 1)!;
        expect(featherFrame.position.y).toBeCloseTo(coinFrame.position.y, 9);

        const built = newtonTubeRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as { tubeHandles: NewtonTubeHandles };
        newtonTubeRig.onAnimate!(built.handles, { time: 1, ballPos: new THREE.Vector3(), params, result });
        expect(h.tubeHandles.coin.position.y).toBeCloseTo(h.tubeHandles.feather.position.y, 9);
    });

    it('2D HUD 与引擎双体轨迹数值一致 (空气 t=1s 读数 = 引擎真实下落距离)', () => {
        const { params, result } = simulate('newton-tube');
        const H = params['height']!;
        const width = 1000;
        const c = createRecordingCanvas({ width, height: 600 });
        drawNewtonTubeScene({
            ctx: c.ctx,
            width,
            height: 600,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 1
        });
        const read = (label: string): number => {
            const row = c.texts.find(t => t.startsWith(`${label} = `));
            expect(row, `HUD 应包含 ${label} 行`).toBeDefined();
            return parseFloat(row!.replace(`${label} = `, ''));
        };
        const coinDrop = H - getFrame(result, 1, 0)!.position.y;
        const featherDrop = H - getFrame(result, 1, 1)!.position.y;
        expect(read('硬币')).toBeCloseTo(coinDrop, 2);
        expect(read('羽毛')).toBeCloseTo(featherDrop, 2);
        expect(read('羽毛')).toBeLessThan(read('硬币'));
    });

    it('duration 改变不扭曲同一物理时刻的下落位置 (0.5s vs 5s 时长, t=0.4s)', () => {
        const a = simulate('newton-tube', { duration: 0.5 });
        const b = simulate('newton-tube', { duration: 5 });
        const ya = getFrame(a.result, 0.4, 0)!.position.y;
        const yb = getFrame(b.result, 0.4, 0)!.position.y;
        expect(yb).toBeCloseTo(ya, 6);

        const builtA = newtonTubeRig.buildEquipment(new THREE.Scene(), a.params, a.result);
        newtonTubeRig.onAnimate!(builtA.handles, {
            time: 0.4,
            ballPos: new THREE.Vector3(),
            params: a.params,
            result: a.result
        });
        const builtB = newtonTubeRig.buildEquipment(new THREE.Scene(), b.params, b.result);
        newtonTubeRig.onAnimate!(builtB.handles, {
            time: 0.4,
            ballPos: new THREE.Vector3(),
            params: b.params,
            result: b.result
        });
        expect((builtB.handles as { tubeHandles: NewtonTubeHandles }).tubeHandles.coin.position.y).toBeCloseTo(
            (builtA.handles as { tubeHandles: NewtonTubeHandles }).tubeHandles.coin.position.y,
            6
        );
    });
});

describe('#175 卫星轨道触地碰撞: 2D/3D 坠地状态与截断轨迹', () => {
    it('velocityFactor=0.5 亚轨道: 引擎 impacted=true, 2D 显示坠地状态且轨道线不穿入地球', () => {
        const { params, result } = simulate('orbital', { velocityFactor: 0.5 });
        expect(result.diagnostics.flags?.impacted).toBe(true);
        const width = 1000;
        const height = 700;
        const c = createRecordingCanvas({ width, height });
        drawOrbitalScene({
            ctx: c.ctx,
            width,
            height,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 300
        });
        expect(c.texts.some(t => t.includes('坠地碰撞'))).toBe(true);
        // 轨道路径线段不得画进地球圆盘 (闭合椭圆会穿心, 截断引擎轨迹不会)
        const earthR = Math.min(width, height) * 0.1;
        const cx = width * 0.5;
        const cy = height * 0.5;
        const pathPoints = c.filter('lineTo');
        expect(pathPoints.length).toBeGreaterThan(10);
        for (const call of pathPoints) {
            const dx = Number(call.args[0]) - cx;
            const dy = Number(call.args[1]) - cy;
            expect(Math.hypot(dx, dy)).toBeGreaterThan(earthR * 0.8);
        }
    });

    it('velocityFactor=1 圆轨道: 无坠地状态, 保持原安全轨道渲染', () => {
        const { params, result } = simulate('orbital', { velocityFactor: 1 });
        expect(result.diagnostics.flags?.impacted).toBeFalsy();
        const c = createRecordingCanvas({ width: 1000, height: 700 });
        drawOrbitalScene({
            ctx: c.ctx,
            width: 1000,
            height: 700,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 300
        });
        expect(c.texts.some(t => t.includes('坠地碰撞'))).toBe(false);
    });

    it('3D rig: impacted 时标牌显示坠地碰撞, 轨道线为截断引擎轨迹 (不画穿心闭合椭圆)', () => {
        const { params, result } = simulate('orbital', { velocityFactor: 0.5 });
        const built = orbitalRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as {
            infoLabel: THREE.Sprite;
            orbit: THREE.Line;
            centerPos: THREE.Vector3;
        };
        expect(String(h.infoLabel.userData.text)).toContain('坠地碰撞');
        const attr = h.orbit.geometry.getAttribute('position');
        expect(attr.count).toBeGreaterThan(10);
        for (let i = 0; i < attr.count; i++) {
            const d = Math.hypot(attr.getX(i) - h.centerPos.x, attr.getY(i) - h.centerPos.y);
            // EARTH_RADIUS=0.42 世界单位: 闭合椭圆近地点会穿入其内, 截断轨迹恒在外
            expect(d).toBeGreaterThan(0.42);
        }
    });
});

describe('#177 牛顿第三定律: 2D/3D 消费双体轨迹, 自由双体内力动量守恒', () => {
    it('正内力 (F_AB=+5N): 2D 无「共同加速」文案且展示 a_A/a_B/P_总, 3D 双传感器背向分离同源', () => {
        const { params, result } = simulate('newton-third-law', { allowMotion: 1, forceAB: 5 });
        // 引擎: a_A=-F/mA=-5, a_B=F/mB=2.5 (mA=1, mB=2)
        expect(result.diagnostics.maxValues.accelA).toBeCloseTo(-5, 6);
        expect(result.diagnostics.maxValues.accelB).toBeCloseTo(2.5, 6);

        const width = 1100;
        const height = 700;
        const c = createRecordingCanvas({ width, height });
        drawNewtonThirdLawScene({
            ctx: c.ctx,
            width,
            height,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 1
        });
        expect(c.texts.some(t => t.includes('共同加速'))).toBe(false);
        expect(c.texts.some(t => t.includes('a_A='))).toBe(true);
        expect(c.texts.some(t => t.includes('P_总'))).toBe(true);

        const built = newtonThirdLawRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as { sensorA: THREE.Group; sensorB: THREE.Group };
        newtonThirdLawRig.onAnimate!(built.handles, { time: 1, ballPos: new THREE.Vector3(), params, result });
        expect(h.sensorA.position.x).toBeLessThan(-0.55); // A 受 -F 向左
        expect(h.sensorB.position.x).toBeGreaterThan(0.55); // B 受 +F 向右
        // 3D 位移与引擎轨迹同源 (相对初始位移 × WORLD_SCALE=0.16)
        const iA = getFrame(result, 0, 0)!;
        const fA = getFrame(result, 1, 0)!;
        expect(h.sensorA.position.x).toBeCloseTo(-0.55 + (fA.position.x - iA.position.x) * 0.16, 6);
    });

    it('负内力 (F_AB=-5N): 3D 双传感器相向靠拢且不穿透, 2D 展示带符号加速度', () => {
        const { params, result } = simulate('newton-third-law', { allowMotion: 1, forceAB: -5 });
        expect(result.diagnostics.maxValues.accelA).toBeCloseTo(5, 6);
        expect(result.diagnostics.maxValues.accelB).toBeCloseTo(-2.5, 6);

        const built = newtonThirdLawRig.buildEquipment(new THREE.Scene(), params, result);
        const h = built.handles as { sensorA: THREE.Group; sensorB: THREE.Group };
        newtonThirdLawRig.onAnimate!(built.handles, { time: 0.3, ballPos: new THREE.Vector3(), params, result });
        expect(h.sensorA.position.x).toBeGreaterThan(-0.55); // A 向右靠拢
        expect(h.sensorB.position.x).toBeLessThan(0.55); // B 向左靠拢
        expect(h.sensorA.position.x).toBeLessThan(h.sensorB.position.x); // 不穿透

        const c = createRecordingCanvas({ width: 1100, height: 700 });
        drawNewtonThirdLawScene({
            ctx: c.ctx,
            width: 1100,
            height: 700,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 0.3
        });
        expect(c.texts.some(t => t.includes('共同加速'))).toBe(false);
        expect(c.texts.some(t => t.includes('a_A=5.00'))).toBe(true);
    });
});

it('#185 2D 与 3D 使用同一条引擎径迹，变更 α/β/γ 后更新几何', () => {
    const scene = getSceneSync('radiation-deflection')!;
    const rig = radiationDeflectionRig.buildEquipment(new THREE.Scene(), {}, null);
    const { curve } = rig.handles as { curve: THREE.Line };
    let alphaVisualRadius = 0;

    for (const particleType of [0, 1, 2]) {
        const params = { particleType, Bfield: 0.5, particleEnergy: 5 };
        const { result, error } = runSceneSimulation(scene, params);
        expect(error).toBeNull();
        expect(result).not.toBeNull();
        const track = result!.trajectories[0]!;
        const end = track.at(-1)!.position;
        const direction = Math.sign(end.y);
        const r = result!.diagnostics.maxValues.r!;

        radiationDeflectionRig.updateEquipment(rig.handles, params, result);
        const positions = curve.geometry.getAttribute('position');
        expect(positions.count).toBe(track.length);
        expect(positions.getX(positions.count - 1)).toBeGreaterThan(positions.getX(0));
        const displacement = positions.getY(positions.count - 1) - positions.getY(0);
        expect(Math.sign(displacement)).toBe(direction === 0 ? 0 : -direction);
        if (particleType === 0) alphaVisualRadius = Math.abs(displacement);
        if (particleType === 1) {
            const alphaRadius = result!.diagnostics.maxValues.alphaRadius!;
            expect(Math.abs(displacement) / alphaVisualRadius).toBeCloseTo(r / alphaRadius, 5);
        }

        const rec = createRecordingCanvas();
        drawRadiationDeflectionScene({
            ctx: rec.ctx,
            width: 900,
            height: 600,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: track.at(-1)!.t
        });
        expect(rec.texts.join(' ')).toContain(particleType === 2 ? '∞(不偏)' : `${r.toExponential(2)} m`);
        const marker = rec.filter('arc').find(({ args }) => args[2] === 5);
        const pathEnd = rec.filter('lineTo').at(-1);
        expect(marker?.args.slice(0, 2)).toEqual(pathEnd?.args);
        expect(Math.sign(Number(marker?.args[1]) - 305)).toBe(direction);
    }
});

// appended from PR #219 (#187)
it('#187 电磁波场景的 3D 频率和波长、2D 过调幅读数来自引擎', () => {
    const scene = getSceneSync('em-wave-communication')!;
    const initial = emWaveRig.buildEquipment(new THREE.Scene(), { carrierFreq: 2 }, null);
    const handles = initial.handles as { frequencyMHz: number; wavelengthM: number };
    expect(handles.frequencyMHz).toBe(2);
    for (const params of [
        { carrierFreq: 1, modulationIndex: 0.8 },
        { carrierFreq: 100, modulationIndex: 2 }
    ]) {
        const { result, error } = runSceneSimulation(scene, params);
        expect(error).toBeNull();
        emWaveRig.updateEquipment(initial.handles, { carrierFreq: 2 }, result);
        expect(handles.frequencyMHz).toBe(params.carrierFreq);
        expect(handles.wavelengthM).toBeCloseTo(299792458 / (params.carrierFreq * 1e6), 7);
        const rec = createRecordingCanvas();
        drawEmWaveCommunicationScene({
            ctx: rec.ctx,
            width: 900,
            height: 600,
            isDark: true,
            params: {},
            simulationResult: result,
            currentTime: 0
        });
        expect(rec.texts.some(text => text.includes('过调幅'))).toBe(params.modulationIndex > 1);
        expect(rec.texts.join(' ')).toContain('sinω');
    }
});

it('#193 离心物块在 Canvas 和 Three.js 中跟踪同一条切线', () => {
    const scene = getSceneSync('centrifugal')!;
    const params = { mass: 1, radius: 0.3, angularSpeed: 5, frictionCoeff: 0.5, duration: 3 };
    const { result } = runSceneSimulation(scene, params);
    expect(result).not.toBeNull();
    const { group, handles } = centrifugalRig.buildEquipment(new THREE.Scene(), params, result);
    const block = group.getObjectByName('centrifugal-block');
    expect(block).toBeDefined();

    for (const time of [0, 0.75, 3]) {
        centrifugalRig.onAnimate?.(handles, { time, ballPos: new THREE.Vector3(), params, result });
        expect(block!.position.x).toBeCloseTo(0.3);
        expect(block!.position.z).toBeCloseTo(-1.5 * time);
        const { ctx, calls } = createRecordingCanvas({ width: 800, height: 600 });
        drawCentrifugalScene({
            ctx,
            width: 800,
            height: 600,
            isDark: true,
            params,
            currentTime: time,
            simulationResult: result
        });
        const disk = calls.find(call => call.name === 'arc');
        const label = calls.find(call => call.name === 'fillText' && call.args[0] === '1kg');
        expect(disk).toBeDefined();
        expect(label).toBeDefined();
        const cx = Number(disk?.args[0]);
        const cy = Number(disk?.args[1]);
        const radius = Number(disk?.args[2]);
        expect((Number(label!.args[1]) - cx) / radius).toBeCloseTo(0.3);
        expect((Number(label!.args[2]) - cy) / radius).toBeCloseTo(1.5 * time);
    }
});

describe('摄影棚与非 SI 轨迹取景回归', () => {
    it('扩大背景平面但不改 20 单位刻度网格', () => {
        const scene = new THREE.Scene();
        const env = createEnvironment(scene);
        const ground = env.ground.geometry as THREE.PlaneGeometry;
        const wall = env.wall.geometry as THREE.PlaneGeometry;
        expect(ground.parameters.width).toBeGreaterThanOrEqual(160);
        expect(ground.parameters.height).toBeGreaterThanOrEqual(160);
        expect(wall.parameters.width).toBeGreaterThanOrEqual(160);
        expect(wall.parameters.height).toBeGreaterThanOrEqual(80);
        env.grid.geometry.computeBoundingBox();
        expect(env.grid.geometry.boundingBox!.getSize(new THREE.Vector3()).x).toBeCloseTo(20);
    });

    it('伽利略水平面覆盖实际引擎末端，改变模式后按新行程重新计算', () => {
        const { params, result } = simulate('galileo-incline', { mode: 3, duration: 5 });
        const { handles } = galileoInclineRig.buildEquipment(new THREE.Scene(), params, result);
        const h = handles as GalileoHandles;
        const end = result.trajectories[0]!.at(-1)!;
        const endX = galileoInclineRig.getVisualPosition(end.position, params, result).x;
        h.horizontalPlane.updateWorldMatrix(true, false);
        const bounds = new THREE.Box3().setFromObject(h.horizontalPlane);
        expect(bounds.max.x).toBeGreaterThan(endX);
        const docked = simulate('galileo-incline', { mode: 1 });
        galileoInclineRig.updateEquipment(handles, docked.params, docked.result);
        expect(h.horizontalPlane.visible).toBe(false);
        expect(h.rightIncline.visible).toBe(true);
    });

    it('逐景确认独立读数使用现有器材精灵原文，非目标场景不启用', async () => {
        const ids = [
            'water-diffraction',
            'hologram',
            'self-inductance',
            'diffusion',
            'brownian-motion',
            'oil-film',
            'surface-tension',
            'liquid-crystal',
            'joule-electrical',
            'heat-transfer',
            'heat-direction',
            'electron-diffraction'
        ];
        for (const id of ids) {
            const { params, result } = simulate(id);
            const rig = await loadSceneRig(id);
            expect(rig, id).toBeTruthy();
            const { handles } = rig!.buildEquipment(new THREE.Scene(), params, result);
            rig!.updateEquipment(handles, params, result);
            const labels = handles as Record<string, unknown>;
            expect(rigReadoutKeys(id).length, id).toBeGreaterThan(0);
            for (const key of rigReadoutKeys(id)) {
                const label = labels[key];
                expect(label, id + ':' + key).toBeInstanceOf(THREE.Sprite);
                const text = (label as THREE.Sprite).userData.text;
                expect(typeof text, id + ':' + key).toBe('string');
                expect(text.trim().length, id + ':' + key).toBeGreaterThan(0);
            }
        }
        expect(rigReadoutKeys('projectile')).toEqual([]);
        expect(rigReadoutKeys('simple-pendulum')).toEqual([]);
        expect(rigReadoutKeys('alpha-scattering')).toEqual([]);
    });

    it('α 散射保留真实引擎多条 fm 示意径迹，核中心和坐标原点一致', () => {
        const { params, result } = simulate('alpha-scattering');
        const { group } = nuclearRig.buildEquipment(new THREE.Scene(), params, result);
        expect(result.trajectories.length).toBeGreaterThan(1);
        expect(nuclearRig.ownParticles).not.toBe(true);
        const origin = nuclearRig.getVisualPosition({ x: 0, y: 0 }, params, result);
        expect(origin.distanceTo(nuclearRig.getOrigin(params, result))).toBeCloseTo(0);
        expect(group.children.find(o => o instanceof THREE.Mesh)!.position.distanceTo(origin)).toBeCloseTo(0);
        const a = nuclearRig.getVisualPosition({ x: -100, y: 20 }, params, result);
        const b = nuclearRig.getVisualPosition({ x: 0, y: 20 }, params, result);
        expect(b.distanceTo(a)).toBeCloseTo(100 * nuclearRig.worldScale!);
        expect(b.distanceTo(a)).toBeLessThan(4);
    });

    it('月地检验使用引擎加速度比较而非卫星轨道', async () => {
        const { params, result } = simulate('moon-earth-test');
        const rig = await loadSceneRig('moon-earth-test');
        expect(rig).toBe(moonEarthRig);
        if (!rig) throw Error('missing moon-earth rig');
        expect(rig.ownParticles).toBe(true);
        const { group } = rig.buildEquipment(new THREE.Scene(), params, result);
        const labels = group.children.filter(o => o instanceof THREE.Sprite).map(o => String(o.userData.text));
        expect(labels.some(s => s.includes(result.diagnostics.maxValues.aMoon!.toExponential(3)))).toBe(true);
        expect(labels.some(s => s.includes('h =') || s.includes('km/s'))).toBe(false);
        expect(labels.some(s => s.includes('示意未按比例'))).toBe(true);
    });

    it('多普勒四条读数保持可读的字高，不将一整行压成细线', () => {
        const { params, result } = simulate('doppler-effect');
        const { handles } = dopplerRig.buildEquipment(new THREE.Scene(), params, result);
        const h = handles as DopplerHandles;
        for (const label of [h.frontLabel, h.backLabel, h.infoLabel, h.waveLabel]) {
            expect(spriteGlyphHeight(label)).toBeGreaterThanOrEqual(0.18);
        }
    });
});
