import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureBoardPng, captureChartPng, resolveScreenshotTarget } from '../../src/analysis/analysisScreenshot';

/** 1×1 红色 / 蓝色 PNG（含合法签名、IHDR、IDAT、IEND） */
const RED_PNG = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4o6EBAAMQAS0ujiXaAAAAAElFTkSuQmCC'),
    char => char.charCodeAt(0)
);
const BLUE_PNG = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPQCLgDAAH4AVXSujU3AAAAAElFTkSuQmCC'),
    char => char.charCodeAt(0)
);
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function pngMeta(bytes: Uint8Array): { width: number; height: number } {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20) };
}

function stage(html: string): HTMLElement {
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.appendChild(host);
    return host;
}

function boardCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.toBlob = callback => callback(new Blob([RED_PNG], { type: 'image/png' }));
    return canvas;
}

afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('C12：分析截图按实际渲染模式与画布来源判定', () => {
    it('3D 模式：只有 WebGL 画布时回退图表，并说明 preserveDrawingBuffer 原因', () => {
        stage(
            '<div class="stage-viewport" data-render-mode="3d"><div class="projectile-3d-stage"><canvas width="640" height="360"></canvas></div></div>'
        );
        const target = resolveScreenshotTarget();
        expect(target.kind).toBe('chart');
        if (target.kind === 'chart') expect(target.reason).toContain('preserveDrawingBuffer');
    });

    it('2D 模式：即使常驻 3D 容器还在，也截取 2D 板书画布（旧守卫恒真的回归）', () => {
        const host = stage(
            '<div class="stage-viewport" data-render-mode="2d">' +
                '<div class="projectile-3d-stage"><canvas width="640" height="360"></canvas></div>' +
                '<div class="canvas-wrapper"><canvas width="826" height="413"></canvas></div>' +
                '</div>'
        );
        const canvas = host.querySelector<HTMLCanvasElement>('.canvas-wrapper canvas')!;
        const target = resolveScreenshotTarget();
        expect(target.kind).toBe('board');
        if (target.kind === 'board') expect(target.canvas).toBe(canvas);
    });

    it('2D 模式：无板画布时给出对应的实际原因，不冒充 3D', () => {
        stage('<div class="stage-viewport" data-render-mode="2d"></div>');
        const target = resolveScreenshotTarget();
        expect(target.kind).toBe('chart');
        if (target.kind === 'chart') {
            expect(target.reason).toContain('未检测到可截取的 2D 板书画布');
            expect(target.reason).not.toContain('preserveDrawingBuffer');
        }
    });
});

describe('C12：2D 导出产物可用且与图表导出不同', () => {
    it('2D 板画布 toBlob 直接产出的 PNG 可打开，且字节与图表 PNG 不同', async () => {
        const host = stage(
            '<div class="stage-viewport" data-render-mode="2d"><div class="canvas-wrapper"></div></div>'
        );
        const canvas = boardCanvas(826, 413);
        host.querySelector('.canvas-wrapper')!.appendChild(canvas);

        const board = await captureBoardPng();
        expect(board).toBeTruthy();
        const boardBytes = new Uint8Array(await board!.arrayBuffer());
        expect([...boardBytes.slice(0, 8)]).toEqual(PNG_SIGNATURE);
        expect(pngMeta(boardBytes)).toEqual({ width: 1, height: 1 });

        // 图表导出走 SVG → canvas 路径，用不同字节的真实 PNG 模拟
        vi.stubGlobal(
            'Image',
            class {
                onload: (() => void) | null = null;
                onerror: (() => void) | null = null;
                set src(_value: string) {
                    queueMicrotask(() => this.onload?.());
                }
            }
        );
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
            () =>
                ({
                    scale: () => undefined,
                    fillStyle: '',
                    fillRect: () => undefined,
                    drawImage: () => undefined
                }) as unknown as CanvasRenderingContext2D
        );
        vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback =>
            callback(new Blob([BLUE_PNG], { type: 'image/png' }))
        );

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const chart = await captureChartPng(svg);
        expect(chart).toBeTruthy();
        const chartBytes = new Uint8Array(await chart!.arrayBuffer());
        expect([...chartBytes.slice(0, 8)]).toEqual(PNG_SIGNATURE);
        expect(pngMeta(chartBytes)).toEqual({ width: 1, height: 1 });

        expect(boardBytes).not.toEqual(chartBytes);
    });
});
