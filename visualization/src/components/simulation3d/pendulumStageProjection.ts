import { SCIENTIFIC_VELOCITY_SCALE } from '../../scientific/quantitySemantics';

/** Converts a clipped normalized device coordinate to CSS pixels in the stage, not the WebGL buffer. */
export function pendulumStagePoint(
    ndc: { x: number; y: number; z: number },
    inFront: boolean,
    width: number,
    height: number
) {
    if (
        !inFront ||
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width <= 0 ||
        height <= 0 ||
        ![ndc.x, ndc.y, ndc.z].every(value => Number.isFinite(value) && Math.abs(value) <= 1)
    )
        return null;
    return { x: ((ndc.x + 1) * width) / 2, y: ((1 - ndc.y) * height) / 2 };
}

export const PENDULUM_VELOCITY_PX_PER_MPS = SCIENTIFIC_VELOCITY_SCALE.pixelsPerMps;
export const PENDULUM_VELOCITY_MAX_PX = SCIENTIFIC_VELOCITY_SCALE.maxPixels;

/** The arrows show projected direction and physical speed, not displacement over a time step. */
export function pendulumVelocityArrow(
    origin: { x: number; y: number },
    projection: { x: number; y: number },
    speed: number
): string | null {
    if (![origin.x, origin.y, projection.x, projection.y, speed].every(Number.isFinite) || speed <= 0) return null;
    const projectionLength = Math.hypot(projection.x, projection.y);
    // End-on vectors have no stable direction in screen space.
    const length = Math.min(PENDULUM_VELOCITY_MAX_PX, PENDULUM_VELOCITY_PX_PER_MPS * speed);
    if (projectionLength < 0.03 || length < 1) return null;
    const x = projection.x / projectionLength;
    const y = projection.y / projectionLength;
    const tip = { x: origin.x + x * length, y: origin.y + y * length };
    const head = Math.min(8, length * 0.4);
    const half = head * 0.55;
    const a = { x: tip.x - x * head - y * half, y: tip.y - y * head + x * half };
    const b = { x: tip.x - x * head + y * half, y: tip.y - y * head - x * half };
    return `M ${origin.x.toFixed(2)} ${origin.y.toFixed(2)} L ${tip.x.toFixed(2)} ${tip.y.toFixed(2)} M ${a.x.toFixed(2)} ${a.y.toFixed(2)} L ${tip.x.toFixed(2)} ${tip.y.toFixed(2)} L ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}
