import { ArrowHelper, Box3, Mesh, Vector3, type Object3D } from 'three';

type FramingPoint = { x: number; y: number; z?: number };

export interface AutoFraming {
    target: [number, number, number];
    position: [number, number, number];
    distance: number;
    far: number;
}

interface FramingOptions {
    bounds?: Box3;
    aspect?: number;
    fovDeg?: number;
    /** 留白占 NDC 半宽/半高的比例。 */
    padding?: number;
    near?: number;
    far?: number;
}

const MIN_SPAN = 1e-6;
const VIEW_DIRECTION = new Vector3(0.45, 0.35, 0.85).normalize();
const VIEW_RIGHT = new Vector3(0, 1, 0).cross(VIEW_DIRECTION).normalize();
const VIEW_UP = new Vector3().crossVectors(VIEW_DIRECTION, VIEW_RIGHT);

function hasSpan(box: Box3): boolean {
    return !box.isEmpty() && Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z) >= MIN_SPAN;
}

function expandByPoints(box: Box3, points: ReadonlyArray<FramingPoint>): void {
    const sample = new Vector3();
    for (const { x, y, z = 0 } of points) {
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
            box.expandByPoint(sample.set(x, y, z));
        }
    }
}

/**
 * 仅取器材组中可见实体的世界 AABB。舞台环境在组外；器材中的布景参考板
 * 可显式标记 userData.excludeFromAutoFraming。Sprite、网格辅助线等不是 Mesh。
 */
export function collectFramingBounds(
    tracks: ReadonlyArray<ReadonlyArray<FramingPoint>>,
    equipment: Object3D,
    ballRadius: number,
    clampToGround = false
): Box3 | null {
    const subjects = new Box3();
    const worldBox = new Box3();
    equipment.updateWorldMatrix(true, true);
    function visit(node: Object3D): void {
        if (!node.visible || node instanceof ArrowHelper || node.userData['excludeFromAutoFraming'] === true) return;
        if (node instanceof Mesh) {
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            if (materials.some(material => material.visible)) {
                if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
                const box = node.geometry.boundingBox;
                if (box && !box.isEmpty()) {
                    worldBox.copy(box).applyMatrix4(node.matrixWorld);
                    if (
                        worldBox.min.toArray().every(Number.isFinite) &&
                        worldBox.max.toArray().every(Number.isFinite)
                    ) {
                        subjects.union(worldBox);
                    }
                }
            }
        }
        node.children.forEach(visit);
    }
    visit(equipment);

    const trajectory = new Box3();
    for (const track of tracks) expandByPoints(trajectory, track);
    // 先判断真实跨度，不能靠给一个静止占位点添加球半径来触发自动取景。
    if (!hasSpan(trajectory) && !hasSpan(subjects)) return null;
    if (!trajectory.isEmpty()) {
        const radius = Math.max(0, ballRadius);
        const ballBounds = trajectory.clone();
        if (clampToGround) {
            ballBounds.min.y = Math.max(radius, ballBounds.min.y);
            ballBounds.max.y = Math.max(radius, ballBounds.max.y);
        }
        trajectory.union(ballBounds.expandByScalar(radius));
        subjects.union(trajectory);
    }
    return subjects;
}

/**
 * 对每个角点，若朝相机的分量为 z，实际视线深度为 d-z。
 * 因此 d 至少为 z + max(安全近裁距离, |x|/水平斜率, |y|/垂直斜率)。
 * 取八角约束的最大值，不需要迭代或在 rAF 内重算。
 */
export function computeAutoFraming(points: ReadonlyArray<FramingPoint>, options?: FramingOptions): AutoFraming | null {
    const box = options?.bounds?.clone() ?? new Box3();
    expandByPoints(box, points);
    if (!hasSpan(box)) return null;

    const span = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    const aspect = options?.aspect ?? 1;
    const fovDeg = options?.fovDeg ?? 45;
    const padding = options?.padding ?? 0.1;
    const near = options?.near ?? 0.1;
    const far = options?.far ?? 150;
    if (
        ![aspect, fovDeg, padding, near, far].every(Number.isFinite) ||
        aspect <= 0 ||
        fovDeg <= 0 ||
        fovDeg >= 180 ||
        padding < 0 ||
        padding >= 1 ||
        near <= 0 ||
        far <= near
    )
        return null;

    const slopeY = Math.tan((fovDeg * Math.PI) / 360) * (1 - padding);
    const slopeX = slopeY * aspect;
    let distance = 5.5;
    // 保留旧调用的 #165 经验距离下限；舞台传入实际视口走精确约束。
    if (!options) {
        center.y = Math.max(0.6, center.y);
        distance = Math.max(distance, span.x * 0.9, span.y * 1.2);
    }

    let backDepth = 0;
    const corner = new Vector3();
    for (const x of [box.min.x, box.max.x]) {
        for (const y of [box.min.y, box.max.y]) {
            for (const z of [box.min.z, box.max.z]) {
                corner.set(x, y, z).sub(center);
                const depth = corner.dot(VIEW_DIRECTION);
                backDepth = Math.max(backDepth, -depth);
                distance = Math.max(
                    distance,
                    depth +
                        Math.max(
                            near * 1.01,
                            Math.abs(corner.dot(VIEW_RIGHT)) / slopeX,
                            Math.abs(corner.dot(VIEW_UP)) / slopeY
                        )
                );
            }
        }
    }
    const clipFar = Math.max(far, (distance + backDepth) * 1.01);
    if (!Number.isFinite(clipFar)) return null;
    return {
        target: center.toArray(),
        position: center.clone().addScaledVector(VIEW_DIRECTION, distance).toArray(),
        distance,
        far: clipFar
    };
}
