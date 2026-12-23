import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getSceneSync, loadAllScenes } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { electroscopeRig } from '../../src/components/simulation3d/rigs/electroscopeRig';
import { drawElectrostaticShieldingScene } from '../../src/rendering/electrostaticFieldScenes';
import { createRecordingCanvas } from '../utils/canvasMock';

interface ShieldingHandlesView {
    foilL: THREE.Mesh;
    foilR: THREE.Mesh;
    chargedRod: THREE.Group;
    faradayCage: THREE.Mesh;
    groundWireGroup: THREE.Group;
    cavityChargeOrb: THREE.Mesh;
    extFieldGroup: THREE.Group;
    shieldingState?: {
        externalField: number;
        cavityCharge: number;
        isGrounded: boolean;
        thetaDeg: number;
        qInnerMuC: number;
        qOuterMuC: number;
    };
}

function measureOpeningDeg(h: { foilL: THREE.Mesh; foilR: THREE.Mesh }): number {
    const down = new THREE.Vector3(0, -1, 0);
    const left = down.clone().applyQuaternion(h.foilL.quaternion);
    const right = down.clone().applyQuaternion(h.foilR.quaternion);
    return (left.angleTo(right) * 180) / Math.PI;
}

describe('#198 electrostatic-shielding: 3D electroscopeRig 与 2D 引擎真源联动', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });
    it('默认参数下展示接地法拉第笼与外部电场，箔片闭合且三项控件各自联动', () => {
        const sc = getSceneSync('electrostatic-shielding')!;
        expect(sc).toBeDefined();

        const threeScene = new THREE.Scene();
        const defaultParams = { externalField: 500, cavityCharge: 0, isGrounded: 1, duration: 5 };
        const defaultSim = runSceneSimulation(sc, defaultParams);
        expect(defaultSim.error).toBeNull();

        const built = electroscopeRig.buildEquipment(threeScene, defaultParams, defaultSim.result);
        const h = built.handles as ShieldingHandlesView;

        // 1. 默认接地、E=500、q_腔=0
        expect(h.faradayCage.visible).toBe(true);
        expect(h.chargedRod.visible).toBe(false);
        expect(h.groundWireGroup.visible).toBe(true);
        expect(h.extFieldGroup.visible).toBe(true);
        expect(h.cavityChargeOrb.visible).toBe(false);
        expect(h.shieldingState?.thetaDeg).toBe(0);
        expect(measureOpeningDeg(h)).toBeCloseTo(0, 5);

        // 2. 切换为未接地 (isGrounded = 0)：接地线隐藏，箔片按引擎 thetaEffective 张开
        const ungroundedParams = { externalField: 500, cavityCharge: 0, isGrounded: 0, duration: 5 };
        const ungroundedSim = runSceneSimulation(sc, ungroundedParams);
        expect(ungroundedSim.error).toBeNull();
        electroscopeRig.updateEquipment(h, ungroundedParams, ungroundedSim.result);

        const mvUngrounded = ungroundedSim.result!.diagnostics.maxValues as Record<string, number>;
        const thetaUngrounded = mvUngrounded.thetaEffective ?? -1;
        expect(h.groundWireGroup.visible).toBe(false);
        expect(h.shieldingState?.isGrounded).toBe(false);
        expect(h.shieldingState?.thetaDeg).toBeCloseTo(thetaUngrounded, 6);
        expect(h.shieldingState!.thetaDeg).toBeGreaterThan(30);
        expect(measureOpeningDeg(h)).toBeCloseTo(thetaUngrounded, 5);

        // 3. 改变 externalField (500 → 900 → 0)：外电场箭头缩放/显隐，未接地张角同步变化
        const highEParams = { externalField: 900, cavityCharge: 0, isGrounded: 0, duration: 5 };
        const highESim = runSceneSimulation(sc, highEParams);
        const prevScaleX = h.extFieldGroup.scale.x;
        const prevTheta = h.shieldingState!.thetaDeg;
        electroscopeRig.updateEquipment(h, highEParams, highESim.result);
        expect(h.extFieldGroup.scale.x).toBeGreaterThan(prevScaleX);
        expect(h.shieldingState!.thetaDeg).toBeGreaterThan(prevTheta);

        const zeroEParams = { externalField: 0, cavityCharge: 0, isGrounded: 0, duration: 5 };
        const zeroESim = runSceneSimulation(sc, zeroEParams);
        electroscopeRig.updateEquipment(h, zeroEParams, zeroESim.result);
        expect(h.extFieldGroup.visible).toBe(false);
        expect(h.shieldingState?.thetaDeg).toBe(0);
        expect(measureOpeningDeg(h)).toBeCloseTo(0, 5);

        // 4. 改变 cavityCharge (0 → 5 μC)：腔内电荷球显隐，未接地增大外壁电荷与张角，接地则对外完全屏蔽
        const cavUngroundedParams = { externalField: 500, cavityCharge: 5, isGrounded: 0, duration: 5 };
        const cavUngroundedSim = runSceneSimulation(sc, cavUngroundedParams);
        electroscopeRig.updateEquipment(h, cavUngroundedParams, cavUngroundedSim.result);
        expect(h.cavityChargeOrb.visible).toBe(true);
        expect(h.shieldingState?.qInnerMuC).toBeCloseTo(-5, 6);
        expect(h.shieldingState?.qOuterMuC).toBeCloseTo(5, 6);
        expect(h.shieldingState!.thetaDeg).toBeGreaterThan(thetaUngrounded);

        const cavGroundedParams = { externalField: 500, cavityCharge: 5, isGrounded: 1, duration: 5 };
        const cavGroundedSim = runSceneSimulation(sc, cavGroundedParams);
        electroscopeRig.updateEquipment(h, cavGroundedParams, cavGroundedSim.result);
        expect(h.cavityChargeOrb.visible).toBe(true);
        expect(h.groundWireGroup.visible).toBe(true);
        expect(h.extFieldGroup.visible).toBe(true);
        expect(h.shieldingState?.qOuterMuC).toBe(0);
        expect(h.shieldingState?.thetaDeg).toBe(0);
        expect(measureOpeningDeg(h)).toBeCloseTo(0, 5);

        // 5. onAnimate 在屏蔽模式下保持与引擎一致的稳定张角
        electroscopeRig.updateEquipment(h, cavUngroundedParams, cavUngroundedSim.result);
        const expectedDeg = h.shieldingState!.thetaDeg;
        for (const t of [0, 0.5, 2.0]) {
            electroscopeRig.onAnimate?.(h, {
                time: t,
                ballPos: new THREE.Vector3(),
                params: cavUngroundedParams,
                result: cavUngroundedSim.result
            });
            expect(measureOpeningDeg(h)).toBeCloseTo(expectedDeg, 5);
        }
    });

    it('2D 静电屏蔽画布消费引擎结果并区分金属壁与空腔', () => {
        const sc = getSceneSync('electrostatic-shielding')!;
        const params = { externalField: 500, cavityCharge: 5, isGrounded: 0, duration: 5 };
        const sim = runSceneSimulation(sc, params);
        expect(sim.error).toBeNull();

        const rec = createRecordingCanvas();
        drawElectrostaticShieldingScene({
            ctx: rec.ctx,
            width: 800,
            height: 520,
            isDark: false,
            params,
            currentTime: 0,
            simulationResult: sim.result
        });

        const texts = rec
            .filter('fillText')
            .map(c => String(c.args[0] ?? ''))
            .join(' | ');
        expect(texts).toContain('金属壁 E=0');
        expect(texts).toContain('空腔 E≠0');
        expect(texts).toContain('5.0 μC');
        expect(texts).toContain('70.0°');
    });
});
