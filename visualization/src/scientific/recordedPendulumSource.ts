import type { Channel, PendulumChannels, PendulumSource, PendulumVector } from './pendulumProvider';

export interface RecordedPendulumMetadata {
    readonly title: string;
    readonly provenance: string;
    readonly kind: 'synthetic' | 'measured';
    readonly frame: 'pivot-x-right-y-up';
    readonly units: { readonly time: 's'; readonly position: 'm'; readonly velocity: 'm/s'; readonly angle: 'rad' };
    readonly maxGapS: number;
}

interface Sample {
    readonly timeS: number;
    readonly x: number | null;
    readonly y: number | null;
    readonly vx: number | null;
    readonly vy: number | null;
    readonly theta: number | null;
}

const missing = { kind: 'missing' } as const;
const empty: PendulumChannels = Object.freeze({ position: missing, velocity: missing, angle: missing });
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const known = ['time_s', 'x_m', 'y_m', 'vx_m_s', 'vy_m_s', 'theta_rad'] as const;

function vector(x: number | null, y: number | null): Channel<PendulumVector> {
    return x === null || y === null ? missing : { kind: 'value', value: { x, y } };
}

function interpolate(a: number | null, b: number | null, fraction: number): number | null {
    if (a === null || b === null) return null;
    const value = (1 - fraction) * a + fraction * b;
    return Number.isFinite(value) ? (value === 0 ? 0 : value) : null;
}

/** Shared by sampling and display; the configured gap limit is inclusive. */
export function exceedsRecordedGap(leftTimeS: number, rightTimeS: number, maxGapS: number): boolean {
    // Decimal timestamps can differ by slightly more than the limit in binary.
    // Bound the roundoff allowance so large timestamps cannot mask a real gap.
    const roundoff = Math.min(2 * Number.EPSILON * Math.max(rightTimeS, maxGapS), maxGapS * 1e-9);
    return rightTimeS - leftTimeS - maxGapS > roundoff;
}

/** Internal fixture format: unquoted CSV, canonical SI headers, blanks mean missing, no inferred units. */
export function parseRecordedPendulum(csv: string, metadata: RecordedPendulumMetadata) {
    if (
        !metadata.title.trim() ||
        !metadata.provenance.trim() ||
        (metadata.kind !== 'synthetic' && metadata.kind !== 'measured') ||
        metadata.frame !== 'pivot-x-right-y-up' ||
        metadata.units.time !== 's' ||
        metadata.units.position !== 'm' ||
        metadata.units.velocity !== 'm/s' ||
        metadata.units.angle !== 'rad' ||
        !Number.isFinite(metadata.maxGapS) ||
        metadata.maxGapS <= 0
    ) {
        throw new Error('Invalid pendulum metadata, coordinate frame, or units');
    }

    if (csv.length > 256_000) throw new Error('Recorded pendulum CSV exceeds fixture size limit');
    const lines = csv
        .replace(/^\uFEFF/, '')
        .trim()
        .split(/\r?\n/);
    const headers = lines
        .shift()!
        .split(',')
        .map(field => field.trim());
    if (new Set(headers).size !== headers.length || headers.some(header => !/^[a-z][a-z0-9_]*$/.test(header))) {
        throw new Error('Invalid or duplicate CSV columns');
    }
    const indices = known.map(header => headers.indexOf(header));
    if (indices.slice(0, 3).includes(-1)) throw new Error('Expected time_s, x_m and y_m');
    if (lines.length < 2 || lines.length > 4096) throw new Error('Expected 2–4096 recorded samples');

    const samples: Sample[] = [];
    for (const [i, line] of lines.entries()) {
        const fields = line.split(',').map(field => field.trim());
        if (fields.length !== headers.length || /"/.test(line)) {
            throw new Error(`Invalid recorded field count or quoting at line ${i + 2}`);
        }
        const [timeS, x, y, vx, vy, theta] = indices.map(index => {
            const field = fields[index] ?? '';
            if (field === '') return null;
            const value = Number(field);
            if (!decimal.test(field) || !Number.isFinite(value)) throw new Error(`Invalid number at line ${i + 2}`);
            return value === 0 ? 0 : value;
        });
        if (
            timeS == null ||
            timeS < 0 ||
            (i > 0 && timeS <= samples[i - 1]!.timeS) ||
            (theta != null && Math.abs(theta) > Math.PI)
        ) {
            throw new Error(`Invalid sample time or wrapped angle at line ${i + 2}`);
        }
        samples.push({ timeS, x: x ?? null, y: y ?? null, vx: vx ?? null, vy: vy ?? null, theta: theta ?? null });
    }

    const sampleTimesS = Object.freeze(samples.map(sample => sample.timeS));
    const [first, last] = [sampleTimesS[0]!, sampleTimesS.at(-1)!];
    const maxGapS = metadata.maxGapS;
    const source: PendulumSource = {
        windowS: Object.freeze([first, last] as const),
        readChannels(timeS) {
            if (!Number.isFinite(timeS) || timeS < first || timeS > last) return empty;
            let lo = 0;
            let hi = samples.length - 1;
            while (lo < hi) {
                const mid = (lo + hi) >>> 1;
                if (samples[mid]!.timeS < timeS) lo = mid + 1;
                else hi = mid;
            }
            const right = samples[lo]!;
            if (right.timeS === timeS) {
                return {
                    position: vector(right.x, right.y),
                    velocity: vector(right.vx, right.vy),
                    angle: right.theta === null ? missing : { kind: 'value', value: right.theta }
                };
            }
            const left = samples[lo - 1]!;
            const span = right.timeS - left.timeS;
            if (exceedsRecordedGap(left.timeS, right.timeS, maxGapS)) return empty;
            const f = (timeS - left.timeS) / span;
            const angle =
                left.theta !== null && right.theta !== null && Math.abs(right.theta - left.theta) < Math.PI
                    ? interpolate(left.theta, right.theta, f)
                    : null;
            return {
                position: vector(interpolate(left.x, right.x, f), interpolate(left.y, right.y, f)),
                velocity: vector(interpolate(left.vx, right.vx, f), interpolate(left.vy, right.vy, f)),
                angle: angle === null ? missing : { kind: 'value', value: angle }
            };
        }
    };
    return {
        source,
        sampleTimesS,
        metadata: Object.freeze({ ...metadata, units: Object.freeze({ ...metadata.units }) })
    };
}
