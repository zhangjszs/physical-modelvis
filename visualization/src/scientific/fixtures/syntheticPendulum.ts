import csv from './synthetic-pendulum.csv?raw';
import { createRecordedPendulumDisplay } from '../recordedPendulumDisplay';
import { parseRecordedPendulum } from '../recordedPendulumSource';
import type { RecordedPendulumMetadata } from '../recordedPendulumSource';

const metadata: RecordedPendulumMetadata = {
    title: '合成单摆 · 小角度解析近似',
    provenance: '仓内独立、小角度解析生成。非实测，未调用 PhysVis 求解器。',
    kind: 'synthetic',
    frame: 'pivot-x-right-y-up',
    units: { time: 's', position: 'm', velocity: 'm/s', angle: 'rad' },
    maxGapS: 0.2
};

export function loadSyntheticPendulum() {
    return parseRecordedPendulum(csv, metadata);
}

export function loadSyntheticPendulumDemo() {
    return createRecordedPendulumDisplay(loadSyntheticPendulum());
}
