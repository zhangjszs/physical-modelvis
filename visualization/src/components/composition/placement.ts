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

/** Local mesh basis from +world Z to the plate normal, same shortest arc as Three.js. */
function plateBasis(normal: Vector3D) {
    const length = Math.hypot(...values(normal));
    if (length <= EPS || !Number.isFinite(length)) return null;
    const r = 1 - normal.y / length;
    if (r < EPS)
        return [
            [-1, 0, 0],
            [0, 1, 0],
            [0, 0, -1]
        ] as const;
    const x = -normal.z / length;
    const y = normal.x / length;
    const inv = 2 / (x * x + y * y + r * r);
    return [
        [1 - inv * y * y, inv * x * y, inv * y * r],
        [inv * x * y, 1 - inv * x * x, -inv * x * r],
        [-inv * y * r, inv * x * r, 1 - inv * (x * x + y * y)]
    ] as const;
}

function insidePlate(point: Vector3D, plate: Extract<FieldSource, { kind: 'charged-plate' }>): boolean {
    const basis = plateBasis(plate.normal);
    if (!basis) return false;
    const x = point.x - plate.center.x,
        y = point.z - plate.center.z,
        z = plate.center.y - point.y;
    return ([0, 1, 2] as const).every(
        i => Math.abs(basis[0][i] * x + basis[1][i] * y + basis[2][i] * z) < PLATE_HALF[i] - EPS
    );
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
        const basis = plateBasis(source.normal);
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
    const half = source.kind === 'bar-magnet' ? (source.length ?? 0.2) / 2 : 0.8;
    if (half <= 0 || !Number.isFinite(half)) return null;
    const thickness = source.kind === 'bar-magnet' ? Math.hypot(0.025, 0.02) : 0.025;
    const size = (c: number) => Math.max(0.04, half) * Math.abs(c) + thickness * Math.sqrt(Math.max(0, 1 - c * c));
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
    for (const other of others) {
        // A field volume is a region, not a solid obstacle. Inserting an object is valid.
        if (source.kind === 'uniform-field-zone' || other.kind === 'uniform-field-zone') continue;
        const p = sourcePosition(other);
        const d = distance(position, p);
        if (d < 0.02 - EPS) return invalid('器材中心重合', position);
        // Test genuine plate geometry in its own coordinates, not a point marker's visual radius.
        if (
            (source.kind === 'charged-plate' && insidePlate(p, source)) ||
            (other.kind === 'charged-plate' && insidePlate(position, other))
        )
            return invalid('器材穿入极板', position);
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
