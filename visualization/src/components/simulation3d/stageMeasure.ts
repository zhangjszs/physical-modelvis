/**
 * 舞台测量接口（测量尺 / 光电门的真实数据源）—— WP05
 *
 * 背景：原 `MeasurementToolbox` 用「视口像素 → 假定 100px = 1m」的换算，
 * 光电门更是拿**门在屏幕上的横坐标**去和「播放进度百分比」比大小决定何时触发
 * （见旧实现 `thresholdA = (gateA.pos.x - 50) / ...` 与 `normTime` 的比对）。
 * 那条链路和器材、相机、引擎全都无关 —— 换个视角读数就变，是被审计口径点名的
 * 「只改 UI、不接物理」。
 *
 * 本模块把测量建立在同一份真源上：
 *   - 空间：屏幕点经相机射线投到 **器材所在平面**（由 rig 声明），再按 rig 的
 *     米/世界单位换算，得到真实米数；
 *   - 时间：光电门穿越时刻由**引擎轨迹**逐帧世界位置与门位置的符号变化插值求出，
 *     速度取引擎在该时刻的速度大小。
 *
 * 纯函数部分（`analyzeGateCrossings` / `measureSpan`）不依赖 three 的渲染能力，
 * 可在 JSDOM 下直接单测。
 */

export type ApparatusPlane = 'xy' | 'xz';

/** 测量用的一帧：引擎时刻 + 世界坐标 + 速率 */
export interface MeasureSample {
    t: number;
    world: { x: number; y: number; z: number };
    /** 引擎速率 (m/s) */
    speed: number;
}

export interface GateDefinition {
    id: 'A' | 'B';
    world: { x: number; y: number; z: number };
}

export interface GateCrossing {
    gateId: 'A' | 'B';
    /** 穿越时刻 (s) */
    t: number;
    /** 引擎在该时刻的速率 (m/s) */
    speed: number;
    valid: boolean;
}

/**
 * 舞台向测量工具箱暴露的只读接口。由 EquipmentStage 每帧之外（参数/结果/尺寸变化时）
 * 刷新实现，`MeasurementToolbox` 只读它，不反向写物理。
 */
export interface StageMeasureApi {
    /** 屏幕坐标（client）→ 器材平面世界坐标 */
    screenToPlane(clientX: number, clientY: number): { x: number; y: number; z: number } | null;
    /** 世界坐标 → canvas 内像素坐标 */
    worldToScreen(point: { x: number; y: number; z: number }): { x: number; y: number; visible: boolean } | null;
    /** canvas 的视口矩形（client 坐标） */
    canvasRect(): { left: number; top: number; width: number; height: number };
    /** 世界单位 → 米（由 rig.worldScale 推导） */
    metersPerUnit(): number;
    /** 引擎轨迹的世界采样（缓存，随结果/参数变化重建） */
    samples(): readonly MeasureSample[];
    /** 器材平面 */
    plane(): ApparatusPlane;
    /** 当前物理时刻 */
    time(): number;
    /** 是否已有可测量的引擎结果 */
    ready(): boolean;
}

