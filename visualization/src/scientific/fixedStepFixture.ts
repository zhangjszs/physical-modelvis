/** W19 实验夹具。只决定何时调用固定步长；没有浏览器时钟，也不接入生产求解器。 */
export function createFixedStepFixture<State>({
    initialState,
    stepUs,
    maxStepsPerFrame,
    step
}: {
    initialState: State;
    stepUs: number;
    maxStepsPerFrame: number;
    /** 纯步进函数：dtS 为秒，tick 从 1 开始。 */
    step: (state: State, dtS: number, tick: number) => State;
}) {
    if (
        !Number.isSafeInteger(stepUs) ||
        stepUs <= 0 ||
        !Number.isSafeInteger(maxStepsPerFrame) ||
        maxStepsPerFrame <= 0
    )
        throw new RangeError('步长与每帧预算必须为正的安全整数');

    let state = initialState;
    let tick = 0;
    let remainderUs = 0;
    let lastUs: number | null = null;
    let paused = true;
    const dtS = stepUs / 1_000_000;

    function checkTime(nowUs: number) {
        if (!Number.isSafeInteger(nowUs) || nowUs < 0 || (lastUs !== null && nowUs < lastUs))
            throw new RangeError('渲染时钟须为非递减的整数微秒');
    }

    return {
        snapshot: () => ({ state, tick, timeUs: tick * stepUs, remainderUs, paused }),
        pause() {
            // 保留已看到的分数步，不把后台消耗的墙钟时间算进物理时间。
            paused = true;
        },
        resume(nowUs: number) {
            checkTime(nowUs);
            if (!paused) return;
            lastUs = nowUs;
            paused = false;
        },
        frame(nowUs: number) {
            checkTime(nowUs);
            if (paused || lastUs === null) {
                lastUs = nowUs;
                return { steps: 0, droppedUs: 0 };
            }
            const elapsedUs = nowUs - lastUs + remainderUs;
            if (!Number.isSafeInteger(elapsedUs)) throw new RangeError('步进累加超过安全整数范围');

            const due = Math.floor(elapsedUs / stepUs);
            const steps = Math.min(due, maxStepsPerFrame);
            let next = state;
            for (let i = 0; i < steps; i++) next = step(next, dtS, tick + i + 1);
            state = next;
            tick += steps;
            lastUs = nowUs;
            remainderUs = elapsedUs % stepUs;
            // 只丢超预算的完整步；下帧不追补它们，剩余不足一步的时长不丢。
            return { steps, droppedUs: (due - steps) * stepUs };
        }
    };
}
