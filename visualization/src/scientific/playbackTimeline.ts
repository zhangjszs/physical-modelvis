/** 时钟使用单调毫秒；request 必须异步，回调只负责唤醒一次 tick。 */
export interface TimelineClock {
    nowMs(): number;
    request(callback: () => void): number;
    cancel(id: number): void;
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
