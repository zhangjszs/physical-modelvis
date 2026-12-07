import { describe, expect, it } from 'vitest';
import { PHYSICS_CONSTANTS, type FieldSource } from 'physics-core';
import { createStaticFieldSampler } from '../../src/components/composition/staticFieldSampling';

const xyz = (x = 0, y = 0, z = 0) => ({ x, y, z });
const slice = { sourceVersion: 0, timeSliceS: 0 };
const charge = { kind: 'point-charge', charge: 1e-9, position: xyz() } as const;
const grid = { cells: [2, 1, 1] as const, stepM: 1, originM: xyz(1) };

describe('W18 static field samples', () => {
    it('keeps point charge N/C units, the Coulomb scale and local spatial continuity', () => {
        const source = createStaticFieldSampler([charge], slice);
        const at1 = source.sampleField(xyz(1), 0).electric.x;
        const at2 = source.sampleField(xyz(2), 0).electric.x;
        const close = source.sampleField(xyz(1 + 1e-6), 0).electric.x;
        expect(source.units).toEqual({ position: 'm', electric: 'N/C', magnetic: 'T' });
        expect(at1).toBeCloseTo(PHYSICS_CONSTANTS.k.value * charge.charge, 12);
        expect(at1 / at2).toBeCloseTo(4, 12);
        expect(close).toBeLessThan(at1);
        expect(close / at1).toBeCloseTo(1, 5);
    });

    it('keeps straight wire T units, direction and inverse-distance scale', () => {
        const wire = { kind: 'straight-wire', current: 2, point: xyz(), direction: xyz(0, 0, 1) } as const;
        const source = createStaticFieldSampler([wire], slice);
        const at1 = source.sampleField(xyz(1), 0);
        const at2 = source.sampleField(xyz(2), 0);
        expect(at1.electric).toEqual(xyz());
        expect(at1.magnetic.x).toBe(0);
        expect(at1.magnetic.y).toBeCloseTo((PHYSICS_CONSTANTS.mu0.value * wire.current) / (2 * Math.PI), 15);
        expect(at1.magnetic.y / at2.magnetic.y).toBeCloseTo(2, 12);
    });

    it('keeps a hard inclusive boundary for a uniform magnetic field, without interpolation', () => {
        const zone = { kind: 'uniform-field-zone', field: xyz(0, 0.3), center: xyz(), size: xyz(2, 4, 6) } as const;
        const source = createStaticFieldSampler([zone], slice);
        for (const at of [xyz(), xyz(1, 2, 3), xyz(-1, -2, -3)]) {
            expect(source.sampleField(at, 9).magnetic).toEqual(zone.field);
        }
        expect(source.sampleField(xyz(1 + 1e-9, 0, 0), 9).magnetic).toEqual(xyz());
    });

    it('reuses a grid without camera or playback in the key; invalidates version, slice, step, origin and count', () => {
        const mutablePosition = xyz();
        const mutableCharge: FieldSource = { ...charge, position: mutablePosition };
        const reader = createStaticFieldSampler([mutableCharge], slice);
        const initial = reader.sampleGrid(grid);
        expect(reader.sampleField(xyz(1), 7)).toEqual(reader.sampleField(xyz(1), 0));
        expect(reader.sampleGrid({ ...grid, originM: xyz(1) })).toBe(initial);
        expect(Object.isFrozen(initial.points[0]?.electric)).toBe(true);
        mutablePosition.x = 0.5;
        expect(reader.sampleGrid(grid)).toBe(initial);
        const changed = createStaticFieldSampler([mutableCharge], { ...slice, sourceVersion: 1 }).sampleGrid(grid);
        expect(changed.key).not.toBe(initial.key);
        expect(changed.points).not.toEqual(initial.points);
        expect(createStaticFieldSampler([charge], { ...slice, timeSliceS: 1 }).sampleGrid(grid).key).not.toBe(
            initial.key
        );
        for (const next of [{ stepM: 0.5 }, { originM: xyz(1.5) }, { cells: [1, 1, 1] as const }]) {
            expect(reader.sampleGrid({ ...grid, ...next }).key).not.toBe(initial.key);
        }
    });

    it('rejects invalid positions and unbounded or degenerate grids', () => {
        const source = createStaticFieldSampler([], slice);
        expect(() => source.sampleField(xyz(Infinity), 0)).toThrow(RangeError);
        expect(() => source.sampleGrid({ ...grid, cells: [1000, 1000, 1000] })).toThrow(RangeError);
        expect(() => source.sampleGrid({ ...grid, stepM: 0 })).toThrow(RangeError);
    });
});
