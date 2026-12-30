/**
 * WebGL 能力探测与降级分档 (WP05 渲染可靠性)
 *
 * 旧路径直接 `new THREE.WebGLRenderer()`：无 WebGL 时在渲染期抛错，靠 ErrorBoundary
 * 兜底 —— 用户看到「渲染出错」，且每个 3D 场景都要重踩一次。这里固化新契约：
 *   1. 探测在**不留下上下文**的前提下给出可用性（否则一次探测白占一个上下文配额）；
 *   2. 探测失败给出可读原因，界面直接展示；
 *   3. 低端设备降级通道（像素比上限 / 关闭透射与环境反射）是纯函数，可断言。
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import {
    detectRenderPerfTier,
    describeWebGLSupport,
    pixelRatioCap,
    probeWebGLSupport,
    resetWebGLProbeCache,
    supportsExpensiveMaterial
} from '../../src/components/simulation3d/webglCapability';

function fakeCanvas(contexts: Partial<Record<'webgl2' | 'webgl', unknown>>): HTMLCanvasElement {
    const loseContext = vi.fn();
    return {
        getContext: (kind: string) => {
            const value = contexts[kind as 'webgl2' | 'webgl'];
            if (!value) return null;
            return {
                ...(value as object),
                getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null)
            };
        }
    } as unknown as HTMLCanvasElement;
}

describe('WebGL 能力探测', () => {
    afterEach(() => resetWebGLProbeCache());

    it('有 webgl2 → supported / version=2，并立刻释放探测上下文', () => {
        const loseContext = vi.fn();
        const canvas = {
            getContext: (kind: string) => (kind === 'webgl2' ? { getExtension: () => ({ loseContext }) } : null)
        } as unknown as HTMLCanvasElement;
        const result = probeWebGLSupport({ createCanvas: () => canvas, useCache: false });
        expect(result).toEqual({ supported: true, version: 2 });
        expect(loseContext).toHaveBeenCalledTimes(1);
    });

    it('只有 webgl1 → supported / version=1', () => {
        const result = probeWebGLSupport({
            createCanvas: () => fakeCanvas({ webgl: {} }),
            useCache: false
        });
        expect(result.supported).toBe(true);
        expect(result.version).toBe(1);
    });

    it('两个版本都拿不到 → 不支持，并给出可读原因', () => {
        const result = probeWebGLSupport({ createCanvas: () => fakeCanvas({}), useCache: false });
        expect(result.supported).toBe(false);
        expect(result.version).toBe(0);
        expect(result.reason).toMatch(/WebGL/);
        expect(describeWebGLSupport(result)).toMatch(/WebGL/);
    });

    it('getContext 抛错也不崩，转成不支持', () => {
        const canvas = {
            getContext: () => {
                throw new Error('GPU process crashed');
            }
        } as unknown as HTMLCanvasElement;
        const result = probeWebGLSupport({ createCanvas: () => canvas, useCache: false });
        expect(result.supported).toBe(false);
        expect(result.reason).toContain('GPU process crashed');
    });

    it('结果默认缓存：同一会话不重复探测', () => {
        const createCanvas = vi.fn(() => fakeCanvas({ webgl2: {} }));
        const first = probeWebGLSupport({ createCanvas });
        const second = probeWebGLSupport({ createCanvas });
        expect(first).toBe(second);
        expect(createCanvas).toHaveBeenCalledTimes(1);
        resetWebGLProbeCache();
        probeWebGLSupport({ createCanvas });
        expect(createCanvas).toHaveBeenCalledTimes(2);
    });

    it('无 document（SSR/测试）时安全返回不支持', () => {
        const result = probeWebGLSupport({ createCanvas: () => null, useCache: false });
        expect(result.supported).toBe(false);
    });
});

describe('渲染性能分档与降级', () => {
    it('核数分档：≤4 低端 / 5–7 中端 / ≥8 高端', () => {
        expect(detectRenderPerfTier(2)).toBe('low');
        expect(detectRenderPerfTier(4)).toBe('low');
        expect(detectRenderPerfTier(6)).toBe('medium');
        expect(detectRenderPerfTier(8)).toBe('high');
    });

    it('信号缺失回落 medium（与基线行为一致）', () => {
        expect(detectRenderPerfTier(undefined)).toBe('medium');
        expect(detectRenderPerfTier(0)).toBe('medium');
        expect(detectRenderPerfTier(Number.NaN)).toBe('medium');
    });

    it('低端设备像素比压到 1，其余保持 2 上限', () => {
        expect(pixelRatioCap('low')).toBe(1);
        expect(pixelRatioCap('medium')).toBe(2);
        expect(pixelRatioCap('high')).toBe(2);
    });

    it('低端设备关闭透射玻璃与环境反射（省掉一次屏幕空间折射 pass）', () => {
        expect(supportsExpensiveMaterial('low')).toBe(false);
        expect(supportsExpensiveMaterial('medium')).toBe(true);
        expect(supportsExpensiveMaterial('high')).toBe(true);
    });
});
