import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getSceneSync, loadAllScenes } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { waveOpticsRig } from '../../src/components/simulation3d/rigs/waveOpticsRig';
import {
    waterDiffractionRig,
    type WaterDiffractionHandles
} from '../../src/components/simulation3d/rigs/waterDiffractionRig';
import { loadSceneRig } from '../../src/components/simulation3d/rigs';

interface WaveOpticsHandlesView {
    fringeGroup: THREE.Group;
    wavelength: number;
    slitWidth: number;
    distance: number;
    sceneType: string;
    gratingState?: {
        dUm: number;
        aUm: number;
        lambdaNm: number;
        visibleMaxOrder: number;
        firstOrderAngleDeg: number | null;
        dispersionMradPerNm: number | null;
        hasFirstOrder: boolean;
    };
    singleSlitState?: {
        aMm: number;
        lambdaNm: number;
        screenDistM: number;
        centralWidthMm: number;
        x1mm: number;
    };
}

describe('#202 waveOpticsRig 参数映射、光栅 μm 量纲与水波槽独立 3D Rig', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });

    it('single-slit 读取 screenDist / slitWidth 与引擎中央主极大宽度并联动条纹间距', () => {
        const sc = getSceneSync('single-slit')!;
        expect(sc).toBeDefined();

        const p1 = { slitWidth: 0.1, wavelength: 550, screenDist: 1.5, duration: 1 };
        const sim1 = runSceneSimulation(sc, p1);
        expect(sim1.error).toBeNull();

        const threeScene = new THREE.Scene();
        const built = waveOpticsRig.buildEquipment(threeScene, p1, sim1.result);
        const h = built.handles as WaveOpticsHandlesView;

        expect(h.sceneType).toBe('single-slit');
        expect(h.distance).toBeCloseTo(1.5, 6);
        expect(h.singleSlitState?.screenDistM).toBeCloseTo(1.5, 6);
        const yOrder1_near = (h.fringeGroup.children[8] as THREE.Mesh).position.y;

        // 增大屏距 screenDist (1.5 → 4.5 m)：距离与条纹间距同步增大
        const p2 = { slitWidth: 0.1, wavelength: 550, screenDist: 4.5, duration: 1 };
        const sim2 = runSceneSimulation(sc, p2);
        expect(sim2.error).toBeNull();
        waveOpticsRig.updateEquipment(h, p2, sim2.result);

        expect(h.distance).toBeCloseTo(4.5, 6);
        expect(h.singleSlitState?.centralWidthMm).toBeCloseTo(
            (sim2.result!.diagnostics.maxValues as Record<string, number>).centralWidthMm ?? 0,
            3
        );
        const yOrder1_far = (h.fringeGroup.children[8] as THREE.Mesh).position.y;
        expect(yOrder1_far).toBeGreaterThan(yOrder1_near);
    });

    it('diffraction-grating 读取 gratingConst(μm) 与 slitWidth(μm→mm)，对齐 #188 一级角/角色散与缺级', () => {
        const sc = getSceneSync('diffraction-grating')!;
        expect(sc).toBeDefined();

        // 默认 d=2 μm, a=1 μm, λ=550 nm → d/a=2 故 k=2 缺级，θ₁=arcsin(0.55/2)≈15.96°
        const pDefault = { gratingConst: 2, slitWidth: 1, wavelength: 550, orderMax: 4, slitCount: 500, duration: 1 };
        const simDefault = runSceneSimulation(sc, pDefault);
        expect(simDefault.error).toBeNull();
        const mvDefault = simDefault.result!.diagnostics.maxValues as Record<string, number>;

        const threeScene = new THREE.Scene();
        const built = waveOpticsRig.buildEquipment(threeScene, pDefault, simDefault.result);
        const h = built.handles as WaveOpticsHandlesView;

        expect(h.sceneType).toBe('diffraction-grating');
        expect(h.gratingState?.dUm).toBeCloseTo(2, 6);
        expect(h.gratingState?.aUm).toBeCloseTo(1, 6);
        expect(h.slitWidth).toBeCloseTo(0.002, 6); // 2 μm = 0.002 mm，不再放大 1000 倍
        expect(h.gratingState?.hasFirstOrder).toBe(true);
        expect(h.gratingState?.firstOrderAngleDeg).toBeCloseTo(mvDefault.firstOrderAngleDeg ?? 0, 4);
        expect(h.gratingState?.dispersionMradPerNm).toBeCloseTo(mvDefault.dispersionMradPerNm ?? 0, 4);

        // k=1 可见，k=2 因 d/a=2 缺级隐藏
        const centerIndex = Math.floor(h.fringeGroup.children.length / 2);
        const meshK1 = h.fringeGroup.children[centerIndex + 1] as THREE.Mesh;
        const meshK2 = h.fringeGroup.children[centerIndex + 2] as THREE.Mesh;
        expect(meshK1.visible).toBe(true);
        expect(meshK2.visible).toBe(false);
        const yK1_d2 = meshK1.position.y;

        // 增大光栅常数 d (2 → 4 μm)：一级角减小，谱线向中央靠拢
        const pWide = { gratingConst: 4, slitWidth: 1, wavelength: 550, orderMax: 4, slitCount: 500, duration: 1 };
        const simWide = runSceneSimulation(sc, pWide);
        waveOpticsRig.updateEquipment(h, pWide, simWide.result);
        expect(h.gratingState?.dUm).toBeCloseTo(4, 6);
        expect(meshK1.position.y).toBeLessThan(yK1_d2);

        // λ > d (700 nm > 0.6 μm)：无一级主极大，仅 0 级可见
        const pNoFirst = {
            gratingConst: 0.6,
            slitWidth: 0.3,
            wavelength: 700,
            orderMax: 4,
            slitCount: 500,
            duration: 1
        };
        const simNoFirst = runSceneSimulation(sc, pNoFirst);
        waveOpticsRig.updateEquipment(h, pNoFirst, simNoFirst.result);
        expect(h.gratingState?.hasFirstOrder).toBe(false);
        expect(h.fringeGroup.children[centerIndex]!.visible).toBe(true);
        expect(meshK1.visible).toBe(false);

        // 用户可选 10 级，屏幕两侧都不应丢失 8–10 级。
        const pMany = { ...pDefault, gratingConst: 10, slitWidth: 0.2, wavelength: 400, orderMax: 10 };
        const simMany = runSceneSimulation(sc, pMany);
        expect(simMany.error).toBeNull();
        waveOpticsRig.updateEquipment(h, pMany, simMany.result);
        expect(h.fringeGroup.children.filter(child => child.visible)).toHaveLength(21);

        // 引擎首帧未到时仍遵从级次上限和缺级约束。
        waveOpticsRig.updateEquipment(h, { ...pDefault, orderMax: 2 }, null);
        expect(h.fringeGroup.children.filter(child => child.visible)).toHaveLength(3);
        expect(meshK2.visible).toBe(false);
    });

    it('water-diffraction 路由至独立水波槽 3D Rig，采用厘米量纲并随 slitWidth / wavelength 联动', async () => {
        const rig = await loadSceneRig('water-diffraction');
        expect(rig).toBe(waterDiffractionRig);

        const sc = getSceneSync('water-diffraction')!;
        expect(sc).toBeDefined();

        const pNarrow = { wavelength: 4, slitWidth: 3, screenDist: 50, waveAmp: 1, duration: 1 };
        const simNarrow = runSceneSimulation(sc, pNarrow);
        expect(simNarrow.error).toBeNull();

        const threeScene = new THREE.Scene();
        const built = waterDiffractionRig.buildEquipment(threeScene, pNarrow, simNarrow.result);
        const h = built.handles as WaterDiffractionHandles;

        expect(h.readouts.wavelengthCm).toBeCloseTo(4, 6);
        expect(h.readouts.slitWidthCm).toBeCloseTo(3, 6);
        expect(h.readouts.ratio).toBeCloseTo(0.75, 4);
        const narrowGap = h.slitGapWorld;
        const narrowSpread = h.spreadAngleRad;

        // 增大缝宽 a (3 → 30 cm)：狭缝开口变宽，衍射发散角收窄
        const pWide = { wavelength: 4, slitWidth: 30, screenDist: 50, waveAmp: 1.5, duration: 1 };
        const simWide = runSceneSimulation(sc, pWide);
        expect(simWide.error).toBeNull();
        waterDiffractionRig.updateEquipment(h, pWide, simWide.result);

        expect(h.readouts.ratio).toBeCloseTo(7.5, 4);
        expect(h.slitGapWorld).toBeGreaterThan(narrowGap);
        expect(h.spreadAngleRad).toBeLessThan(narrowSpread);

        const firstProfileX = h.profileLine.position.x + h.profileLine.geometry.getAttribute('position').getX(0);
        const pFar = { ...pWide, screenDist: 150 };
        const simFar = runSceneSimulation(sc, pFar);
        expect(simFar.error).toBeNull();
        waterDiffractionRig.updateEquipment(h, pFar, simFar.result);
        const farProfileX = h.profileLine.position.x + h.profileLine.geometry.getAttribute('position').getX(0);
        expect(h.readouts.screenDistCm).toBeCloseTo(150, 6);
        expect(farProfileX).toBeGreaterThan(firstProfileX);

        // 动画帧推进不抛错且保持有限坐标
        waterDiffractionRig.onAnimate?.(h, {
            time: 0.6,
            ballPos: new THREE.Vector3(),
            params: pWide,
            result: simWide.result
        });
        expect(Number.isFinite(h.diffractedArcs[0]!.scale.x)).toBe(true);
    });
});
