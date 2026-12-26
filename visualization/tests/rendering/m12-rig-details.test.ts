import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { chartsOf } from 'physics-core';
import { getSceneSync, loadAllScenes } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { fieldRig } from '../../src/components/simulation3d/rigs/fieldRig';
import { doublePendulumRig } from '../../src/components/simulation3d/rigs/doublePendulumRig';
import { slidingFrictionRig } from '../../src/components/simulation3d/rigs/slidingFrictionRig';
import { electronDiffractionRig } from '../../src/components/simulation3d/rigs/electronDiffractionRig';
import { interpSeries } from '../../src/rendering/renderingUtils';

describe('#203 3D 实验台与电子衍射四项细节修复回归', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });

    it('1) hall-effect 在 fieldRig 中消费 magneticField / chargeDensity / thickness 与引擎 U_H', () => {
        const sc = getSceneSync('hall-effect')!;
        expect(sc).toBeDefined();

        const p1 = { current: 2, magneticField: 0.5, chargeDensity: 1e22, thickness: 0.001, duration: 1 };
        const sim1 = runSceneSimulation(sc, p1);
        expect(sim1.error).toBeNull();
        const engineUH1 = (sim1.result!.diagnostics.maxValues as Record<string, number>).hallVoltage_mV ?? 0;

        const threeScene = new THREE.Scene();
        const built = fieldRig.buildEquipment(threeScene, p1, sim1.result);
        const h = built.handles as {
            hallSlab: THREE.Mesh;
            Bz: number;
            hallVoltage: number;
            hallState?: {
                currentA: number;
                magneticFieldT: number;
                chargeDensity: number;
                thicknessM: number;
                hallVoltageMv: number;
            };
        };

        expect(h.Bz).toBeCloseTo(0.5, 6);
        expect(h.hallVoltage).toBeCloseTo(engineUH1, 4);
        expect(h.hallState?.thicknessM).toBeCloseTo(0.001, 6);
        const slabScale1 = h.hallSlab.scale.z;

        // 增厚元件并改变磁感应强度与载流子浓度：U_H 随引擎同比变化且薄片几何同步变厚
        const p2 = { current: 2, magneticField: 1.5, chargeDensity: 2e22, thickness: 0.004, duration: 1 };
        const sim2 = runSceneSimulation(sc, p2);
        const engineUH2 = (sim2.result!.diagnostics.maxValues as Record<string, number>).hallVoltage_mV ?? 0;
        fieldRig.updateEquipment(h, p2, sim2.result);

        expect(h.Bz).toBeCloseTo(1.5, 6);
        expect(h.hallState?.thicknessM).toBeCloseTo(0.004, 6);
        expect(h.hallState?.chargeDensity).toBeCloseTo(2e22, 0);
        expect(h.hallState?.hallVoltageMv).toBeCloseTo(engineUH2, 4);
        expect(h.hallVoltage).toBeCloseTo(engineUH2, 4);
        expect(h.hallSlab.scale.z).toBeGreaterThan(slabScale1);
    });

    it('2) double-pendulum-sync 在 doublePendulumRig 中读取 gravity 并消费引擎周期与角度序列', () => {
        const sc = getSceneSync('double-pendulum-sync')!;
        expect(sc).toBeDefined();

        const params = {
            length1: 1.0,
            length2: 0.5,
            angle1: 12,
            angle2: 8,
            phaseDiff: 90,
            gravity: 3.7,
            duration: 10
        };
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

        const mv = sim.result!.diagnostics.maxValues as Record<string, number>;
        expect(h.g).toBeCloseTo(3.7, 6);
        expect(h.T1).toBeCloseTo(mv.T1 ?? 0, 5);
        expect(h.T2).toBeCloseTo(mv.T2 ?? 0, 5);

        const tSample = 1.25;
        doublePendulumRig.onAnimate?.(h, {
            time: tSample,
            ballPos: new THREE.Vector3(),
            params,
            result: sim.result
        });
        const charts = chartsOf(sim.result!, 'double-pendulum');
        const expectedRad1 = ((interpSeries(charts?.theta_t, tSample) ?? 0) * Math.PI) / 180;
        const expectedRad2 = ((interpSeries(charts?.y_t, tSample) ?? 0) * Math.PI) / 180;
        expect(h.pendGroup1.rotation.z).toBeCloseTo(expectedRad1, 5);
        expect(h.pendGroup2.rotation.z).toBeCloseTo(expectedRad2, 5);
    });

    it('3) sliding-friction 在 slidingFrictionRig 中加速模式拉力为 1.5f 且拉力箭头按比例长于摩擦力箭头', () => {
        const sc = getSceneSync('sliding-friction')!;
        expect(sc).toBeDefined();

        const uniformParams = { mu: 0.3, mass: 2, g: 9.8, uniformMotion: 1, duration: 5 };
        const uniformSim = runSceneSimulation(sc, uniformParams);
        expect(uniformSim.error).toBeNull();

        const threeScene = new THREE.Scene();
        const built = slidingFrictionRig.buildEquipment(threeScene, uniformParams, uniformSim.result);
        const h = built.handles as {
            f: number;
            pullForce: number;
            lenPull: number;
            lenFriction: number;
        };

        expect(h.pullForce).toBeCloseTo(h.f, 5);
        expect(h.lenPull).toBeCloseTo(h.lenFriction, 5);

        const accelParams = { mu: 0.3, mass: 2, g: 9.8, uniformMotion: 0, duration: 5 };
        const accelSim = runSceneSimulation(sc, accelParams);
        expect(accelSim.error).toBeNull();
        slidingFrictionRig.updateEquipment(h, accelParams, accelSim.result);

        expect(h.pullForce).toBeCloseTo(h.f * 1.5, 5);
        expect(h.lenPull).toBeGreaterThan(h.lenFriction);
        expect(h.lenPull / h.lenFriction).toBeCloseTo(1.5, 4);

        // 无仿真结果兜底也保持 1.5f 比例
        slidingFrictionRig.updateEquipment(h, accelParams, null);
        expect(h.pullForce).toBeCloseTo(h.f * 1.5, 5);
        expect(h.lenPull / h.lenFriction).toBeCloseTo(1.5, 4);
    });

    it('4) electron-diffraction 3D rig 消费引擎衍射环半径，随电压变化且低压无环时安全隐藏', () => {
        const sc = getSceneSync('electron-diffraction')!;
        expect(sc).toBeDefined();

        const pHigh = { accVoltage: 10000, crystalLattice: 0.213, duration: 1 };
        const simHigh = runSceneSimulation(sc, pHigh);
        expect(simHigh.error).toBeNull();

        const threeScene = new THREE.Scene();
        const built = electronDiffractionRig.buildEquipment(threeScene, pHigh, simHigh.result);
        const h = built.handles as {
            rings: THREE.Line[];
            ringRadiiCm: number[];
            lambdaNm: number;
        };

        const engineRingsHigh = chartsOf(simHigh.result!, 'electron-diffraction')?.y_t?.points ?? [];
        expect(h.ringRadiiCm.length).toBe(engineRingsHigh.length);
        expect(h.ringRadiiCm[0]).toBeCloseTo(engineRingsHigh[0]!.y, 5);
        expect(h.rings[0]!.visible).toBe(true);
        const screen = built.group.children.find(
            o =>
                o instanceof THREE.Mesh &&
                o.geometry instanceof THREE.BoxGeometry &&
                o.geometry.parameters.width === 0.06
        ) as THREE.Mesh<THREE.BoxGeometry>;
        expect(screen).toBeDefined();
        expect(h.rings[0]!.position.x).toBeLessThan(screen.position.x - screen.geometry.parameters.width / 2);
        expect(electronDiffractionRig.framing!(pHigh, simHigh.result)!.position[0]).toBeLessThan(screen.position.x);

        const pLow = { accVoltage: 500, crystalLattice: 0.213, duration: 1 };
        const simLow = runSceneSimulation(sc, pLow);
        expect(simLow.error).toBeNull();
        electronDiffractionRig.updateEquipment(h, pLow, simLow.result);
        expect(h.ringRadiiCm[0]!).toBeGreaterThan(engineRingsHigh[0]!.y);

        // 极低压 (10V) 兜底无负半径且安全隐藏不可见前向环
        electronDiffractionRig.updateEquipment(h, { accVoltage: 10 }, null);
        expect(h.ringRadiiCm.length).toBe(0);
        expect(h.rings.every(r => !r.visible)).toBe(true);
    });
});
