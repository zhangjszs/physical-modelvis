/** 用真实模块 + 可控时钟, 复现"600 ms 长任务"下的推进曲线。 */
import { createDeltaClampedClock, createPlaybackTimeline } from '../repo/visualization/src/scientific/playbackTimeline.ts';

let now = 0;
let pending: (() => void) | null = null;
const rawClock = {
    nowMs: () => now,
    request: (cb: () => void) => {
        pending = cb;
        return 1;
    },
    cancel: () => {
        pending = null;
    }
};
const clock = createDeltaClampedClock(rawClock);
const timeline = createPlaybackTimeline(clock);
timeline.loadRun(1, [0, 0.5, 1, 1.5, 2, 2.5, 3]);
timeline.play();

const log: { wall: number; t: number }[] = [];
function tick(delta: number) {
    now += delta;
    const cb = pending;
    pending = null;
    if (cb) cb();
    const snap = timeline.view.getSnapshot();
    log.push({ wall: now, t: snap?.timeS ?? -1 });
}
for (let i = 0; i < 6; i++) tick(60);
tick(600); // 长任务: 主线程阻塞 600 ms
for (let i = 0; i < 8; i++) tick(60);

console.log('wall(ms)  timeS   dt');
let prev = 0;
for (const row of log) {
    console.log(String(row.wall).padStart(7), row.t.toFixed(3).padStart(7), (row.t - prev).toFixed(3).padStart(7));
    prev = row.t;
}
const totalWall = log.at(-1)!.wall - 0;
const totalT = log.at(-1)!.t;
console.log(`\n总推进 ${totalT.toFixed(3)} s / 墙上时间 ${(totalWall / 1000).toFixed(3)} s`);
