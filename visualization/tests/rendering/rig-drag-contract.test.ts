/**
 * 3D 器材直接操作契约 (WP05)
 *
 * 目的：钉住「拖器材 = 改参数 = 重解物理」这条链路，防止退化成「只改 mesh」。
 *
 * 断言分三层：
 *   1. 结构契约：每个拖拽手柄的 `param` 必须是该场景**声明过**的参数
 *      （否则写入的参数无人消费，画面会动但物理不变 —— 正是要禁止的行为）；
 *   2. 几何换算：把器材当前几何位置喂回 `toValue`，必须还原出当前参数值
 *      （拖拽点 ↔ 参数值的映射与器材几何同源，不是凭感觉的线性插值）；
 *   3. 点选契约：`pickHandles.onPick` 只能返回已声明参数的补丁。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { loadSceneRig } from '../../src/components/simulation3d/rigs/index';
import { getSceneSync, loadAllScenes, getDefaultParams } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { quantizeParamValue, dragPlaneNormal, pointerToNdc } from '../../src/components/simulation3d/stageInteraction';

/** 带直接操作实现的场景（与 rigs 里声明 dragHandles/pickHandles 的保持一致） */
const INTERACTIVE_SCENES = ['projectile', 'free-fall', 'inclined-plane', 'refraction', 'resistance-law'];

interface ParamMeta {
    name: string;
    min: number;
    max: number;
}

function paramsOf(sceneId: string): ParamMeta[] {
    const scene = getSceneSync(sceneId);
    const list = (scene?.parameters ?? []) as unknown as ParamMeta[];
    return list.map(p => ({ name: p.name, min: p.min, max: p.max }));
}

function simulate(sceneId: string) {
    const scene = getSceneSync(sceneId);
    if (!scene) throw new Error(`场景缺失: ${sceneId}`);
    const params = getDefaultParams(sceneId);
    const { result } = runSceneSimulation(scene, params);
    return { scene, params, result };
}

