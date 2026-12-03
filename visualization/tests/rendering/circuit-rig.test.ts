import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getSceneSync, loadAllScenes } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { circuitRig } from '../../src/components/simulation3d/rigs/circuitRig';
import { getPlaybackDuration } from '../../src/utils/frameUtils';

interface CircuitHandlesView {
    emf: number;
    internalR: number;
    loadR: number;
    currentI: number;
    voltageU: number;
    sliderMesh: THREE.Mesh;
}

describe('#199 circuitRig: circuit / load-voltage / bulb-vi 阻值、内阻与扫阻动画联动', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });

    it('circuit 场景消费串并联等效电阻 R_eq，改动 r1/r2/r2conn/r3 实时联动滑阻与电表', () => {
        const sc = getSceneSync('circuit')!;
        expect(sc).toBeDefined();

        const seriesParams = { emf: 12, r: 1, r1: 10, r2: 10, r2conn: 1, r3: 20, r3conn: 1 };
        const seriesSim = runSceneSimulation(sc, seriesParams);
        expect(seriesSim.error).toBeNull();

        const threeScene = new THREE.Scene();
        const built = circuitRig.buildEquipment(threeScene, seriesParams, seriesSim.result);
        const h = built.handles as CircuitHandlesView;

        // 默认串联 10 + 10 + 20 = 40 Ω，而非旧的固定 fallback 10 Ω
        expect(h.loadR).toBeCloseTo(40, 6);
        expect(h.internalR).toBeCloseTo(1, 6);
        expect(h.currentI).toBeCloseTo(12 / 41, 5);
        expect(h.voltageU).toBeCloseTo((12 * 40) / 41, 5);
        const sliderSeries = h.sliderMesh.position.x;

        // 将 r2 改为并联且 r3=0：10 || 10 = 5 Ω
        const parallelParams = { emf: 12, r: 1, r1: 10, r2: 10, r2conn: 0, r3: 0, r3conn: 1 };
        const parallelSim = runSceneSimulation(sc, parallelParams);
        expect(parallelSim.error).toBeNull();
        circuitRig.updateEquipment(h, parallelParams, parallelSim.result);

        expect(h.loadR).toBeCloseTo(5, 6);
        expect(h.currentI).toBeCloseTo(12 / 6, 5);
        expect(h.voltageU).toBeCloseTo(10, 5);
        expect(h.sliderMesh.position.x).toBeLessThan(sliderSeries);

        // 无仿真结果时兜底计算也应与引擎拓扑一致
        circuitRig.updateEquipment(h, parallelParams, null);
        expect(h.loadR).toBeCloseTo(5, 6);
        expect(h.currentI).toBeCloseTo(2, 5);
    });

    it('load-voltage 场景读取 internalResistance 与扫阻区间，onAnimate 随时间对数扫描负载并联动 U/I', () => {
        const sc = getSceneSync('load-voltage')!;
        expect(sc).toBeDefined();

        const params = { emf: 12, internalResistance: 2, loadRMin: 1, loadRMax: 10, duration: 10 };
        const sim = runSceneSimulation(sc, params);
        expect(sim.error).toBeNull();

        const threeScene = new THREE.Scene();
        const built = circuitRig.buildEquipment(threeScene, params, sim.result);
        const h = built.handles as CircuitHandlesView;

        // 正确读取 internalResistance=2 Ω（而非旧的 1 Ω）与几何中点 R0=sqrt(1 * 10000)=100 Ω
        expect(h.internalR).toBeCloseTo(2, 6);
        expect(h.loadR).toBeCloseTo(100, 4);
        expect(h.voltageU).toBeCloseTo((12 * 100) / 102, 4);

        // 扫阻动画：t=0 → Rmin=1 Ω (U=4 V, I=4 A)；t=duration → Rmax=10000 Ω (U≈12 V, I≈0.0012 A)
        circuitRig.onAnimate?.(h, { time: 0, ballPos: new THREE.Vector3(), params, result: sim.result });
        const rStart = h.loadR;
        const uStart = h.voltageU;
        const iStart = h.currentI;
        const xStart = h.sliderMesh.position.x;

        expect(rStart).toBeCloseTo(1, 5);
        expect(uStart).toBeCloseTo(4, 2);
        expect(iStart).toBeCloseTo(4, 2);

        circuitRig.onAnimate?.(h, {
            time: params.duration / 2,
            ballPos: new THREE.Vector3(),
            params,
            result: sim.result
        });
        const rMid = h.loadR;
        const uMid = h.voltageU;
        const xMid = h.sliderMesh.position.x;
        expect(rMid).toBeCloseTo(100, 3);
        expect(uMid).toBeGreaterThan(uStart);
        expect(xMid).toBeGreaterThan(xStart);

        const playbackEnd = getPlaybackDuration(sim.result!.trajectories);
        circuitRig.onAnimate?.(h, { time: playbackEnd, ballPos: new THREE.Vector3(), params, result: sim.result });
        expect(h.loadR).toBeCloseTo(10000, 1);
        expect(playbackEnd).toBe(params.duration);
        expect(h.voltageU).toBeGreaterThan(uMid);
        expect(h.currentI).toBeLessThan(iStart);
        expect(h.sliderMesh.position.x).toBeGreaterThan(xMid);
    });

    it('bulb-vi 场景读取 R_bulb，拖动冷态电阻滑块同步更新 3D 滑头与电表读数', () => {
        const sc = getSceneSync('bulb-vi')!;
        expect(sc).toBeDefined();

        const p1 = { emf: 12, r: 1, R_bulb: 5, duration: 3 };
        const sim1 = runSceneSimulation(sc, p1);
        expect(sim1.error).toBeNull();

        const threeScene = new THREE.Scene();
        const built = circuitRig.buildEquipment(threeScene, p1, sim1.result);
        const h = built.handles as CircuitHandlesView;
        expect(h.loadR).toBeCloseTo(5, 6);
        expect(h.currentI).toBeCloseTo(2, 5);
        const x1 = h.sliderMesh.position.x;

        const p2 = { emf: 12, r: 1, R_bulb: 35, duration: 3 };
        const sim2 = runSceneSimulation(sc, p2);
        expect(sim2.error).toBeNull();
        circuitRig.updateEquipment(h, p2, sim2.result);

        expect(h.loadR).toBeCloseTo(35, 6);
        expect(h.currentI).toBeCloseTo(12 / 36, 5);
        expect(h.voltageU).toBeCloseTo((12 * 35) / 36, 5);
        expect(h.sliderMesh.position.x).toBeGreaterThan(x1);
    });
});
