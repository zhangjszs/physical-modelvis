import type {
    ExperimentSimulation,
    PlaybackController,
    PlaybackFrame,
    PlaybackOptions,
    PlaybackState
} from '../types.js';
import type { FreeLabConfig } from './config.js';
import { sampleBodiesAt } from './simulation.js';

/**
 * WP07 增量 2 — 回放层（`PlaybackController` 层）
 *
 * 关键约束：**回放不积分**。所有帧都由 `sampleBodiesAt` 在已有轨迹上插值得到，
 * 拖时间轴不会改变物理，也不会产生"回放路径与求解路径不同"的第二真源。
 *
 * 可测试性设计：`tick/pause/seek` 全部返回**新的** `PlaybackState`（不可变），
 * 不依赖定时器与真实时钟 —— 墙钟增量由调用方传入（`tick(wallClockDt)`），
 * 因此同一串调用序列在任何机器上得到同一状态序列（测试逐帧断言）。
 */

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

export function createFreeLabPlayback(
    config: FreeLabConfig,
    simulation: ExperimentSimulation,
    options: PlaybackOptions = {}
): PlaybackController {
    const duration = simulation.meta.duration;
    const loop = options.loop ?? false;
    let state: PlaybackState = {
        time: clamp(options.startTime ?? 0, 0, duration),
        playing: false,
        speed: options.speed ?? 1,
        loop,
        finished: false
    };

    const withTime = (time: number): PlaybackState => {
        const clamped = clamp(time, 0, duration);
        return {
            ...state,
            time: clamped,
            finished: !loop && clamped >= duration && duration > 0
        };
    };

    const frame = (): PlaybackFrame => ({
        time: state.time,
        progress: duration > 0 ? state.time / duration : 0,
        bodies: sampleBodiesAt(config, simulation, state.time).map(body => ({
            bodyId: body.bodyId,
            position: body.position,
            velocity: body.velocity
        }))
    });

    const controller: PlaybackController = {
        duration,
        get state() {
            return state;
        },
        play() {
            state = { ...state, playing: true, finished: false };
            return state;
        },
        pause() {
            state = { ...state, playing: false };
            return state;
        },
        toggle() {
            return state.playing ? controller.pause() : controller.play();
        },
        seek(time: number) {
            state = withTime(time);
            return state;
        },
        setSpeed(speed: number) {
            state = { ...state, speed };
            return state;
        },
        tick(wallClockDt: number) {
            if (!state.playing || !(wallClockDt > 0)) return state;
            const next = state.time + wallClockDt * state.speed;
            if (next >= duration) {
                if (loop && duration > 0) state = { ...state, time: next % duration, finished: false };
                else state = { ...state, time: duration, playing: false, finished: true };
                return state;
            }
            state = { ...state, time: next };
            return state;
        },
        frame,
        frames(fps: number) {
            if (!(fps > 0)) throw new RangeError('fps 必须为正数');
            const count = Math.floor(duration * fps);
            const out: PlaybackFrame[] = [];
            for (let i = 0; i <= count; i++) {
                const time = clamp(i / fps, 0, duration);
                out.push({
                    time,
                    progress: duration > 0 ? time / duration : 0,
                    bodies: sampleBodiesAt(config, simulation, time).map(body => ({
                        bodyId: body.bodyId,
                        position: body.position,
                        velocity: body.velocity
                    }))
                });
            }
            return out;
        }
    };
    return controller;
}
