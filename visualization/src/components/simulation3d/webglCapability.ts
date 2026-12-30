/**
 * WebGL 能力探测 (WP05 渲染可靠性专项)
 *
 * 目的：把「浏览器到底能不能给我们一个 WebGL 上下文」从**运行时抛异常**提前成
 * **可判定的探测结果**。原实现直接 `new THREE.WebGLRenderer()`，在无 GPU / 禁用
 * WebGL / 驱动黑名单的环境里抛错 → ErrorBoundary 兜底回退 2D，但：
 *   1. 用户看到的是「渲染出错」，不是「你的浏览器/设备不支持 3D」；
 *   2. 每个 3D 场景都要重新踩一次同样的异常（失败不可记忆）；
 *   3. 异常发生在 React 渲染期，堆栈里看不出根因。
 *
 * 探测本身会真的创建一个上下文（这是唯一可靠的判定方式），但**立即**用
 * `WEBGL_lose_context` 释放，不把探测用的上下文留在 GPU 上 —— 否则一次探测就
 * 白占一个上下文配额（浏览器通常只给 8～16 个）。
 */

/** 探测结果。version = 0 表示两个版本都拿不到上下文。 */
export interface WebGLSupport {
    supported: boolean;
    /** 可用的最高 WebGL 版本；0 = 不可用 */
    version: 2 | 1 | 0;
    /** 不支持时的可读原因（直接用于界面提示） */
    reason?: string;
}

export interface WebGLProbeOptions {
    /** 注入 canvas 工厂（供测试构造「无 GL」环境） */
    createCanvas?: () => HTMLCanvasElement | null;
    /** 是否复用上一次探测结果（默认复用；测试可关掉） */
    useCache?: boolean;
}

/** 探测用上下文属性：只要能创建即可，不要额外占资源 */
const PROBE_ATTRIBUTES: WebGLContextAttributes = {
    alpha: true,
    depth: false,
    stencil: false,
    antialias: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    failIfMajorPerformanceCaveat: false
};

let cached: WebGLSupport | null = null;

function releaseContext(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    try {
        const lose = gl.getExtension('WEBGL_lose_context');
        lose?.loseContext();
    } catch {
        // 部分实现不提供该扩展；上下文由 GC 回收即可
    }
}

function createDefaultCanvas(): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    try {
        return document.createElement('canvas');
    } catch {
        return null;
    }
}

function tryContext(
    canvas: HTMLCanvasElement,
    kind: 'webgl2' | 'webgl'
): { gl: WebGLRenderingContext | WebGL2RenderingContext | null; error?: string } {
    try {
        const gl = canvas.getContext(kind, PROBE_ATTRIBUTES) as WebGLRenderingContext | WebGL2RenderingContext | null;
        return { gl };
    } catch (error) {
        return { gl: null, error: error instanceof Error ? error.message : String(error) };
    }
}

/**
 * 探测当前环境能否创建 WebGL 上下文。结果默认缓存（同一次会话内不重复探测），
 * 因为设备能力在同一页面生命周期内不会变化。
 */
export function probeWebGLSupport(options: WebGLProbeOptions = {}): WebGLSupport {
    const useCache = options.useCache ?? true;
    if (useCache && cached) return cached;

    const canvas = (options.createCanvas ?? createDefaultCanvas)();
    if (!canvas) {
        const result: WebGLSupport = { supported: false, version: 0, reason: '当前环境没有可用的画布，无法初始化 3D' };
        if (useCache) cached = result;
        return result;
    }

    const attempt2 = tryContext(canvas, 'webgl2');
    if (attempt2.gl) {
        releaseContext(attempt2.gl);
        const result: WebGLSupport = { supported: true, version: 2 };
        if (useCache) cached = result;
        return result;
    }

    const attempt1 = tryContext(canvas, 'webgl');
    if (attempt1.gl) {
        releaseContext(attempt1.gl);
        const result: WebGLSupport = { supported: true, version: 1 };
        if (useCache) cached = result;
        return result;
    }

    const detail = attempt2.error ?? attempt1.error;
    const result: WebGLSupport = {
        supported: false,
        version: 0,
        reason: detail
            ? `WebGL 初始化失败：${detail}`
            : '当前浏览器或显卡驱动未启用 WebGL，3D 器材不可用（已回退 2D 板书）'
    };
    if (useCache) cached = result;
    return result;
}

/** 清空缓存 —— 供「重试 3D」按钮与测试使用。 */
export function resetWebGLProbeCache(): void {
    cached = null;
}

/** 探测结果的可读文案（界面直接用）。 */
export function describeWebGLSupport(support: WebGLSupport): string {
    return support.supported ? `WebGL ${support.version}` : (support.reason ?? 'WebGL 不可用');
}

/**
 * 渲染性能档位 —— 低端设备降级通道。
 *
 * 与 `shadowQuality` 的分档信号同源（逻辑核数），但用途不同：
 *   shadowQuality 决定阴影贴图尺寸，本函数决定**是否启用昂贵特性**
 *   （环境反射 PMREM、透射玻璃、像素比上限）。
 *
 * 判定缺失/非法（jsdom、SSR）→ medium，与基线行为一致。
 */
export type RenderPerfTier = 'low' | 'medium' | 'high';

export function detectRenderPerfTier(hardwareConcurrency?: number): RenderPerfTier {
    const cores = hardwareConcurrency;
    if (typeof cores !== 'number' || !Number.isFinite(cores) || cores <= 0) return 'medium';
    if (cores <= 4) return 'low';
    if (cores >= 8) return 'high';
    return 'medium';
}

/** 从当前环境读取性能档位（无 navigator 时回落 medium）。 */
export function currentRenderPerfTier(): RenderPerfTier {
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined;
    return detectRenderPerfTier(cores);
}

/**
 * 像素比上限 —— 低端设备压到 1，避免 4K 屏 + 弱 GPU 每帧填充率爆掉。
 * 与 `StageRenderer` 原 `Math.min(devicePixelRatio, 2)` 保持上限一致。
 */
export function pixelRatioCap(tier: RenderPerfTier): number {
    return tier === 'low' ? 1 : 2;
}

/**
 * 是否启用昂贵材质特性（透射玻璃 / 环境反射）。
 * 低端设备关闭：透射会额外跑一遍 screen-space refraction pass。
 */
export function supportsExpensiveMaterial(tier: RenderPerfTier): boolean {
    return tier !== 'low';
}
