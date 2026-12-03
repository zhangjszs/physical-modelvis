import type { FieldSource, Vector3D } from 'physics-core';
import { LAB_SNAP_STEP, snapToStep } from '../../utils/compositionCoords';

export const TABLE_HALF = 4;
const EDGE_MARGIN = 0.05;
const EPS = 1e-8;

export function sourcePosition(source: FieldSource): Vector3D {
    switch (source.kind) {
        case 'point-charge':
            return source.position;
        case 'straight-wire':
            return source.point;
        default:
            return source.center;
    }
}

export function sourceAt(source: FieldSource, position: Vector3D): FieldSource {
    switch (source.kind) {
        case 'point-charge':
            return { ...source, position };
        case 'straight-wire':
            return { ...source, point: position };
        default:
            return { ...source, center: position };
    }
}

const values = (v: Vector3D) => [v.x, v.y, v.z];
const distance = (a: Vector3D, b: Vector3D) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

const PLATE_HALF = [0.5, 0.35, 0.01] as const;
type Triple = readonly [number, number, number];
const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Triple, b: Triple): Triple => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
];

/** Shortest-arc orientation used by sourceMeshes: boxes start along local +Y or +Z. */
function boxBasis(direction: Vector3D, localAxis: 'y' | 'z') {
    const length = Math.hypot(...values(direction));
    if (length <= EPS || !Number.isFinite(length)) return null;
    const tx = direction.x / length,
        ty = direction.z / length,
        tz = -direction.y / length;
    const r = 1 + (localAxis === 'y' ? ty : tz);
    if (r < EPS) {
        return localAxis === 'y'
            ? ([
                  [-1, 0, 0],
                  [0, -1, 0],
                  [0, 0, 1]
              ] as const)
            : ([
                  [-1, 0, 0],
                  [0, 1, 0],
                  [0, 0, -1]
              ] as const);
    }
    const x = localAxis === 'y' ? tz : -ty;
    const y = localAxis === 'y' ? 0 : tx;
    const z = localAxis === 'y' ? -tx : 0;
    const inv = 2 / (x * x + y * y + z * z + r * r);
    return [
        [1 - inv * (y * y + z * z), inv * (x * y - z * r), inv * (x * z + y * r)],
        [inv * (x * y + z * r), 1 - inv * (x * x + z * z), inv * (y * z - x * r)],
        [inv * (x * z - y * r), inv * (y * z + x * r), 1 - inv * (x * x + y * y)]
    ] as const;
}

function solidBox(source: FieldSource) {
    if (source.kind !== 'charged-plate' && source.kind !== 'bar-magnet') return null;
    const basis = source.kind === 'charged-plate' ? boxBasis(source.normal, 'z') : boxBasis(source.direction, 'y');
    if (!basis) return null;
    const axis = ([0, 1, 2] as const).map((i): Triple => [basis[0][i], basis[1][i], basis[2][i]]);
    const half =
        source.kind === 'charged-plate'
            ? PLATE_HALF
            : ([0.025, Math.max(0.08, source.length ?? 0.2) / 2, 0.02] as const);
    const p = sourcePosition(source);
    const center: Triple = [p.x, p.z, -p.y];
    return { axis, half, center };
}

function pointInsideBox(p: Vector3D, box: NonNullable<ReturnType<typeof solidBox>>): boolean {
    const d: Triple = [p.x - box.center[0], p.z - box.center[1], -p.y - box.center[2]];
    return box.axis.every((axis, i) => Math.abs(dot(d, axis)) < (box.half[i] ?? 0) - EPS);
}

/** Separating axes for two oriented boxes. Contact without penetration is legal. */
function boxesOverlap(
    a: NonNullable<ReturnType<typeof solidBox>>,
    b: NonNullable<ReturnType<typeof solidBox>>
): boolean {
    const d: Triple = [b.center[0] - a.center[0], b.center[1] - a.center[1], b.center[2] - a.center[2]];
    const axes = [...a.axis, ...b.axis, ...a.axis.flatMap(x => b.axis.map(y => cross(x, y)))];
    return axes.every(axis => {
        const length = Math.hypot(...axis);
        if (length <= EPS) return true; // parallel edges give the zero cross product
        const radius = (box: typeof a) =>
            box.axis.reduce((sum, dir, i) => sum + Math.abs(dot(dir, axis)) * (box.half[i] ?? 0), 0);
        return Math.abs(dot(d, axis)) < radius(a) + radius(b) - EPS * length;
    });
}