/** 向量点积（纯函数，避免为一行数学引入 three 依赖） */
function dot(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * 由轨迹采样求「运动方向单位向量」。
 * 取首末位移即可：光电门只需要一个投影轴，弯曲轨迹（圆周/抛体）上仍成立，
 * 因为门是固定的一条法线面，穿越判定只关心该轴上的符号变化。
 */
export function motionAxisOf(samples: readonly MeasureSample[]): { x: number; y: number; z: number } | null {
    if (samples.length < 2) return null;
    const first = samples[0]!;
    const last = samples[samples.length - 1]!;
    const dx = last.world.x - first.world.x;
    const dy = last.world.y - first.world.y;
    const dz = last.world.z - first.world.z;
    const length = Math.hypot(dx, dy, dz);
    if (!(length > 1e-9)) return null;
    return { x: dx / length, y: dy / length, z: dz / length };
}

/**
 * 光电门穿越分析（纯函数）。
 *
 * 对每个门：把轨迹点投影到运动轴上，得到相对门的有符号距离 s(t)。
 * 相邻两帧 s 变号即穿越，穿越时刻线性插值，速度取该区间的引擎速率插值。
 * 这也是真实光电门的工作原理 —— 挡光片掠过光轴，计时器记录光被遮住的区间。
 */
export function analyzeGateCrossings(
    samples: readonly MeasureSample[],
    gates: readonly GateDefinition[],
    axis: { x: number; y: number; z: number } | null = motionAxisOf(samples)
): GateCrossing[] {
    return gates.map(gate => {
        if (!axis || samples.length < 2) return { gateId: gate.id, t: NaN, speed: NaN, valid: false };
        const signed = (sample: MeasureSample): number =>
            dot(
                {
                    x: sample.world.x - gate.world.x,
                    y: sample.world.y - gate.world.y,
                    z: sample.world.z - gate.world.z
                },
                axis
            );
        let previousSigned = signed(samples[0]!);
        for (let i = 1; i < samples.length; i++) {
            const current = signed(samples[i]!);
            if ((previousSigned < 0 && current >= 0) || (previousSigned > 0 && current <= 0)) {
                const prev = samples[i - 1]!;
                const next = samples[i]!;
                const span = Math.abs(previousSigned) + Math.abs(current);
                const alpha = span > 1e-12 ? Math.abs(previousSigned) / span : 0;
                return {
                    gateId: gate.id,
                    t: prev.t + (next.t - prev.t) * alpha,
                    speed: prev.speed + (next.speed - prev.speed) * alpha,
                    valid: true
                };
            }
            previousSigned = current;
        }
        return { gateId: gate.id, t: NaN, speed: NaN, valid: false };
    });
}

/** 两门之间的真实测量量（纯函数） */
export interface DualGateResult {
    /** 两门间距 Δs (m) */
    distanceM: number;
    /** 两门穿越时间差 Δt (s) */
    deltaT: number;
    /** 由 Δv/Δt 得到的平均加速度 (m/s²) */
    accel: number;
    /** 平均速度 Δs/Δt (m/s) */
    averageSpeed: number;
    valid: boolean;
}

export function dualGateResult(
    crossingA: GateCrossing | undefined,
    crossingB: GateCrossing | undefined,
    distanceM: number
): DualGateResult {
    const valid =
        Boolean(crossingA?.valid && crossingB?.valid) &&
        Number.isFinite(crossingA!.t) &&
        Number.isFinite(crossingB!.t) &&
        Math.abs(crossingB!.t - crossingA!.t) > 1e-9;
    if (!valid) {
        return {
            distanceM: Number.isFinite(distanceM) ? distanceM : NaN,
            deltaT: NaN,
            accel: NaN,
            averageSpeed: NaN,
            valid: false
        };
    }
    const deltaT = Math.abs(crossingB!.t - crossingA!.t);
    return {
        distanceM,
        deltaT,
        accel: (crossingB!.speed - crossingA!.speed) / deltaT,
        averageSpeed: distanceM / deltaT,
        valid: true
    };
}

/** 两点间的真实空间距离（世界单位 → 米由 metersPerUnit 换算） */
export function measureSpan(
    a: { x: number; y: number; z: number },
    b: { x: number; y: number; z: number },
    metersPerUnit: number
): { lengthM: number; dxM: number; dyM: number; angleDeg: number } {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const lengthWorld = Math.hypot(dx, dy, dz) * metersPerUnit;
    return {
        lengthM: lengthWorld,
        dxM: Math.hypot(dx, dz) * metersPerUnit,
        dyM: Math.abs(dy) * metersPerUnit,
        angleDeg: ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360
    };
}

/**
 * 舞台测量数据源约定。
 *
 * 由 `SceneStage` 持有可变引用并同时交给 `EquipmentStage`（写入实现）与
 * `MeasurementToolbox`（读取），2D 模式下引用被清空 —— 工具箱只挂在 3D 分支，
 * 不会拿到过期的 3D 投影。用 ref 而不是 context，是为了让工具箱在
 * `simulationResult / currentTime` 变化时按已有订阅重算，不必额外广播。
 */
export type StageMeasureSink = { current: StageMeasureApi | null };
