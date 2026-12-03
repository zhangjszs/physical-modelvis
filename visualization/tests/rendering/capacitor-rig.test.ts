import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getSceneSync, loadAllScenes } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { capacitorRig } from '../../src/components/simulation3d/rigs/capacitorRig';

interface CapacitorHandlesView {
    plateFixed: THREE.Mesh;
    plateMoving: THREE.Group;
    dielectricSlab: THREE.Mesh;
    meterNeedle: THREE.Mesh;
    distanceMm: number;
    areaM2: number;
    areaCm2: number;
    dielectricConstant: number;
    capacitanceF: number;
}

describe('#200 capacitorRig: area(m²→cm²)、epsilonR 介质板显隐与引擎电容对齐', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });

    it('默认参数 (area=0.01 m², distance=1 mm, epsilonR=3) 正确换算为 100 cm² 且介质板可见、电容与引擎同源', () => {
        const sc = getSceneSync('parallel-plate-capacitor')!;
        expect(sc).toBeDefined();

        const defaultParams = { area: 0.01, distance: 1, epsilonR: 3, duration: 5 };
        const sim = runSceneSimulation(sc, defaultParams);
        expect(sim.error).toBeNull();
        const engineC = (sim.result!.diagnostics.maxValues as Record<string, number>).baseCapacitance ?? 0;
        expect(engineC).toBeGreaterThan(2e-10);

        const threeScene = new THREE.Scene();
        const built = capacitorRig.buildEquipment(threeScene, defaultParams, sim.result);
        const h = built.handles as CapacitorHandlesView;

        expect(h.areaM2).toBeCloseTo(0.01, 6);
        expect(h.areaCm2).toBeCloseTo(100, 4);
        expect(h.distanceMm).toBeCloseTo(1, 6);
        expect(h.dielectricConstant).toBeCloseTo(3, 6);
        expect(h.capacitanceF).toBeCloseTo(engineC, 15);
        expect(h.dielectricSlab.visible).toBe(true);

        const posD1 = h.plateMoving.position.x;
        const scaleS1 = h.plateFixed.scale.y;
        const needleC3 = h.meterNeedle.rotation.z;

        // 1. 将 epsilonR 改为 1（空气）：介质板隐藏，电容减小，静电计偏转角绝对值增大
        const airParams = { area: 0.01, distance: 1, epsilonR: 1, duration: 5 };
        const airSim = runSceneSimulation(sc, airParams);
        capacitorRig.updateEquipment(h, airParams, airSim.result);
        expect(h.dielectricConstant).toBeCloseTo(1, 6);
        expect(h.dielectricSlab.visible).toBe(false);
        expect(h.capacitanceF).toBeCloseTo(engineC / 3, 15);
        expect(Math.abs(h.meterNeedle.rotation.z)).toBeGreaterThan(Math.abs(needleC3));

        // 2. 改变 distance (1 → 8 mm) 与 area (0.01 → 0.04 m²)：极板位置与尺寸联动
        const bigParams = { area: 0.04, distance: 8, epsilonR: 5, duration: 5 };
        const bigSim = runSceneSimulation(sc, bigParams);
        capacitorRig.updateEquipment(h, bigParams, bigSim.result);
        expect(h.areaCm2).toBeCloseTo(400, 4);
        expect(h.distanceMm).toBeCloseTo(8, 6);
        expect(h.dielectricSlab.visible).toBe(true);
        expect(h.plateMoving.position.x).toBeGreaterThan(posD1);
        expect(h.plateFixed.scale.y).toBeGreaterThan(scaleS1);

        // 3. 无仿真结果兜底也正确区分 area (m²) 与旧别名 S (cm²)
        capacitorRig.updateEquipment(h, { area: 0.02, distance: 2, epsilonR: 4 }, null);
        expect(h.areaCm2).toBeCloseTo(200, 4);
        expect(h.dielectricSlab.visible).toBe(true);

        capacitorRig.updateEquipment(h, { S: 150, d: 2, dielectric: 1 }, null);
        expect(h.areaCm2).toBeCloseTo(150, 4);
        expect(h.dielectricSlab.visible).toBe(false);
    });
});
