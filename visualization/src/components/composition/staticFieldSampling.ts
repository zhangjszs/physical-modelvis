import { totalElectricField, totalMagneticField, type FieldSource, type Vector3D } from 'physics-core';

export interface FieldGrid {
    readonly originM: Readonly<Vector3D>;
    readonly stepM: number;
    readonly cells: readonly [number, number, number];
}
export interface FieldSlice {
    /** Bump when source positions, types or parameters change. */
    readonly sourceVersion: number;
    /** Frozen field time, not the playback cursor. */
    readonly timeSliceS: number;
}
const FIELD_UNITS = Object.freeze({ position: 'm', electric: 'N/C', magnetic: 'T' } as const);
const MAX_GRID_POINTS = 65_536;
const finitePoint = ({ x, y, z }: Readonly<Vector3D>) => [x, y, z].every(Number.isFinite);

/** Exact samples in the physical world frame: no clipping, rescaling or interpolation. */
export function createStaticFieldSampler(sources: readonly FieldSource[], slice: FieldSlice) {
    if (!Number.isSafeInteger(slice.sourceVersion) || slice.sourceVersion < 0 || !Number.isFinite(slice.timeSliceS))
        throw new RangeError('Invalid field version or frozen time.');
    const { sourceVersion, timeSliceS } = slice;
    // Snapshot flat engine source descriptors and their vector properties, not mutable editor state.
    const snapshot = structuredClone(sources);
    function sampleField(positionM: Readonly<Vector3D>, cursorTimeS: number) {
        if (!finitePoint(positionM) || !Number.isFinite(cursorTimeS)) throw new RangeError('Invalid field sample.');
        // Static engine fields are evaluated at the requested position, independent of playback time.
        return Object.freeze({
            electric: Object.freeze(totalElectricField(snapshot, positionM)),
            magnetic: Object.freeze(totalMagneticField(snapshot, positionM))
        });
    }
    function buildGrid(grid: FieldGrid, key: string) {
        const points = [];
        const [nx, ny, nz] = grid.cells;
        const { originM, stepM } = grid;
        for (let z = 0; z < nz; z++) {
            for (let y = 0; y < ny; y++) {
                for (let x = 0; x < nx; x++) {
                    const positionM = Object.freeze({
                        x: originM.x + x * stepM,
                        y: originM.y + y * stepM,
                        z: originM.z + z * stepM
                    });
                    points.push(Object.freeze({ positionM, ...sampleField(positionM, timeSliceS) }));
                }
            }
        }
        return Object.freeze({ key, units: FIELD_UNITS, points: Object.freeze(points) });
    }
    let latest: ReturnType<typeof buildGrid> | undefined;
    function sampleGrid(grid: FieldGrid) {
        const { originM, stepM, cells } = grid;
        if (
            !finitePoint(originM) ||
            !Number.isFinite(stepM) ||
            stepM <= 0 ||
            cells.some(n => !Number.isSafeInteger(n) || n <= 0) ||
            cells[0] * cells[1] * cells[2] > MAX_GRID_POINTS
        )
            throw new RangeError('Invalid or oversized field grid.');
        const key = JSON.stringify([sourceVersion, timeSliceS, stepM, ...cells, originM.x, originM.y, originM.z]);
        if (latest?.key !== key) latest = buildGrid(grid, key);
        return latest;
    }
    return { sampleField, sampleGrid, units: FIELD_UNITS };
}
