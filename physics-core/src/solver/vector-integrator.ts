/**
 * WP07 增量 2 — 通用**向量**常微分方程积分器（Euler / RK4）
 *
 * 与 `solver/integrators.ts` 的分工：
 *   - 那个是"单刚体二维状态 (x, v)"的专用实现，服务于既有模型（抛体/匀速/弹簧振子）
 *     的算法切换，返回 `TrajectoryPoint`；
 *   - 这个是"N 维扁平状态向量"的通用实现，服务于自由实验台（多体 + 弹簧 + 约束）
 *     以及任何"状态不是单个二维点"的体系。
 *
 * 两者共享同一套 Butcher 表（Euler 一阶、经典 RK4），`vector-integrator.test.ts`
 * 用同一个抛体问题交叉验证两条实现的逐步结果逐位一致 —— 防止"两套积分器算出两种物理"。
 *
 * 约定：`derivative(y)` 必须是无副作用的纯函数；`y` 的长度在整次积分中不变。
 */

/** 右端函数 `y′ = f(y)` */
export type VectorDerivative = (y: readonly number[]) => readonly number[];

/** 本层支持的算法族（只登记真正实现的，未实现的算法由上层抛 SolverUnavailableError） */
export type VectorSolverKind = 'euler' | 'rk4';

/**
 * 推进一步。
 *
 * @param y          当前状态（只读，纯函数）
 * @param dt         步长（s）
 * @param derivative 右端函数
 */
export function vectorStep(
    kind: VectorSolverKind,
    y: readonly number[],
    dt: number,
    derivative: VectorDerivative
): number[] {
    if (kind === 'euler') {
        const k1 = derivative(y);
        return y.map((value, i) => value + dt * k1[i]);
    }
    // 经典四阶 Runge–Kutta
    const half = dt / 2;
    const k1 = derivative(y);
    const y2 = y.map((value, i) => value + half * k1[i]);
    const k2 = derivative(y2);
    const y3 = y.map((value, i) => value + half * k2[i]);
    const k3 = derivative(y3);
    const y4 = y.map((value, i) => value + dt * k3[i]);
    const k4 = derivative(y4);
    return y.map((value, i) => value + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

export interface IntegrateVectorOptions {
    readonly y0: readonly number[];
    readonly derivative: VectorDerivative;
    readonly kind: VectorSolverKind;
    /** 相邻输出样本之间的物理时长 (s) */
    readonly dt: number;
    /** 输出样本数（含 t=0，共 samples 个点） */
    readonly samples: number;
    /** 每个输出间隔内的内部子步数（默认 1） */
    readonly substeps?: number;
    /**
     * 每个**内部步**之后调用，返回替换后的状态。
     *
     * 用于事件处理（触地冲量、碰撞冲量）与约束投影（钉死、导轨）。之所以放在内部步
     * 而不是输出步，是为了让事件时间分辨率随子步加密而提高（分辨率 = dt/substeps）。
     */
    readonly onStep?: (y: readonly number[], time: number, index: number) => readonly number[];
    /** 中止条件（仅在输出点判定，命中则该点作为末点） */
    readonly stop?: (y: readonly number[], time: number) => boolean;
}

export interface IntegrateVectorResult {
    /** 每个输出点的状态（只读快照） */
    readonly states: readonly (readonly number[])[];
    readonly times: readonly number[];
    /** 实际执行的内部步数 */
    readonly stepCount: number;
    /** 是否完整走完全部输出样本 */
    readonly completed: boolean;
}

/** 按固定输出节拍积分（含事件钩子），返回每个输出点的状态 */
export function integrateVector(options: IntegrateVectorOptions): IntegrateVectorResult {
    const { y0, derivative, kind, dt, samples } = options;
    const substeps = options.substeps ?? 1;
    if (!Number.isInteger(samples) || samples < 2) throw new RangeError('samples 必须为 ≥2 的整数');
    if (!(dt > 0) || !Number.isFinite(dt)) throw new RangeError('dt 必须为正的有限数');
    if (!Number.isInteger(substeps) || substeps < 1) throw new RangeError('substeps 必须为 ≥1 的整数');
    if (y0.length === 0) throw new RangeError('初始状态不能为空');

    const h = dt / substeps;
    const states: number[][] = [];
    const times: number[] = [];
    let y: readonly number[] = y0.slice();
    let stepCount = 0;

    states.push(y.slice());
    times.push(0);
    if (options.stop?.(y, 0)) return { states, times, stepCount, completed: true };

    for (let i = 1; i < samples; i++) {
        for (let k = 0; k < substeps; k++) {
            y = vectorStep(kind, y, h, derivative);
            stepCount += 1;
            if (options.onStep) y = options.onStep(y, i * dt - (substeps - 1 - k) * h, stepCount);
        }
        states.push(y.slice());
        times.push(i * dt);
        if (options.stop?.(y, i * dt)) break;
    }

    return { states, times, stepCount, completed: states.length === samples };
}
