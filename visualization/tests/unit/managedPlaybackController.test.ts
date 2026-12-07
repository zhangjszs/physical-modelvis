import { describe, expect, it } from 'vitest';
import { createManagedPlaybackController } from '../../src/scientific/managedPlaybackController';
import type { PendulumSource } from '../../src/scientific/pendulumProvider';

function harness() {
    const a = { name: 'A' };
    const b = { name: 'B' };
    let now = 0;
    let id = 0;
    const pending = new Map<number, () => void>();
    const state = {
        appMode: 'scenes',
        currentScene: 'projectile',
        simulationResult: a,
        currentTime: 0,
        isPlaying: false
    };
    const publications: number[] = [];
    const controller = createManagedPlaybackController<typeof a, number, { time: number }>({
        clock: {
            nowMs: () => now,
            request: fn => {
                pending.set(++id, fn);
                return id;
            },
            cancel: token => {
                pending.delete(token);
            }
        },
        getState: () => state,
        sampleProjectile: (_result, time) => time,
        onFrame: (_result, frame) => {
            state.currentTime = frame.timeS;
            state.isPlaying = frame.playing;
            publications.push(frame.runId);
        }
    });
    const advance = (ms: number) => {
        now += ms;
        const callbacks = [...pending.values()];
        pending.clear();
        for (const fn of callbacks) fn();
    };
    const start = (result: typeof a) => {
        controller.resetScene();
        state.simulationResult = result;
        state.currentTime = 0;
        return controller.start('projectile', result, [0, 1, 10], 1);
    };
    return { a, b, state, controller, pending, publications, advance, start, setNow: (ms: number) => (now = ms) };
}

describe('managed playback controller', () => {
    it('shares the same sample across readers but rejects a different time, result, or host mode', () => {
        const { a, b, state, controller, start, advance } = harness();
        expect(start(a)).toBe(true);
        controller.timeline.play();
        advance(500);
        const frame = controller.read('projectile', a, 0.5);
        expect(frame).toMatchObject({ scene: 'projectile', timeS: 0.5, sample: 0.5 });
        expect(controller.read('projectile', a, 0.5)).toBe(frame);
        expect(controller.read('projectile', a, 0.4)).toBeNull();
        expect(controller.read('projectile', b, 0.5)).toBeNull();
        state.appMode = 'composition';
        expect(controller.read('projectile', a, 0.5)).toBeNull();
    });

    it('rejects a cancelled callback after A → B → the same A object', () => {
        const { a, b, controller, start, pending, publications, setNow, state } = harness();
        expect(start(a)).toBe(true);
        const first = controller.read('projectile', a, 0);
        controller.timeline.play();
        const staleCallback = [...pending.values()][0]!;
        expect(start(b)).toBe(true);
        expect(start(a)).toBe(true);
        const current = controller.read('projectile', a, 0);
        expect(current?.runId).toBeGreaterThan(first!.runId);
        const count = publications.length;
        setNow(500);
        staleCallback();
        expect(publications).toHaveLength(count);
        expect(state.currentTime).toBe(0);
        expect(controller.read('projectile', a, 0)).toBe(current);
    });

    it('clears pendulum frames and the saved demo return state at a scene change', () => {
        const { a, state, controller } = harness();
        const source: PendulumSource = {
            windowS: [0, 2],
            readChannels: () => ({
                position: { kind: 'missing' },
                velocity: { kind: 'unknown-unit' },
                angle: { kind: 'value', value: 0 }
            })
        };
        state.currentScene = 'simple-pendulum';
        controller.rememberDemoRestore({ time: 0.75 });
        expect(controller.start('simple-pendulum', a, [0, 2], 1, source)).toBe(true);
        expect(controller.read('simple-pendulum', a, 0)).toMatchObject({ channels: source.readChannels(0) });
        expect(controller.takeDemoRestore()).toEqual({ time: 0.75 });
        expect(controller.takeDemoRestore()).toBeNull();
        controller.rememberDemoRestore({ time: 1 });
        controller.resetScene();
        expect(controller.read('simple-pendulum', a, 0)).toBeNull();
        expect(controller.timeline.view.getSnapshot()).toBeNull();
        expect(controller.takeDemoRestore()).toBeNull();
    });

    it('freezes at the last displayed frame when hidden and detaches its visibility listener', () => {
        const { a, start, advance, state, controller, setNow } = harness();
        const visibility = Object.assign(new EventTarget(), { visibilityState: 'visible' });
        const change = () => visibility.dispatchEvent(new Event('visibilitychange'));
        const detach = controller.bindVisibility(visibility);
        expect(start(a)).toBe(true);
        controller.timeline.play();
        advance(200);
        setNow(300);
        visibility.visibilityState = 'hidden';
        change();
        expect(state.isPlaying).toBe(false);
        advance(5000);
        visibility.visibilityState = 'visible';
        change();
        expect(state.currentTime).toBe(0.2);
        detach();
        controller.timeline.play();
        visibility.visibilityState = 'hidden';
        change();
        expect(state.isPlaying).toBe(true);
    });
});
