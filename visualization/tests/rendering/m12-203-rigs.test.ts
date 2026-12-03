import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { chartsOf } from 'physics-core';
import { getSceneSync, loadAllScenes } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { interpSeries } from '../../src/rendering/renderingUtils';
import { fieldRig } from '../../src/components/simulation3d/rigs/fieldRig';
import { doublePendulumRig } from '../../src/components/simulation3d/rigs/doublePendulumRig';
import { slidingFrictionRig } from '../../src/components/simulation3d/rigs/slidingFrictionRig';
import { electronDiffractionRig } from '../../src/components/simulation3d/rigs/electronDiffractionRig';

describe('#203 四个 3D Rig / 引擎细节修复回归', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });

    it('hall-effect 3D fieldRig 消费 magneticField / chargeDensity / thickness 与引擎 U_H', () => {
        const sc = getSceneSync('hall-effect')!;
        expect(sc).toBeDefined();

        const p1 = { current: 2, magneticField: 0.5, chargeDensity: 1e22, thickness: 0.001, duration: 1 };
        const sim1 = runSceneSimulation(sc, p1);
        expect(sim1.error).toBeNull();
        const engineUh1 = (sim1.result!.diagnostics.maxValues as Record<string, number>).hallVoltage_mV ?? 0;

        const threeScene = new THREE.Scene();
        const built = fieldRig.buildEquipment(threeScene, p1, sim1.result);
        const h = built.handles as {
            hallSlab: THREE.Mesh;
            fieldArrows: THREE.ArrowHelper[];
            hallVoltage: number;
            hallState?: {
                currentA: number;
                magneticFieldT: number;
                chargeDensity: number;
                thicknessM: number;
                hallVoltageMv: number;
            };
        };

        expect(h.hallState).toBeDefined();
        expect(h.hallState!.magneticFieldT).toBeCloseTo(0.5, 6);
        expect(h.hallState!.thicknessM).toBeCloseTo(0.001, 6);
        expect(h.hallVoltage).toBeCloseTo(engineUh1, 4);
        const thick1 = h.hallSlab.scale.z;

        // 增倍厚度且降低磁场：U_H 减半再减半，薄片厚度缩放增大
        const p2 = { current: 2, magneticField: 0.25, chargeDensity: 2e22, thickness: 0.002, duration: 1 };
        const sim2 = runSceneSimulation(sc, p2);
        const engineUh2 = (sim2.result!.diagnostics.maxValues as Record<string, number>).hallVoltage_mV ?? 0;
        fieldRig.updateEquipment(h, p2, sim2.result);
        expect(h.hallVoltage).toBeCloseTo(engineUh2, 4);
        expect(Math.abs(h.hallVoltage)).toBeCloseTo(Math.abs(engineUh1) / 8, 4);
        expect(h.hallSlab.scale.z).toBeGreaterThan(thick1);

        // B=0 时磁场箭头隐藏，U_H=0
        const pZero = { current: 2, magneticField: 0, chargeDensity: 1e22, thickness: 0.001, duration: 1 };
        const simZero = runSceneSimulation(sc, pZero);
        fieldRig.updateEquipment(h, pZero, simZero.result);
        expect(h.fieldArrows.every(a => !a.visible)).toBe(true);
        expect(h.hallVoltage).toBeCloseTo(0, 6);
    });

    it('double-pendulum-sync 3D doublePendulumRig 读取 gravity 并从引擎图表驱动两摆角', () => {
        const sc = getSceneSync('double-pendulum-sync')!;
        expect(sc).toBeDefined();

        const params = { length1: 1.0, length2: 0.5, angle1: 12, angle2: 8, phaseDiff: 90, gravity: 16, duration: 10 };
        const sim = runSceneSimulation(sc, params);
        expect(sim.error).toBeNull();

        const threeScene = new THREE.Scene();
        const built = doublePendulumRig.buildEquipment(threeScene, params, sim.result);
        const h = built.handles as {
            pendGroup1: THREE.Group;
            pendGroup2: THREE.Group;
            g: number;
            T1: number;
            T2: number;
        };

        expect(h.g).toBeCloseTo(16, 6);
        const mv = sim.result!.diagnostics.maxValues as Record<string, number>;
        expect(h.T1).toBeCloseTo(mv.T1 ?? 0, 5);
        expect(h.T2).toBeCloseTo(mv.T2 ?? 0, 5);

        const tSample = 0.65;
        doublePendulumRig.onAnimate?.(h, { time: tSample, ballPos: new THREE.Vector3(), params, result: sim.result });
        const c = chartsOf(sim.result!, 'double-pendulum');
        const expectedRad1 = THREE.MathUtils.degToRad(interpSeries(c?.theta_t, tSample) ?? 0);
        const expectedRad2 = THREE.MathUtils.degToRad(interpSeries(c?.y_t, tSample) ?? 0);
        expect(h.pendGroup1.rotation.z).toBeCloseTo(expectedRad1, 5);
        expect(h.pendGroup2.rotation.z).toBeCloseTo(expectedRad2, 5);

        const fallback = doublePendulumRig.buildEquipment(new THREE.Scene(), params, null).handles as typeof h;
        const radians = THREE.MathUtils.degToRad;
        expect(fallback.pendGroup1.rotation.z).toBeCloseTo(radians(12), 5);
        expect(fallback.pendGroup2.rotation.z).toBeCloseTo(0, 5);
        doublePendulumRig.onAnimate?.(fallback, {
            time: tSample,
            ballPos: new THREE.Vector3(),
            params,
            result: null
        });
        expect(fallback.pendGroup1.rotation.z).toBeCloseTo(radians(12) * Math.cos(4 * tSample), 5);
        expect(fallback.pendGroup2.rotation.z).toBeCloseTo(
            radians(8) * Math.cos(Math.sqrt(32) * tSample + Math.PI / 2),
            5
        );
    });

    it('sliding-friction 3D slidingFrictionRig 加速模式对齐引擎 1.5f 且拉力箭头严格长于摩擦力箭头', () => {
        const sc = getSceneSync('sliding-friction')!;
        expect(sc).toBeDefined();

        const threeScene = new THREE.Scene();
        const uniformParams = { mu: 0.3, mass: 2, v0: 0.5, uniformMotion: 1, g: 9.8, duration: 4 };
        const uniformSim = runSceneSimulation(sc, uniformParams);
        expect(uniformSim.error).toBeNull();
        const built = slidingFrictionRig.buildEquipment(threeScene, uniformParams, uniformSim.result);
        const h = built.handles as { f: number; pullForce: number; lenPull: number; lenFriction: number };

        expect(h.pullForce).toBeCloseTo(h.f, 5);
        expect(h.lenPull).toBeCloseTo(h.lenFriction, 6);

        // 切换为加速模式 (uniformMotion = 0)：F_pull = 1.5 * f，且 lenPull / lenFriction === 1.5
        const accelParams = { mu: 0.3, mass: 2, v0: 0.5, uniformMotion: 0, g: 9.8, duration: 4 };
        const accelSim = runSceneSimulation(sc, accelParams);
        expect(accelSim.error).toBeNull();
        slidingFrictionRig.updateEquipment(h, accelParams, accelSim.result);

        expect(h.pullForce).toBeCloseTo(h.f * 1.5, 5);
        expect(h.lenPull).toBeGreaterThan(h.lenFriction);
        expect(h.lenPull / h.lenFriction).toBeCloseTo(1.5, 5);
    });

    it('electron-diffraction 3D electronDiffractionRig 消费引擎布拉格衍射环半径且随电压升高收缩', () => {
        const sc = getSceneSync('electron-diffraction')!;
        expect(sc).toBeDefined();

        const pLow = { accVoltage: 500, duration: 5 };
        const simLow = runSceneSimulation(sc, pLow);
        expect(simLow.error).toBeNull();

        const threeScene = new THREE.Scene();
        const built = electronDiffractionRig.buildEquipment(threeScene, pLow, simLow.result);
        const h = built.handles as {
            rings: THREE.Line[];
            lambdaNm: number;
            ringRadiiCm: number[];
        };

        const engineRingsLow = chartsOf(simLow.result!, 'electron-diffraction')?.y_t?.points.map(p => p.y) ?? [];
        expect(h.ringRadiiCm).toEqual(engineRingsLow);
        expect(h.rings[0]!.visible).toBe(true);
        const r0Low = (h.rings[0]!.geometry.getAttribute('position') as THREE.BufferAttribute).getY(0);

        const pHigh = { accVoltage: 20000, duration: 5 };
        const simHigh = runSceneSimulation(sc, pHigh);
        expect(simHigh.error).toBeNull();
        electronDiffractionRig.updateEquipment(h, pHigh, simHigh.result);

        const engineRingsHigh = chartsOf(simHigh.result!, 'electron-diffraction')?.y_t?.points.map(p => p.y) ?? [];
        expect(h.ringRadiiCm).toEqual(engineRingsHigh);
        expect(engineRingsHigh).toHaveLength(4);
        expect(h.rings.filter(ring => ring.visible)).toHaveLength(4);
        electronDiffractionRig.updateEquipment(h, pHigh, null);
        expect(h.rings.filter(ring => ring.visible)).toHaveLength(4);
        const r0High = (h.rings[0]!.geometry.getAttribute('position') as THREE.BufferAttribute).getY(0);
        expect(r0High).toBeLessThan(r0Low);
        expect(r0High).toBeGreaterThan(0);
    });
});
