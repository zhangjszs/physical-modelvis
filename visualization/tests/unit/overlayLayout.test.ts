import { expect, it } from 'vitest';
import { layoutOverlay, projectOverlayPoint } from '../../src/scientific/overlayLayout';

const safe = { x: 5, y: 5, width: 250, height: 130 };
const badge = { id: 'main', point: { x: 60, y: 60 }, width: 72, height: 24 };

it('按 CSS 像素投影并剔除相机背后、远裁和无效视口', () => {
    expect(projectOverlayPoint({ x: 0, y: 0, z: 0 }, true, 720, 450)).toEqual({ x: 360, y: 225 });
    expect(projectOverlayPoint({ x: 0, y: 0, z: 0 }, false, 720, 450)).toBeNull();
    expect(projectOverlayPoint({ x: 0, y: 0, z: 1.01 }, true, 720, 450)).toBeNull();
    expect(projectOverlayPoint({ x: 0, y: 0, z: 1 }, true, 0, 450)).toBeNull();
});

it('按主辅优先级夹取边界、换边避让 HUD，引线也不能穿过控件', () => {
    const blocker = { x: 70, y: 5, width: 90, height: 48 };
    const parts = layoutOverlay(safe, [badge, { ...badge, id: 'aux', point: { x: 244, y: 60 } }], [blocker]);
    expect(parts).toHaveLength(2);
    expect(parts[0]!.box.y).toBeGreaterThanOrEqual(71);
    expect(parts[1]!.box.x + parts[1]!.box.width).toBeLessThanOrEqual(255);
    const covered = { x: 58, y: 58, width: 10, height: 10 };
    expect(layoutOverlay(safe, [badge], [covered])).toEqual([]);
});

it('不把 1px 噪声带进标签；大位移和新出现控件仍能刷新', () => {
    const first = layoutOverlay(safe, [badge], []);
    expect(layoutOverlay(safe, [{ ...badge, point: { x: 61, y: 59 } }], [], first)[0]!.box).toEqual(first[0]!.box);
    expect(layoutOverlay(safe, [{ ...badge, point: { x: 80, y: 60 } }], [], first)[0]!.box).not.toEqual(first[0]!.box);
    expect(layoutOverlay(safe, [badge], [first[0]!.box], first)[0]!.box).not.toEqual(first[0]!.box);
});
