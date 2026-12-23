import { describe, expect, it } from 'vitest';
import { createFixedStepFixture } from '../../src/scientific/fixedStepFixture';

const SECOND_US = 1_000_000;
const make = (limit = 20) =>
    createFixedStepFixture({
        initialState: { x: 0, velocity: 1 },
        stepUs: 5_000,
        maxStepsPerFrame: limit,
        step: (state, dtS) => {
            // 独立的恒加速度样例，不调用生产引擎或声称组合台实时求解。
            const acceleration = -0.75;
            return {
                x: state.x + state.velocity * dtS + 0.5 * acceleration * dtS * dtS,
                velocity: state.velocity + acceleration * dtS
            };
        }
    });

function replay(schedule: readonly number[]) {
    const fixture = make();
    fixture.resume(0);
    for (const time of schedule) expect(fixture.frame(time).droppedUs).toBe(0);
    return fixture.snapshot();
}

describe('W19 fixed step fixture', () => {
    it('is bit-identical at 30, 60 and 144 FPS and under uneven frame intervals', () => {
        const frames = (fps: number) => Array.from({ length: fps }, (_, i) => Math.round(((i + 1) * SECOND_US) / fps));
        const normal = replay(frames(30));
        const fast = replay(frames(144));
        const medium = replay(frames(60));
        const jitter = replay([...frames(60).filter((_, i) => i % 3 !== 1), SECOND_US]);
        for (const observed of [fast, medium, jitter]) {
            expect(observed).toEqual(normal);
            expect(Object.is(observed.state.x, normal.state.x)).toBe(true);
            expect(Object.is(observed.state.velocity, normal.state.velocity)).toBe(true);
        }
        expect(normal).toMatchObject({ timeUs: SECOND_US, tick: 200, remainderUs: 0 });
        expect(normal.state.x).toBeCloseTo(0.625, 12);
        expect(normal.state.velocity).toBeCloseTo(0.25, 12);
    });

    it('ignores the pause interval and retains only the already accumulated partial step', () => {
        const fixture = make();
        fixture.resume(0);
        expect(fixture.frame(7_000)).toEqual({ steps: 1, droppedUs: 0 });
        fixture.pause();
        expect(fixture.frame(50_000_000)).toEqual({ steps: 0, droppedUs: 0 });
        expect(fixture.snapshot()).toMatchObject({ timeUs: 5_000, remainderUs: 2_000, paused: true });
        fixture.resume(50_000_000);
        expect(fixture.frame(50_002_999).steps).toBe(0);
        expect(fixture.frame(50_003_000).steps).toBe(1);
        expect(fixture.snapshot()).toEqual(replay([10_000]));
    });

    it('caps a stall, exposes dropped simulated wall time and never catches it up later', () => {
        const fixture = make(3);
        fixture.resume(0);
        expect(fixture.frame(101_000)).toEqual({ steps: 3, droppedUs: 85_000 });
        expect(fixture.snapshot()).toMatchObject({ timeUs: 15_000, tick: 3, remainderUs: 1_000 });
        expect(fixture.frame(101_000)).toEqual({ steps: 0, droppedUs: 0 });
        expect(fixture.frame(105_000)).toEqual({ steps: 1, droppedUs: 0 });
        expect(fixture.snapshot()).toEqual(replay([20_000]));
    });

    it('rejects bad clocks and invalid budgets without advancing physics', () => {
        const fixture = make();
        fixture.resume(20_000);
        const initial = fixture.snapshot();
        for (const invalid of [19_999, -1, Infinity, NaN, 20_000.5]) {
            expect(() => fixture.frame(invalid)).toThrow(RangeError);
        }
        expect(fixture.snapshot()).toEqual(initial);
        expect(() => make(0)).toThrow(RangeError);
        expect(() => make(1.5)).toThrow(RangeError);
        expect(() =>
            createFixedStepFixture({ initialState: 0, stepUs: 0, maxStepsPerFrame: 1, step: state => state })
        ).toThrow(RangeError);
    });
});