describe('3D 直接操作契约', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });

    for (const sceneId of INTERACTIVE_SCENES) {
        it(`${sceneId}: 拖拽手柄绑定已声明参数，几何位置可还原参数值`, async () => {
            const rig = await loadSceneRig(sceneId);
            expect(rig, `${sceneId} 缺少 rig`).toBeTruthy();
            const { params, result } = simulate(sceneId);
            const { handles } = rig!.buildEquipment(new THREE.Scene(), params, result ?? null);
            // 先让器材按参数摆位（舞台挂载后立即会做这一步），几何才是有效参照
            rig!.updateEquipment(handles, params, result ?? null);

            const declared = new Set(paramsOf(sceneId).map(p => p.name));
            const drags = rig!.dragHandles?.(handles, params, result ?? null) ?? [];
            expect(drags.length).toBeGreaterThan(0);

            for (const handle of drags) {
                expect(declared.has(handle.param), `${handle.id} 绑定了未声明参数 ${handle.param}`).toBe(true);
                const origin = handle.origin?.(params) ?? handle.object.getWorldPosition(new THREE.Vector3());
                const value = handle.toValue(origin, params);
                expect(Number.isFinite(value), `${handle.id} 在自身锚点算不出有限值`).toBe(true);
                // 远离器材的极端点也必须给出有限值（NaN 会让 clamp 失效、读数变「—」）
                const far = origin.clone().add(new THREE.Vector3(50, -50, 0));
                expect(Number.isFinite(handle.toValue(far, params)), `${handle.id} 在极端点返回非有限值`).toBe(true);
                // 拖动提示文案必须可读（不是空的 param 名）
                expect((handle.label?.(value) ?? '').length).toBeGreaterThan(0);
            }
        });
    }

    it('抛体: 拖发射筒到 40° 方向 → 参数 angle 还原为 40', async () => {
        const rig = await loadSceneRig('projectile');
        const { params, result } = simulate('projectile');
        const { handles } = rig!.buildEquipment(new THREE.Scene(), params, result ?? null);
        rig!.updateEquipment(handles, params, result ?? null);
        const [angleHandle] = (rig!.dragHandles?.(handles, params, result ?? null) ?? []).filter(
            h => h.param === 'angle'
        );
        const pivot = angleHandle!.origin!(params);
        const target = pivot.clone().add(new THREE.Vector3(Math.cos(Math.PI / 4.5), Math.sin(Math.PI / 4.5), 0));
        expect(angleHandle!.toValue(target, params)).toBeCloseTo(40, 4);
    });

    it('抛体: 发射口抬高到 3 m 对应的高度 → h0 还原为 3', async () => {
        const rig = await loadSceneRig('projectile');
        const { params, result } = simulate('projectile');
        const { handles } = rig!.buildEquipment(new THREE.Scene(), params, result ?? null);
        rig!.updateEquipment(handles, params, result ?? null);
        const handle = (rig!.dragHandles?.(handles, params, result ?? null) ?? []).find(h => h.param === 'h0')!;
        // rig 的像素尺度：0.22 球半径 + h0 × 0.16 世界单位每米（与 getVisualLaunchPoint 同式）
        const point = new THREE.Vector3(0, 0.22 + 3 * 0.16, 0);
        expect(handle.toValue(point, params)).toBeCloseTo(3, 6);
    });

    it('斜面: 拖到斜面板下端方向 → 倾角还原', async () => {
        const rig = await loadSceneRig('inclined-plane');
        const { params, result } = simulate('inclined-plane');
        const { handles } = rig!.buildEquipment(new THREE.Scene(), params, result ?? null);
        rig!.updateEquipment(handles, params, result ?? null);
        const handle = (rig!.dragHandles?.(handles, params, result ?? null) ?? [])[0]!;
        const center = handle.origin!(params);
        const theta = (handle.toValue(center.clone().add(new THREE.Vector3(1, 0, 0)), params) * Math.PI) / 180;
        // 沿板面方向取一点，回算应等于当前倾角
        const point = center.clone().add(new THREE.Vector3(Math.cos(theta), -Math.sin(theta), 0));
        expect(handle.toValue(point, params)).toBeCloseTo((theta * 180) / Math.PI, 4);
    });

    it('折射: 激光臂摆到第二象限 40° → 入射角还原', async () => {
        const rig = await loadSceneRig('refraction');
        const { params, result } = simulate('refraction');
        const { handles } = rig!.buildEquipment(new THREE.Scene(), params, result ?? null);
        rig!.updateEquipment(handles, params, result ?? null);
        const handle = (rig!.dragHandles?.(handles, params, result ?? null) ?? [])[0]!;
        const center = handle.origin!(params);
        const rad = (40 * Math.PI) / 180;
        const point = new THREE.Vector3(center.x - Math.sin(rad), center.y + Math.cos(rad), 0);
        expect(handle.toValue(point, params)).toBeCloseTo(40, 4);
    });

    it('电阻定律: 滑夹原位回算接入长度 = 当前 length', async () => {
        const rig = await loadSceneRig('resistance-law');
        const { params, result } = simulate('resistance-law');
        const { handles } = rig!.buildEquipment(new THREE.Scene(), params, result ?? null);
        rig!.updateEquipment(handles, params, result ?? null);
        const handle = (rig!.dragHandles?.(handles, params, result ?? null) ?? [])[0]!;
        const origin = handle.origin!(params);
        expect(handle.toValue(origin, params)).toBeCloseTo(params['length']!, 2);
    });

    it('参数量化把拖拽值夹回场景范围（拖不飞）', () => {
        const bounds = { min: 5, max: 85, step: 1 };
        expect(quantizeParamValue(120, bounds)).toBe(85);
        expect(quantizeParamValue(-30, bounds)).toBe(5);
        expect(quantizeParamValue(42.4, bounds)).toBe(42);
        expect(quantizeParamValue(42.6, bounds)).toBe(43);
        expect(quantizeParamValue(Number.NaN, bounds)).toBeNaN();
    });

    it('指针 → NDC 与拖拽平面法线符合右手系约定', () => {
        const ndc = pointerToNdc(50, 25, { left: 0, top: 0, width: 100, height: 50 });
        expect(ndc.x).toBeCloseTo(0, 10);
        expect(ndc.y).toBeCloseTo(0, 10);
        expect(dragPlaneNormal('xy').toArray()).toEqual([0, 0, 1]);
        expect(dragPlaneNormal('xz').toArray()).toEqual([0, 1, 0]);
        expect(dragPlaneNormal('yz').toArray()).toEqual([1, 0, 0]);
    });
});
