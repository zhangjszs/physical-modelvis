/**
 * 移动轨迹自动取景契约 (#165)
 *
 * 舞台原先只把包围盒写进「默认视角预设」，相机从不实时跟随，导致参数一变
 * （射程/位移/高度大幅增大）主体飞出画面。computeAutoFraming 是实时重取景的纯函数：
 *  - 移动轨迹：返回能覆盖包围盒的 target/position/distance；
 *  - 单点 / 退化包围盒：返回 null（让 rig 显式 framing 或默认视角接管，避免把静态装置放大成空景）；
 *  - 非有限点：忽略；全部非有限 → null。
 */
import { describe, expect, it } from 'vitest';
import { Box3, BoxGeometry, GridHelper, Group, Mesh, PerspectiveCamera, Sprite, Vector3 } from 'three';
import { collectFramingBounds, computeAutoFraming } from '../../src/components/simulation3d/autoFraming';

describe('#165 computeAutoFraming', () => {
    it('水平长轨迹：距离随跨度增长且覆盖包围盒两端', () => {
        const small = computeAutoFraming([
            { x: 0, y: 0 },
            { x: 6.8, y: 2 }
        ])!;
        const large = computeAutoFraming([
            { x: 0, y: 0 },
            { x: 81, y: 20 }
        ])!;
        expect(small).not.toBeNull();
        expect(large.distance).toBeGreaterThan(small.distance);
        // 距离足够把两端纳入视口（经验系数 0.9 / 1.8）
        expect(large.distance).toBeGreaterThanOrEqual(81 * 0.9);
        expect(large.distance).toBeGreaterThanOrEqual(20 * 1.2);
        // target 居中于包围盒
        expect(large.target[0]).toBeCloseTo(40.5, 6);
        expect(large.target[1]).toBeCloseTo(10, 6);
    });

    it('竖直轨迹：以高度跨度定距离，target 抬高', () => {
        const f = computeAutoFraming([
            { x: 0.3, y: 22.4 },
            { x: 0.3, y: 0.22 }
        ])!;
        expect(f.distance).toBeGreaterThanOrEqual(22.18 * 1.2);
        expect(f.target[1]).toBeGreaterThan(10);
    });

    it('单点 / 退化包围盒 → null（静态装置不被自动取景接管）', () => {
        expect(computeAutoFraming([{ x: 1, y: 1 }])).toBeNull();
        expect(
            computeAutoFraming([
                { x: 1, y: 1 },
                { x: 1, y: 1 }
            ])
        ).toBeNull();
        expect(computeAutoFraming([])).toBeNull();
    });

    it('非有限点被忽略；全非有限 → null', () => {
        const f = computeAutoFraming([
            { x: NaN, y: NaN },
            { x: 0, y: 0 },
            { x: 4, y: 0 }
        ])!;
        expect(f).not.toBeNull();
        expect(f.target[0]).toBeCloseTo(2, 6);
        expect(
            computeAutoFraming([
                { x: NaN, y: 0 },
                { x: Infinity, y: 0 }
            ])
        ).toBeNull();
    });

    it('最小距离下限 5.5（极小但非退化的轨迹不会贴脸）', () => {
        const f = computeAutoFraming([
            { x: 0, y: 0 },
            { x: 0.01, y: 0 }
        ])!;
        expect(f.distance).toBe(5.5);
    });
});

function corners(box: Box3): Vector3[] {
    return [box.min.x, box.max.x].flatMap(x =>
        [box.min.y, box.max.y].flatMap(y => [box.min.z, box.max.z].map(z => new Vector3(x, y, z)))
    );
}

describe('W12 三维取景', () => {
    it.each([1440 / 900, 390 / 844])('8 角通过真实透视矩阵及裁剪检查：aspect=%s', aspect => {
        const bounds = new Box3(new Vector3(-12, -5, -120), new Vector3(24, 15, 200));
        const near = 0.25;
        const fit = computeAutoFraming([], { bounds, aspect, fovDeg: 45, padding: 0.12, near, far: 40 })!;
        expect(fit.target).toEqual([6, 5, 40]);
        expect(fit.far).toBeGreaterThan(150);
        const camera = new PerspectiveCamera(45, aspect, near, fit.far);
        camera.position.set(...fit.position);
        camera.lookAt(...fit.target);
        camera.updateMatrixWorld();
        let largestNdc = 0;
        for (const corner of corners(bounds)) {
            const depth = -corner.clone().applyMatrix4(camera.matrixWorldInverse).z;
            expect(depth).toBeGreaterThan(near);
            expect(depth).toBeLessThan(camera.far);
            const ndc = corner.project(camera);
            largestNdc = Math.max(largestNdc, Math.abs(ndc.x), Math.abs(ndc.y));
            expect(Math.abs(ndc.z)).toBeLessThan(1);
        }
        // 恰好触及一条留白边：不是只以球形外接半径保守估算。
        expect(largestNdc).toBeCloseTo(0.88, 8);
    });

    it('合并全部轨迹、变换后的器材网格和 clamp 后球外缘；排除背景、标签、网格和隐藏子树', () => {
        const scene = new Group();
        const equipment = new Group();
        equipment.position.set(4, 0, 7);
        const mesh = new Mesh(new BoxGeometry(2, 4, 6));
        mesh.rotation.y = Math.PI / 2;
        equipment.add(mesh);
        const floor = new Mesh(new BoxGeometry(999, 0.02, 999));
        floor.userData['excludeFromAutoFraming'] = true;
        const backdrop = new Mesh(new BoxGeometry(999, 2, 999));
        const sprite = new Sprite();
        sprite.position.set(999, 999, 999);
        const hidden = new Group();
        hidden.visible = false;
        hidden.add(new Mesh(new BoxGeometry(999, 999, 999)));
        equipment.add(floor, sprite, hidden, new GridHelper(999));
        scene.add(equipment, backdrop);
        const bounds = collectFramingBounds(
            [
                [
                    { x: 0, y: -2, z: 0 },
                    { x: 1, y: -2, z: 0 }
                ],
                [{ x: 10, y: 1, z: -21 }]
            ],
            equipment,
            0.5,
            true
        )!;
        expect(bounds.min.toArray()).toEqual([-0.5, -2, -21.5]);
        expect(bounds.max.x).toBe(10.5);
        expect(bounds.max.y).toBe(2);
        expect(bounds.max.z).toBeCloseTo(8);
    });

    it('仅 z 轴有跨度也有效；无有效点和器材跨度仍不接管', () => {
        expect(
            computeAutoFraming([
                { x: 0, y: 0, z: 3 },
                { x: 0, y: 0, z: 9 }
            ])?.target[2]
        ).toBe(6);
        expect(collectFramingBounds([[{ x: 0, y: 0 }]], new Group(), 0.22)).toBeNull();
        expect(collectFramingBounds([], new Mesh(new BoxGeometry(1, 1, 1)), 0.22)).not.toBeNull();
        expect(computeAutoFraming([{ x: 0, y: 0, z: Infinity }], { aspect: 1 })).toBeNull();
        expect(
            computeAutoFraming(
                [
                    { x: 0, y: 0 },
                    { x: 2, y: 2 }
                ],
                { aspect: 0 }
            )
        ).toBeNull();
    });
});
