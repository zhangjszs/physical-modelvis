import { describe, expect, it } from 'vitest';
import { pendulumStagePoint, pendulumVelocityArrow } from '../../src/components/simulation3d/pendulumStageProjection';

describe('单摆 3D 读数锚点', () => {
    it('maps normalized device coordinates to CSS pixels independently of device pixel ratio', () => {
        expect(pendulumStagePoint({ x: 0, y: 0.5, z: 0.9 }, true, 400, 300)).toEqual({ x: 200, y: 75 });
        expect(pendulumStagePoint({ x: -1, y: -1, z: -1 }, true, 620, 480)).toEqual({ x: 0, y: 480 });
    });
    it('does not produce fake anchors outside the camera frustum or stage', () => {
        const center = { x: 0, y: 0, z: 0 };
        expect(pendulumStagePoint(center, false, 400, 300)).toBeNull();
        expect(pendulumStagePoint({ ...center, x: 1.01 }, true, 400, 300)).toBeNull();
        expect(pendulumStagePoint({ ...center, z: -1.01 }, true, 400, 300)).toBeNull();
        expect(pendulumStagePoint({ ...center, y: NaN }, true, 400, 300)).toBeNull();
        expect(pendulumStagePoint(center, true, 0, 300)).toBeNull();
    });
});

describe('单摆屏幕速度矢量', () => {
    const origin = { x: 100, y: 100 };
    it('separates screen direction from speed and caps the visual length', () => {
        expect(pendulumVelocityArrow(origin, { x: -4, y: 0 }, 1)).toMatch(/^M 100.00 100.00 L 68.00 100.00/);
        expect(pendulumVelocityArrow(origin, { x: 0, y: 4 }, 8)).toMatch(/^M 100.00 100.00 L 100.00 172.00/);
    });
    it('does not draw at rest, with invalid speed or when viewed along its own direction', () => {
        expect(pendulumVelocityArrow(origin, { x: 20, y: 0 }, 0)).toBeNull();
        expect(pendulumVelocityArrow(origin, { x: 20, y: 0 }, NaN)).toBeNull();
        expect(pendulumVelocityArrow(origin, { x: 0.001, y: -0.001 }, 5)).toBeNull();
    });
});
