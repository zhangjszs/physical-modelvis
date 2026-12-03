import { describe, expect, it } from 'vitest';
import { SOURCE_DEFAULTS } from '../../src/store/compositionStore';
import {
    autoSlot,
    footprintOf,
    sourceAt,
    sourcePosition,
    validateDrop
} from '../../src/components/composition/placement';

const charge = SOURCE_DEFAULTS['point-charge'].source;

describe('composition placement', () => {
    it('retains physically distinct close charges without treating spheres as solids', () => {
        expect(validateDrop(sourceAt(charge, { x: 0.05, y: 0, z: 0.15 }), [charge]).level).toBe('warning');
        expect(validateDrop(charge, [charge]).level).toBe('invalid');
    });
    it('blocks a point inside the plate without blocking points inside a field region', () => {
        const plate = SOURCE_DEFAULTS['charged-plate'].source;
        const point = sourceAt(charge, { x: 0.1, y: 0, z: 0.15 });
        expect(validateDrop(point, [plate]).level).toBe('invalid');
        expect(validateDrop(point, [SOURCE_DEFAULTS['uniform-field-zone'].source]).level).toBe('valid');
    });
    it('clips a red out-of-bounds preview inward and refuses bad dimensions', () => {
        const plate = SOURCE_DEFAULTS['charged-plate'].source;
        expect(footprintOf(plate)).toEqual({ x: 0.5, y: 0.01, z: 0.35 });
        const out = validateDrop(sourceAt(plate, { x: 4.1, y: -4.1, z: 0.4 }), []);
        expect(out).toMatchObject({ level: 'invalid', position: { x: 3.45, y: -3.9, z: 0.4 } });
        expect(validateDrop(sourceAt(charge, { x: Number.NaN, y: 0, z: 0 }), []).level).toBe('invalid');
    });
    it('creates six deterministic safe slots at least 0.2 m apart', () => {
        const others = [charge];
        for (let i = 0; i < 5; i++) {
            const p = autoSlot(charge, others)!.position;
            expect(autoSlot(charge, others)!.position).toEqual(p);
            for (const item of others) {
                const q = sourcePosition(item);
                expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(0.2 - 1e-8);
            }
            others.push(sourceAt(charge, p));
        }
    });
});