/** Half-sizes of the footprint in physics coordinates. Point sources have no solid sphere. */
export function footprintOf(source: FieldSource): Vector3D | null {
    if (source.kind === 'point-charge') return { x: 0, y: 0, z: 0 };
    if (source.kind === 'uniform-field-zone') {
        const { x, y, z } = source.size;
        return values(source.size).some(v => !Number.isFinite(v) || v <= 0) ? null : { x: x / 2, y: y / 2, z: z / 2 };
    }
    const axis =
        source.kind === 'charged-plate'
            ? source.normal
            : source.kind === 'circular-coil'
              ? source.axis
              : source.direction;
    const length = Math.hypot(...values(axis));
    if (length <= EPS || !Number.isFinite(length)) return null;
    const [nx, ny, nz] = [axis.x / length, axis.y / length, axis.z / length] as const;
    if (source.kind === 'charged-plate') {
        const basis = boxBasis(source.normal, 'z');
        if (!basis) return null;
        const extent = (row: readonly [number, number, number]) =>
            Math.abs(row[0]) * PLATE_HALF[0] + Math.abs(row[1]) * PLATE_HALF[1] + Math.abs(row[2]) * PLATE_HALF[2];
        return { x: extent(basis[0]), y: extent(basis[2]), z: extent(basis[1]) };
    }
    if (source.kind === 'circular-coil') {
        const { radius } = source;
        if (!Number.isFinite(radius) || radius <= 0) return null;
        const size = (c: number) => Math.max(0.05, radius) * Math.sqrt(Math.max(0, 1 - c * c)) + 0.018;
        return { x: size(nx), y: size(ny), z: size(nz) };
    }
    if (source.kind === 'bar-magnet') {
        const { length: size = 0.2 } = source;
        if (size <= 0 || !Number.isFinite(size)) return null;
        const basis = boxBasis(source.direction, 'y');
        if (!basis) return null;
        const extent = (row: readonly [number, number, number]) =>
            Math.abs(row[0]) * 0.025 + (Math.abs(row[1]) * Math.max(0.08, size)) / 2 + Math.abs(row[2]) * 0.02;
        return { x: extent(basis[0]), y: extent(basis[2]), z: extent(basis[1]) };
    }
    const size = (c: number) => 0.8 * Math.abs(c) + 0.025 * Math.sqrt(Math.max(0, 1 - c * c));
    return { x: size(nx), y: size(ny), z: size(nz) };
}

type Drop = { level: 'valid' | 'warning' | 'invalid'; reason: string; position: Vector3D };
const invalid = (reason: string, position: Vector3D): Drop => ({ level: 'invalid', reason, position });

