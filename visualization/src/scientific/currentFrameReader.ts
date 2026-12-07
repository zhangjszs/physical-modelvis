// 展示层快照：同一轮、同一时刻只读取一次。与物理引擎及渲染器无关。
export interface FrameCursor {
    readonly runId: number;
    readonly timeS: number;
}

export function createCurrentFrameReader<Result extends object, Payload>() {
    let active: {
        readonly runId: number;
        readonly result: Result;
        readonly sample: (timeS: number) => Payload | null;
    } | null = null;
    let cached: { readonly timeS: number; readonly frame: Payload | null } | null = null;

    return {
        bind(runId: number, result: Result, sample: (timeS: number) => Payload | null) {
            active = { runId, result, sample };
            cached = null;
        },
        clear() {
            active = null;
            cached = null;
        },
        read(result: Result, cursor: FrameCursor, timeS: number): Payload | null {
            if (
                !active ||
                active.result !== result ||
                active.runId !== cursor.runId ||
                !Number.isFinite(timeS) ||
                timeS !== cursor.timeS
            )
                return null;
            if (cached?.timeS === timeS) return cached.frame;

            const frame = active.sample(timeS);
            cached = { timeS, frame };
            return frame;
        }
    };
}
