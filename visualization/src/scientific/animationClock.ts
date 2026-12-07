/** 展示时钟只接收 rAF 毫秒值和视觉目标，不能写入物理游标或仿真结果。 */
export function createAnimationClock() {
    let previousMs: number | null = null;
    let seconds = 0;
    let openness = 0;
    return {
        tick(nowMs: number, open: boolean, reducedMotion = false) {
            const valid = Number.isFinite(nowMs) && (previousMs === null || nowMs >= previousMs);
            const delta = valid && previousMs !== null ? Math.min(50, nowMs - previousMs) / 1000 : 0;
            if (valid) previousMs = nowMs;
            seconds += delta;
            const direction = open ? 1 : -1;
            openness = reducedMotion ? Number(open) : Math.max(0, Math.min(1, openness + (direction * delta) / 0.27));
            // 平缓起停；从 K 切到 A 时 open 不变，不会重新开合玻壳。
            return { seconds, reveal: openness * openness * (3 - 2 * openness) };
        }
    };
}
