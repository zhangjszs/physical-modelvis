import type { SimulationResult, TrajectoryPoint } from 'physics-core';
import type { PendulumSource } from './pendulumProvider';
import { exceedsRecordedGap, type RecordedPendulumMetadata } from './recordedPendulumSource';

export interface RecordedPendulumDisplay {
    readonly source: PendulumSource;
    readonly sampleTimesS: readonly number[];
    readonly title: string;
    readonly result: SimulationResult;
    readonly trailPairs: readonly TrajectoryPoint[];
    readonly angle: { t: number; value: number | null }[];
}

/** Compatibility envelope for the existing stage only; the CSV Provider supplies all current readouts. */
export function createRecordedPendulumDisplay(recording: {
    source: PendulumSource;
    sampleTimesS: readonly number[];
    metadata: RecordedPendulumMetadata;
}): RecordedPendulumDisplay {
    const { source, metadata, sampleTimesS } = recording;
    const track: TrajectoryPoint[] = [];
    const angle: RecordedPendulumDisplay['angle'] = [];
    for (const [i, t] of sampleTimesS.entries()) {
        const previous = sampleTimesS[i - 1];
        if (previous !== undefined && exceedsRecordedGap(previous, t, metadata.maxGapS)) {
            angle.push({ t: previous + (t - previous) / 2, value: null });
        }
        const channels = source.readChannels(t);
        angle.push({ t, value: channels.angle.kind === 'value' ? (channels.angle.value * 180) / Math.PI : null });
        if (channels.position.kind === 'value' && channels.velocity.kind === 'value') {
            track.push({
                t,
                position: { x: channels.position.value.x, y: -channels.position.value.y },
                velocity: { x: channels.velocity.value.x, y: -channels.velocity.value.y }
            });
        }
    }
    if (track.length !== sampleTimesS.length)
        throw new Error('The bundled demo requires position and velocity at every sample');
    const trailPairs: TrajectoryPoint[] = [];
    for (let i = 1; i < track.length; i++) {
        const left = track[i - 1]!;
        const right = track[i]!;
        if (!exceedsRecordedGap(left.t, right.t, metadata.maxGapS)) trailPairs.push(left, right);
    }
    return {
        source,
        trailPairs,
        sampleTimesS,
        title: metadata.title,
        result: {
            meta: {
                model: 'simple-pendulum',
                solver: 'analytical',
                computationTime: 0,
                timestamp: '',
                version: 'recorded-demo-v1'
            },
            trajectories: [track],
            keyframes: [],
            charts: {},
            diagnostics: { conservedQuantities: [], maxValues: {}, rangeCheck: { withinRange: true, warnings: [] } },
            explanation: { summary: metadata.provenance, steps: [], formulas: [] },
            errors: [],
            warnings: []
        },
        angle
    };
}
