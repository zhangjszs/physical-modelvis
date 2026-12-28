/** 时钟使用单调毫秒；request 必须异步，回调只负责唤醒一次 tick。 */
export interface TimelineClock {
    nowMs(): number;
    request(callback: () => void): number;
    cancel(id: number): void;
}

/**
 * 浏览器侧单帧推进上限（毫秒）。
 *
 * rAF 在长任务、切场或合成器卡顿后可能一次返回数百毫秒的时间差；
 * 若按真实间隔结算，播放会跳过整段内容并与画布/图表上的一次提交错位。
 * 接线层把单帧推进钳到 50 ms（约 3 帧 @60 Hz），长间隔按时间膨胀处理、不追补。
 * 纯逻辑层 `createPlaybackTimeline` 仍按注入时钟的完整经过时间推进。
 */
export const MAX_PLAYBACK_FRAME_STEP_MS = 50;

/**
 * 单帧推进的**绝对硬上限**（毫秒）。
 *
 * 4× 帧间隔自适应（`max(50, 4×上一帧)`) 在低帧率设备上会自己抬高上限：
 * 5 FPS（200 ms/帧）时上限变成 800 ms，于是 600 ms 长任务被整段接受，
 * 播放一次跳进 0.6 s 且跨过多个采样点。硬上限保证任何情况下单帧最多
 * 结算 100 ms；设备帧率低于 10 FPS 时表现为**明确的慢放**（时间膨胀），
 * 而不是跳帧 —— 宁可慢放也不跳内容，这是播放器的一致口径。
 */
export const MAX_PLAYBACK_HARD_STEP_MS = 100;

/** 把真实时钟包装成"单帧推进有上限"的接线时钟；跳过的时间不再补回。
 *
 * 上限取 `min(硬上限, max(stepMs, 4 × 上一帧被接受的间隔))`:
 *   - 60 Hz 正常帧(16 ms)后遇到 600 ms 长任务 → 上限 100 ms, 只推进 100 ms, 不跳戏;
 *   - 30 FPS(33 ms/帧) → 上限 132→100 ms, 约 3 倍慢放, 内容不丢;
 *   - 设备本身只有 5 FPS(200 ms/帧) → 上限 100 ms, 明确慢放, 不把低帧率变成跳帧。
 */
export function createDeltaClampedClock(clock: TimelineClock, stepMs = MAX_PLAYBACK_FRAME_STEP_MS): TimelineClock {
    const SPIKE_FACTOR = 4;
    let last: number | null = null;
    let previousAcceptedMs = 0;
    let skippedMs = 0;
    return {
        nowMs() {
            const raw = clock.nowMs();
            if (last === null) {
                last = raw;
                return raw;
            }
            const elapsed = raw - last;
            const limit = Math.min(MAX_PLAYBACK_HARD_STEP_MS, Math.max(stepMs, SPIKE_FACTOR * previousAcceptedMs));
            const accepted = Math.min(Math.max(0, elapsed), limit);
            if (elapsed > accepted) skippedMs += elapsed - accepted;
            previousAcceptedMs = accepted;
            last = raw;
            return raw - skippedMs;
        },
        request: callback => clock.request(callback),
        cancel: id => clock.cancel(id)
    };
}

export interface TimelineSnapshot {
    readonly runId: number;
    readonly seq: number;
    readonly timeS: number;
    readonly rate: number;
    readonly playing: boolean;
}

/** 装配层拥有控制权；所有显示组件仅通过 view 读取同一份快照。 */
export function createPlaybackTimeline(clock: TimelineClock) {
    let current: TimelineSnapshot | null = null;
    let samples: readonly number[] = [];
    let sequence = 0;
    let latestRunId = 0;
    let ticket = 0;
    let pending: number | null = null;
    let lastMs = 0;
    const listeners = new Set<() => void>();

    const view = {
        getSnapshot: () => current,
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        }
    };

    function notify() {
        for (const listener of [...listeners]) listener();
    }

    function publish(runId: number, timeS: number, rate: number, playing: boolean) {
        if (current?.runId === runId && current.timeS === timeS && current.rate === rate && current.playing === playing)
            return;
        current = Object.freeze({ runId, timeS, rate, playing, seq: ++sequence });
        notify();
    }

    function cancel() {
        ++ticket;
        if (pending !== null) {
            clock.cancel(pending);
            pending = null;
        }
    }

    function advance(state: TimelineSnapshot, now: number): number {
        // 单调时钟按完整经过时间推进；后台间隔由浏览器接线决定是否结算。
        return Math.min(samples.at(-1)!, state.timeS + (Math.max(0, now - lastMs) * state.rate) / 1000);
    }

    function schedule() {
        if (!current?.playing || pending !== null) return;
        const id = ++ticket;
        pending = clock.request(() => {
            if (id !== ticket || !current?.playing) return;
            pending = null;
            const state = current;
            const now = clock.nowMs();
            const timeS = advance(state, now);
            lastMs = now;
            publish(state.runId, timeS, state.rate, timeS < samples.at(-1)!);
            schedule();
        });
    }

    return {
        view,
        loadRun(runId: number, sampleTimesS: readonly number[]): boolean {
            if (!Number.isSafeInteger(runId) || runId < 1 || runId <= latestRunId || sampleTimesS.length === 0)
                return false;
            const next = [...sampleTimesS];
            if (!next.every((time, i) => Number.isFinite(time) && (i === 0 || time > next[i - 1]!))) return false;
            cancel();
            samples = next;
            latestRunId = runId;
            publish(runId, next[0]!, current?.rate ?? 1, false);
            return true;
        },
        clearRun() {
            cancel();
            samples = [];
            if (current) {
                current = null;
                notify();
            }
        },
        play() {
            if (!current || current.playing || current.timeS >= samples.at(-1)!) return;
            lastMs = clock.nowMs();
            publish(current.runId, current.timeS, current.rate, true);
            schedule();
        },
        pause({ settleElapsed = true } = {}) {
            if (!current?.playing) return;
            const timeS = settleElapsed ? advance(current, clock.nowMs()) : current.timeS;
            cancel();
            publish(current.runId, timeS, current.rate, false);
        },
        seek(requestedTimeS: number) {
            if (!current || !Number.isFinite(requestedTimeS)) return;
            const last = samples.at(-1)!;
            const timeS = Math.min(last, Math.max(samples[0]!, requestedTimeS));
            const playing = current.playing && timeS < last;
            if (!playing) cancel();
            lastMs = clock.nowMs();
            publish(current.runId, timeS, current.rate, playing);
            schedule();
        },
        step(direction: -1 | 1) {
            if (!current) return;
            const state = current;
            let lo = 0;
            let hi = samples.length;
            while (lo < hi) {
                const mid = (lo + hi) >>> 1;
                const t = samples[mid]!;
                if (t < state.timeS || (direction === 1 && t === state.timeS)) lo = mid + 1;
                else hi = mid;
            }
            const index = Math.min(samples.length - 1, Math.max(0, direction === 1 ? lo : lo - 1));
            cancel();
            publish(state.runId, samples[index]!, state.rate, false);
        },
        setRate(rate: number) {
            if (!current || !Number.isFinite(rate) || rate <= 0 || rate === current.rate) return;
            const now = clock.nowMs();
            const timeS = current.playing ? advance(current, now) : current.timeS;
            const playing = current.playing && timeS < samples.at(-1)!;
            if (!playing) cancel();
            lastMs = now;
            publish(current.runId, timeS, rate, playing);
            schedule();
        }
    };
}
