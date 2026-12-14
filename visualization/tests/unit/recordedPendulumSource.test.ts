import { describe, expect, it } from 'vitest';
import { createPendulumSession, PENDULUM_BOB } from '../../src/scientific/pendulumProvider';
import { loadSyntheticPendulum, loadSyntheticPendulumDemo } from '../../src/scientific/fixtures/syntheticPendulum';
import { parseRecordedPendulum } from '../../src/scientific/recordedPendulumSource';
import type { RecordedPendulumMetadata } from '../../src/scientific/recordedPendulumSource';
import { createRecordedPendulumDisplay } from '../../src/scientific/recordedPendulumDisplay';

const meta: RecordedPendulumMetadata = {
    title: 'test fixture',
    provenance: 'independent sample',
    kind: 'synthetic',
    frame: 'pivot-x-right-y-up',
    units: { time: 's', position: 'm', velocity: 'm/s', angle: 'rad' },
    maxGapS: 0.4
};

describe('独立单摆 CSV', () => {
    it('preserves exact samples, real zero, independent optional columns and a nonuniform time index', () => {
        const r = parseRecordedPendulum(
            'time_s,x_m,y_m,vx_m_s,vy_m_s,theta_rad,note\n0,0,-1,0,0,0,A\n0.3,0.6,-0.8,,,0.4,B\n1,0.7,-0.7,0.1,0.2,0.6,C',
            meta
        );
        expect(r.sampleTimesS).toEqual([0, 0.3, 1]);
        expect(r.source.readChannels(0)).toEqual({
            position: { kind: 'value', value: { x: 0, y: -1 } },
            velocity: { kind: 'value', value: { x: 0, y: 0 } },
            angle: { kind: 'value', value: 0 }
        });
        expect(r.source.readChannels(0.15)).toEqual({
            position: { kind: 'value', value: { x: 0.3, y: -0.9 } },
            velocity: { kind: 'missing' },
            angle: { kind: 'value', value: 0.2 }
        });
        expect(r.source.readChannels(0.5).position.kind).toBe('missing');
        expect(r.source.readChannels(1).position.kind).toBe('value');
    });

    it('matches the independent analytic fixture at saved timestamps and keeps the intentional gap', () => {
        const r = loadSyntheticPendulum();
        expect(r.metadata.kind).toBe('synthetic');
        expect(r.source.windowS).toEqual([0, 2.5]);
        for (const time of r.sampleTimesS) {
            const theta = 0.15 * Math.cos(Math.sqrt(9.80665) * time);
            const frame = r.source.readChannels(time);
            expect(frame.angle).toEqual({ kind: 'value', value: expect.closeTo(theta, 8) });
            expect(frame.position).toEqual({
                kind: 'value',
                value: { x: expect.closeTo(Math.sin(theta), 8), y: expect.closeTo(-Math.cos(theta), 8) }
            });
        }
        expect(r.source.readChannels(0.9).position.kind).toBe('value');
        expect(r.source.readChannels(1.2).position.kind).toBe('missing');
        expect(r.source.readChannels(1.5).position.kind).toBe('value');
    });

    it('renders angle and trajectory as segments separated by the fixture gap', () => {
        const demo = loadSyntheticPendulumDemo();
        expect(demo.angle.filter(point => point.value === null)).toEqual([{ t: 1.2, value: null }]);
        expect(demo.trailPairs).toHaveLength(32);
        for (let i = 0; i < demo.trailPairs.length; i += 2) {
            expect(demo.trailPairs[i + 1]!.t - demo.trailPairs[i]!.t).toBeLessThan(0.2);
        }

        // 0.8 - 0.6 is slightly larger than 0.2 in binary floating point.
        const recording = parseRecordedPendulum(
            'time_s,x_m,y_m,vx_m_s,vy_m_s,theta_rad\n0.6,0,-1,0,0,0\n0.8,0.2,-1,0,0,0.2\n1.000001,0.4,-1,0,0,0.4',
            { ...meta, maxGapS: 0.2 }
        );
        expect(recording.source.readChannels(0.7)).toEqual({
            position: { kind: 'value', value: { x: expect.closeTo(0.1, 12), y: -1 } },
            velocity: { kind: 'value', value: { x: 0, y: 0 } },
            angle: { kind: 'value', value: expect.closeTo(0.1, 12) }
        });
        expect(recording.source.readChannels(0.9).position.kind).toBe('missing');
        const boundaryDisplay = createRecordedPendulumDisplay(recording);
        expect(boundaryDisplay.angle.filter(point => point.value === null)).toEqual([
            { t: expect.closeTo(0.9000005, 12), value: null }
        ]);
        expect(boundaryDisplay.trailPairs.map(point => point.t)).toEqual([0.6, 0.8]);
    });

    it('rejects wrong units, duplicate or descending time, and non-finite fields', () => {
        expect(() => parseRecordedPendulum('time_ms,x_m,y_m\n0,0,0\n1,0,0', meta)).toThrow('time_s');
        expect(() => parseRecordedPendulum('time_s,x_m,y_m\n0,0,0\n0,0,0', meta)).toThrow('sample time');
        expect(() => parseRecordedPendulum('time_s,x_m,y_m\n1,0,0\n0,0,0', meta)).toThrow('sample time');
        expect(() => parseRecordedPendulum('time_s,x_m,y_m\n0,0,0\n1,Infinity,0', meta)).toThrow('number');
    });

    it('can replace a run with the same Provider without leaking samples from the older source', () => {
        const r = parseRecordedPendulum('time_s,x_m,y_m\n0,0,-1\n0.3,0.6,-0.8', meta);
        const session = createPendulumSession();
        const run = session.beginRun();
        expect(session.publish(run, r.source)).toBe(true);
        expect(session.provider.read(run, PENDULUM_BOB, 0.1).kind).toBe('frame');
        const newer = session.beginRun();
        expect(session.publish(newer, r.source)).toBe(true);
        expect(session.provider.read(run, PENDULUM_BOB, 0.1)).toEqual({ kind: 'stale-run' });
        expect(session.provider.read(newer, PENDULUM_BOB, 0.4)).toEqual({ kind: 'out-of-range' });
    });
});
