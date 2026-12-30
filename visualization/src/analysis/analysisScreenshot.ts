/**
 * 分析截图来源判定（WP06 C12 修复）
 *
 * 3D 舞台容器 `.projectile-3d-stage` 是常驻节点，不能据此判断「当前是否 2D」。
 * 这里按「实际渲染模式 + 画布来源」判断：
 *   - 2D 板书画布位于 `.stage-viewport .canvas-wrapper` 内（含 wide-board 嵌套），可直接 `toBlob`；
 *   - 3D 舞台的 WebGL 画布未开启 `preserveDrawingBuffer`，只能回退导出分析图表。
 */

export interface BoardScreenshotTarget {
    kind: 'board';
    canvas: HTMLCanvasElement;
}

export interface ChartScreenshotTarget {
    kind: 'chart';
    /** 不能截板画布的实际原因（直接用于提示文案） */
    reason: string;
}

export type ScreenshotTarget = BoardScreenshotTarget | ChartScreenshotTarget;

/** 按舞台的 `data-render-mode` 与画布来源决定截图对象 */
export function resolveScreenshotTarget(root?: ParentNode): ScreenshotTarget {
    const scope = root ?? (typeof document === 'undefined' ? null : document);
    if (!scope) return { kind: 'chart', reason: '当前环境不支持画布截图' };
    const viewport = scope.querySelector<HTMLElement>('.stage-viewport');
    const mode = viewport?.dataset.renderMode;
    const board = viewport?.querySelector<HTMLCanvasElement>('.canvas-wrapper canvas') ?? null;
    if (mode !== '3d' && board && board.width >= 2 && board.height >= 2) {
        return { kind: 'board', canvas: board };
    }
    if (mode === '3d' || scope.querySelector('.projectile-3d-stage canvas')) {
        return { kind: 'chart', reason: '3D 画布未开启 preserveDrawingBuffer，无法直接截取' };
    }
    return { kind: 'chart', reason: '当前画面未检测到可截取的 2D 板书画布' };
}

/** 2D 板书画布 → PNG；非 2D 模式或无有效画布时返回 null，由调用方回退图表 */
export async function captureBoardPng(root?: ParentNode): Promise<Blob | null> {
    const target = resolveScreenshotTarget(root);
    if (target.kind !== 'board') return null;
    return await new Promise<Blob | null>(resolve => target.canvas.toBlob(blob => resolve(blob), 'image/png'));
}

/** 把分析图表的 SVG 序列化为 PNG（不依赖新库） */
export async function captureChartPng(svg: SVGSVGElement | null): Promise<Blob | null> {
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const width = Math.max(320, Math.round(rect.width));
    const height = Math.max(200, Math.round(rect.height));
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const source = new XMLSerializer().serializeToString(clone);
    const image = new Image();
    const loaded = new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('svg render failed'));
    });
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
    await loaded;
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob | null>(resolve => canvas.toBlob(blob => resolve(blob), 'image/png'));
}
