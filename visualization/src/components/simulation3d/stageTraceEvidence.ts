import * as THREE from 'three';
import {
    strobeSamples,
    traceCountAt,
    trailAt,
    type TraceSample,
    type TraceSegment
} from '../../scientific/traceEvidence';

const sampleTime = (sample: TraceSample) => sample.t;

/** 每组只在 run/源切换时创建 GPU 缓冲；seek 仅修改绘制区和最后一段。 */
export function createStageTraceEvidence(
    segments: readonly TraceSegment[],
    position: (sample: TraceSample) => THREE.Vector3
) {
    const group = new THREE.Group();
    const pairs = segments.flatMap(({ from, to }) => [position(from), position(to)]);
    const path = new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(pairs),
        new THREE.LineDashedMaterial({ color: 0x64748b, dashSize: 0.14, gapSize: 0.09 })
    );
    path.name = 'scientific-path';
    path.computeLineDistances();
    const trail = new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(pairs),
        new THREE.LineBasicMaterial({ color: 0x60a5fa })
    );
    trail.name = 'scientific-trail';
    const tail = new THREE.Line(
        new THREE.BufferGeometry().setAttribute(
            'position',
            new THREE.BufferAttribute(new Float32Array(6), 3).setUsage(THREE.DynamicDrawUsage)
        ),
        new THREE.LineBasicMaterial({ color: 0x60a5fa })
    );
    tail.name = 'scientific-trail-partial';
    tail.frustumCulled = false;
    const strobe = strobeSamples(segments);
    const dots = new THREE.Points(
        new THREE.BufferGeometry().setFromPoints(strobe.map(position)),
        new THREE.PointsMaterial({ color: 0xacbed5, size: 4, sizeAttenuation: false })
    );
    dots.name = 'scientific-strobe';
    group.add(path, trail, tail, dots);
    let last = Number.NaN;
    function seek(t: number) {
        if (last === t) return;
        last = t;
        const evidence = trailAt(segments, t);
        trail.geometry.setDrawRange(0, evidence.count * 2);
        dots.geometry.setDrawRange(0, traceCountAt(strobe, t, sampleTime));
        tail.visible = evidence.partial !== null;
        if (evidence.partial) {
            const a = position(evidence.partial.from);
            const b = position(evidence.partial.to);
            const positions = tail.geometry.getAttribute('position');
            positions.setXYZ(0, a.x, a.y, a.z);
            positions.setXYZ(1, b.x, b.y, b.z);
            (positions as THREE.BufferAttribute).needsUpdate = true;
        }
    }
    return { group, seek };
}
