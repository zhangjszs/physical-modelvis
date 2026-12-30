/**
 * 自由实验台（WP07 增量 3 修正）— 误差表里"实测阶"的展示口径。
 *
 * 为什么需要单独一层：Euler/RK4 与解析解在**自由落体**这种多项式解上逐点只差
 * 舍入误差（实测 3.5e-14 m），此时 `observedOrder` 是两次舍入噪声之比，
 * 可能算出 −2.988 这种数值。把这个数直接摆在表格里会让学生（和评审）误以为
 * "RK4 是负数阶"。这里把"误差已到双精度极限"单独标出来，阶数不再显示数字。
 */

/** 判定"已达机器精度"的位置误差阈值（m）：双精度 1 ulp 约 2.2e-16，1000 ulp 留足余量 */
export const MACHINE_PRECISION_ERROR = 1e-12;

export interface ObservedOrderView {
    /** 表格里显示的文本（数字 / '机器精度' / '—'） */
    readonly text: string;
    /** 需要额外解释时的提示（null 表示无需解释） */
    readonly hint: string | null;
    /** 是否显示了有意义的数字阶数 */
    readonly numeric: boolean;
}

/** 把一条误差对比记录的"实测阶"翻译成可展示文本 */
export function describeObservedOrder(entry: {
    readonly maxPositionError: number;
    readonly observedOrder: number | null;
}): ObservedOrderView {
    const error = entry.maxPositionError;
    if (!(error > MACHINE_PRECISION_ERROR)) {
        return {
            text: '机器精度',
            hint: `最大位置误差 ${error.toExponential(2)} m 已达双精度极限，阶数无意义`,
            numeric: false
        };
    }
    const order = entry.observedOrder;
    if (order === null || !Number.isFinite(order)) return { text: '—', hint: null, numeric: false };
    if (order < -0.5) {
        return {
            text: '—',
            hint: `误差已接近机器精度（阶数测得 ${order.toFixed(3)}），阶数无意义`,
            numeric: false
        };
    }
    return { text: order.toFixed(3), hint: null, numeric: true };
}