export function validateDrop(source: FieldSource, others: readonly FieldSource[]): Drop {
    const position = sourcePosition(source);
    const half = footprintOf(source);
    if (half === null || values(position).some(v => !Number.isFinite(v)))
        return invalid('位置或器材尺寸无效', position);
    const maxX = TABLE_HALF - EDGE_MARGIN - (source.kind === 'point-charge' ? 0.1 : half.x);
    const maxY = TABLE_HALF - EDGE_MARGIN - (source.kind === 'point-charge' ? 0.1 : half.y);
    if (maxX < 0 || maxY < 0 || position.z < 0) return invalid('器材超出台面可放置范围', position);
    const limit = (v: number, max: number) =>
        Math.sign(v) * Math.min(Math.abs(v), snapToStep(Math.floor((max + EPS) / LAB_SNAP_STEP) * LAB_SNAP_STEP));
    const clipped = { x: limit(position.x, maxX), y: limit(position.y, maxY), z: position.z };
    if (Math.abs(position.x) > maxX + EPS || Math.abs(position.y) > maxY + EPS) return invalid('超出台面边界', clipped);

    let warning = false;
    const box = solidBox(source);
    for (const other of others) {
        // A field volume is a region, not a solid obstacle. Inserting an object is valid.
        if (source.kind === 'uniform-field-zone' || other.kind === 'uniform-field-zone') continue;
        const p = sourcePosition(other);
        const d = distance(position, p);
        if (d < 0.02 - EPS) return invalid('器材中心重合', position);
        const otherBox = solidBox(other);
        if (
            (box && otherBox && boxesOverlap(box, otherBox)) ||
            (box && pointInsideBox(p, box)) ||
            (otherBox && pointInsideBox(position, otherBox))
        ) {
            return invalid('器材穿入实体', position);
        }
        if (d < (source.kind === 'point-charge' && other.kind === 'point-charge' ? 0.2 : 0.1) - EPS) warning = true;
    }
    return { level: warning ? 'warning' : 'valid', reason: warning ? '靠近放置（允许）' : '可以放置', position };
}

/** Stable expanding square spiral on the same snapped grid used by pointer placement. */
export function autoSlot(source: FieldSource, others: readonly FieldSource[]): Drop | null {
    const origin = sourcePosition(source);
    let fallback: Drop | null = null;
    for (let ring = 0; ring <= 24; ring++) {
        for (let y = -ring; y <= ring; y++) {
            for (let x = -ring; x <= ring; x++) {
                if (Math.max(Math.abs(x), Math.abs(y)) !== ring) continue;
                const p = {
                    x: snapToStep(origin.x + x * LAB_SNAP_STEP),
                    y: snapToStep(origin.y + y * LAB_SNAP_STEP),
                    z: origin.z
                };
                const result = validateDrop(sourceAt(source, p), others);
                if (result.level === 'invalid') continue;
                const nearest = Math.min(
                    ...others
                        .filter(other => other.kind !== 'uniform-field-zone')
                        .map(other => distance(p, sourcePosition(other)))
                );
                if (nearest >= 0.2 - EPS) return result;
                if (nearest >= 0.1 - EPS && !fallback)
                    fallback = { ...result, level: 'warning', reason: '台面较满，已就近放置' };
            }
        }
    }
    return fallback;
}

/** Optional neighbor alignment; never upgrades a prohibited position to a legal one. */
export function alignDrop(source: FieldSource, neighbors: readonly FieldSource[]) {
    const original = validateDrop(source, neighbors);
    const guides: { axis: 'x' | 'y'; coordinate: number }[] = [];
    if (original.level === 'invalid') return { drop: original, guides };
    const pos = sourcePosition(source);
    const half = footprintOf(source);
    if (!half) return { drop: original, guides };
    const adjusted = { ...pos };
    for (const axis of ['x', 'y'] as const) {
        const across = axis === 'x' ? 'y' : 'x';
        let best = 0.08;
        let line: number | null = null;
        for (const neighbor of neighbors) {
            const other = sourcePosition(neighbor);
            const box = footprintOf(neighbor);
            if (
                !box ||
                Math.abs(other.z - pos.z) > 0.3 ||
                Math.abs(other[across] - pos[across]) > half[across] + box[across] + 0.35
            )
                continue;
            for (const [candidate, reference] of [
                [other[axis], other[axis]],
                [other[axis] - box[axis] - half[axis], other[axis] - box[axis]],
                [other[axis] + box[axis] + half[axis], other[axis] + box[axis]]
            ] as const) {
                const d = Math.abs(candidate - pos[axis]);
                if (d < best && Math.abs(candidate - pos[axis]) > EPS) {
                    best = d;
                    adjusted[axis] = Number(candidate.toFixed(6));
                    line = reference;
                }
            }
        }
        if (line !== null) guides.push({ axis, coordinate: line });
    }
    const drop = validateDrop(sourceAt(source, adjusted), neighbors);
    return drop.level === 'invalid' ? { drop: original, guides: [] } : { drop, guides };
}
