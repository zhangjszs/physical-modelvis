import { describe, expect, it, vi } from 'vitest';
import { createPlaybackTimeline } from '../../src/scientific/playbackTimeline';
import type { TimelineClock } from '../../src/scientific/playbackTimeline';

function fakeClock() {
    let now = 0;
    let next = 0;
    const queue = new Map<number, () => void>();
    const clock: TimelineClock = {
        nowMs: () => now,
        request(callback) {
            queue.set(++next, callback);
            return next;
        },
        cancel(id) {
            queue.delete(id);
        }
    };
    return {
        clock,
        queue,
        pass(ms: number) {
            now += ms;
        },
        frame(ms: number) {
            now += ms;
            const jobs = [...queue.values()];
            queue.clear();
            jobs.forEach(job => job());
        }
    };
}

describe('Scientific Graphics 单摆统一时间轴', () => {
    it('两个消费者共用一次调度，1000 ms 只走 1 s，卸载一个消费者不影响另一个', () => {
        const f = fakeClock();
        const t = createPlaybackTimeline(f.clock);
        t.loadRun(1, [0, 1, 2]);
        const left = vi.fn(() => t.view.getSnapshot());
        const right = vi.fn(() => t.view.getSnapshot());
        t.view.subscribe(left);
        const stop = t.view.subscribe(right);
        t.play();
        t.play();
        expect(f.queue.size).toBe(1);
        f.frame(400);
        f.frame(600);
        const shown = t.view.getSnapshot();
        expect(shown?.timeS).toBeCloseTo(1, 12);
        expect(left.mock.results.at(-1)?.value).toBe(shown);
        expect(right.mock.results.at(-1)?.value).toBe(shown);
        stop();
        f.frame(1000);
        expect(t.view.getSnapshot()).toMatchObject({ timeS: 2, playing: false });
        expect(right.mock.results.at(-1)?.value).toBe(shown);
        expect(f.queue.size).toBe(0);
        t.play();
        expect(f.queue.size).toBe(0);
    });

    it('改速和暂停结算上一段时钟，图表跳转重置时钟基准', () => {
        const f = fakeClock();
        const t = createPlaybackTimeline(f.clock);
        t.loadRun(1, [0, 1, 4]);
        t.play();
        f.pass(500);
        t.setRate(2);
        expect(t.view.getSnapshot()?.timeS).toBeCloseTo(0.5, 12);
        f.frame(250);
        expect(t.view.getSnapshot()?.timeS).toBeCloseTo(1, 12);
        t.seek(2);
        f.pass(100);
        t.pause();
        expect(t.view.getSnapshot()).toMatchObject({ timeS: 2.2, rate: 2, playing: false });
        f.frame(500);
        expect(t.view.getSnapshot()?.timeS).toBeCloseTo(2.2, 12);
        expect(f.queue.size).toBe(0);
    });

    it('单步选择严格相邻的非均匀样本，时间端点不越界', () => {
        const f = fakeClock();
        const t = createPlaybackTimeline(f.clock);
        t.loadRun(1, [0.2, 0.35, 1.1, 2]);
        t.seek(0.7);
        t.step(-1);
        expect(t.view.getSnapshot()?.timeS).toBe(0.35);
        t.step(1);
        expect(t.view.getSnapshot()?.timeS).toBe(1.1);
        t.seek(-1);
        t.step(-1);
        expect(t.view.getSnapshot()?.timeS).toBe(0.2);
        t.seek(9);
        t.step(1);
        expect(t.view.getSnapshot()?.timeS).toBe(2);
        t.seek(Number.NaN);
        t.setRate(0);
        expect(t.view.getSnapshot()).toMatchObject({ timeS: 2, rate: 1, playing: false });
    });

    it('快速换源后，取消的旧回调、旧 run 和迟到回调都不能推进当前 run', () => {
        const f = fakeClock();
        const t = createPlaybackTimeline(f.clock);
        t.loadRun(1, [0, 2]);
        t.play();
        const lateA = [...f.queue.values()][0]!;
        t.loadRun(2, [1, 4]);
        t.play();
        const lateB = [...f.queue.values()][0]!;
        t.clearRun();
        expect(t.view.getSnapshot()).toBeNull();
        expect(t.loadRun(2, [0, 3])).toBe(false);
        expect(t.loadRun(3, [0, 0])).toBe(false);
        expect(t.loadRun(3, [0, 3])).toBe(true);
        t.play();
        lateA();
        lateB();
        expect(f.queue.size).toBe(1);
        f.frame(1000);
        expect(t.view.getSnapshot()).toMatchObject({ runId: 3, timeS: 1, playing: true });
    });
});
