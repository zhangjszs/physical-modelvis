// 内部 v1：各来源先统一为 SI；x 向右、y 向上，悬点为原点。
// 摆角从向下竖直线朝 +x 为正。此文件不依赖引擎或渲染器。
export const PENDULUM_BOB = 'pendulum:bob';
export const PENDULUM_UNITS = Object.freeze({ position: 'm', velocity: 'm/s', angle: 'rad' } as const);

export type Channel<T> =
    { readonly kind: 'value'; readonly value: T } | { readonly kind: 'missing' } | { readonly kind: 'unknown-unit' };

export interface PendulumVector {
    readonly x: number;
    readonly y: number;
}

export interface PendulumChannels {
    readonly position: Channel<PendulumVector>;
    readonly velocity: Channel<PendulumVector>;
    readonly angle: Channel<number>;
}

export interface PendulumSource {
    readonly windowS: readonly [number, number];
    /** 返回该来源在指定时刻的独立快照；不得写入求解或渲染状态。 */
    readChannels(timeS: number): PendulumChannels;
}

export interface PendulumDescriptor {
    readonly version: 1;
    readonly runId: number;
    readonly entityId: typeof PENDULUM_BOB;
    readonly windowS: readonly [number, number];
    readonly units: typeof PENDULUM_UNITS;
}

export type PendulumRead =
    | { readonly kind: 'frame'; readonly runId: number; readonly timeS: number; readonly channels: PendulumChannels }
    | { readonly kind: 'stale-run' | 'unknown-entity' | 'invalid-time' | 'out-of-range' };

export interface PendulumProvider {
    readonly descriptor: PendulumDescriptor | null;
    read(runId: number, entityId: string, timeS: number): PendulumRead;
}

/** 装配层持有发布句柄；2D/3D/图表将只拿到 provider。 */
export function createPendulumSession() {
    let latestRequest = 0;
    let current: { descriptor: PendulumDescriptor; source: PendulumSource } | undefined;

    const provider: PendulumProvider = {
        get descriptor() {
            return current?.descriptor ?? null;
        },
        read(runId, entityId, timeS) {
            if (!current || runId !== current.descriptor.runId) return { kind: 'stale-run' };
            if (entityId !== PENDULUM_BOB) return { kind: 'unknown-entity' };
            if (!Number.isFinite(timeS)) return { kind: 'invalid-time' };
            const [first, last] = current.descriptor.windowS;
            if (timeS < first || timeS > last) return { kind: 'out-of-range' };
            return { kind: 'frame', runId, timeS, channels: current.source.readChannels(timeS) };
        }
    };

    return {
        provider,
        beginRun: () => ++latestRequest,
        clear() {
            ++latestRequest;
            current = undefined;
        },
        publish(runId: number, source: PendulumSource): boolean {
            if (runId === 0 || runId !== latestRequest || runId === current?.descriptor.runId) return false;
            const [first, last] = source.windowS;
            if (!Number.isFinite(first) || !Number.isFinite(last) || first > last) return false;
            current = {
                source,
                descriptor: Object.freeze({
                    version: 1,
                    runId,
                    entityId: PENDULUM_BOB,
                    windowS: Object.freeze([first, last] as const),
                    units: PENDULUM_UNITS
                })
            };
            return true;
        }
    };
}
