import type { RenderPrimitive, RenderScene, Vector2D } from 'physics-core';

/**
 * 自由实验台（WP07 增量 3）— 2D Canvas 绘制。
 *
 * 本模块只消费引擎的**与框架无关图元**（`RenderScene`：circle/line/polyline/arrow/
 * text/marker），不做任何物理计算，也不集成 React：换 Three.js 或导出 SVG 时
 * 只需要另一个解释器，图元本身不动（契约见 `RenderingAdapter`）。
 *
 * 坐标：引擎是 `cartesian-y-up`（y 向上），Canvas 是 y 向下 —— 投影函数负责翻转，
 * 并保持等比缩放（不拉伸圆），多余空间居中留白。
 */

export interface ScreenPoint {
    readonly x: number;
    readonly y: number;
}

export interface CanvasProjection {
    readonly scale: number;
    readonly offsetX: number;
    readonly offsetY: number;
    readonly width: number;
    readonly height: number;
    readonly toScreen: (point: Vector2D) => ScreenPoint;
    readonly toModel: (x: number, y: number) => Vector2D;
}

/** 视口 → 屏幕投影（等比、居中；viewport 退化时兜底 1:1） */
export function createProjection(viewport: RenderScene['viewport'], width: number, height: number): CanvasProjection {
    const spanX = Math.max(viewport.maxX - viewport.minX, 1e-6);
    const spanY = Math.max(viewport.maxY - viewport.minY, 1e-6);
    const scale = Math.min(width / spanX, height / spanY);
    const offsetX = (width - spanX * scale) / 2;
    const offsetY = (height - spanY * scale) / 2;
    return {
        scale,
        offsetX,
        offsetY,
        width,
        height,
        toScreen: point => ({
            x: offsetX + (point.x - viewport.minX) * scale,
            y: height - offsetY - (point.y - viewport.minY) * scale
        }),
        toModel: (x, y) => ({
            x: viewport.minX + (x - offsetX) / scale,
            y: viewport.minY + (height - offsetY - y) / scale
        })
    };
}

export interface FitSpan {
    readonly x: number;
    readonly y: number;
}

/** 默认最小视野（米）：自由落体的轨迹是一条竖线，x 方向若只按内容取景会缩到 ±0.5 m */
export const FREE_LAB_MIN_FIT_SPAN: FitSpan = { x: 4, y: 3 };

/**
 * 取景：内容包围盒 ∪ 参考点 ∪ 最小视野，再留 8% 边距。
 *
 * 为什么需要它（验收 D6）：引擎的 `viewport` 只框住轨迹，竖直自由落体的 x 跨度是 0，
 * 于是视口退化成 x ∈ [-0.5, 0.5]，画布拖拽一出手就被夹住。这里给一个最小 4 m × 3 m
 * 的视野，并把"当前各体位置"并进来 —— 拖拽过程中视野随物体自动扩张，松手重解后由
 * 引擎内容包围盒接管。纯函数，可在 Node 里逐值断言。
 */
export function fitViewport(
    base: RenderScene['viewport'],
    points: readonly Vector2D[] = [],
    minSpan: FitSpan = FREE_LAB_MIN_FIT_SPAN
): RenderScene['viewport'] {
    let minX = base.minX;
    let maxX = base.maxX;
    let minY = base.minY;
    let maxY = base.maxY;
    for (const point of points) {
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
        minX = Math.min(minX, point.x);
        maxX = Math.max(maxX, point.x);
        minY = Math.min(minY, point.y);
        maxY = Math.max(maxY, point.y);
    }
    if (maxX - minX < minSpan.x) {
        const center = (minX + maxX) / 2;
        minX = center - minSpan.x / 2;
        maxX = center + minSpan.x / 2;
    }
    if (maxY - minY < minSpan.y) {
        const center = (minY + maxY) / 2;
        minY = center - minSpan.y / 2;
        maxY = center + minSpan.y / 2;
    }
    const marginX = (maxX - minX) * 0.08;
    const marginY = (maxY - minY) * 0.08;
    return { minX: minX - marginX, maxX: maxX + marginX, minY: minY - marginY, maxY: maxY + marginY };
}

export interface FreeLabCanvasTheme {
    readonly background: string;
    readonly grid: string;
    readonly axis: string;
    readonly text: string;
    readonly textMuted: string;
    readonly readoutBg: string;
    readonly readoutBorder: string;
    readonly trail: string;
    readonly selection: string;
    /** 语义角色 → 颜色（渲染图元只给角色，配色由主题定） */
    readonly role: Readonly<Record<string, string>>;
}

/** 深浅两套画布配色（与 styles.css 的设计令牌同色系，但不依赖 CSS 变量） */
export const FREE_LAB_CANVAS_THEMES: Readonly<Record<'dark' | 'light', FreeLabCanvasTheme>> = {
    dark: {
        background: '#0f172a',
        grid: '#1e293b',
        axis: '#334155',
        text: '#e2e8f0',
        textMuted: '#94a3b8',
        readoutBg: 'rgba(15, 23, 42, 0.82)',
        readoutBorder: 'rgba(148, 163, 184, 0.34)',
        trail: 'rgba(96, 165, 250, 0.55)',
        selection: '#facc15',
        role: {
            body: '#60a5fa',
            ground: '#94a3b8',
            spring: '#fbbf24',
            force: '#f87171',
            guide: '#64748b',
            measure: '#38bdf8',
            label: '#e2e8f0'
        }
    },
    light: {
        background: '#eaf4ff',
        grid: '#d8e6f5',
        axis: '#b8cbe0',
        text: '#0f172a',
        textMuted: '#475569',
        readoutBg: 'rgba(255, 255, 255, 0.9)',
        readoutBorder: 'rgba(148, 163, 184, 0.5)',
        trail: 'rgba(37, 99, 235, 0.45)',
        selection: '#b45309',
        role: {
            body: '#2563eb',
            ground: '#475569',
            spring: '#d97706',
            force: '#dc2626',
            guide: '#94a3b8',
            measure: '#0284c7',
            label: '#0f172a'
        }
    }
};

/** 选一个"好看"的网格步长（1/2/5 × 10ⁿ），保证 40–160 px 一格 */
export function niceGridStep(spanModel: number, spanPx: number): number {
    if (!(spanModel > 0) || !(spanPx > 0)) return 1;
    const target = (spanModel / spanPx) * 70;
    const magnitude = Math.pow(10, Math.floor(Math.log10(target)));
    for (const factor of [1, 2, 5, 10]) {
        if (magnitude * factor >= target) return magnitude * factor;
    }
    return magnitude * 10;
}

const roleColor = (theme: FreeLabCanvasTheme, role: string, fallback: string): string => theme.role[role] ?? fallback;

function strokePrimitive(
    ctx: CanvasRenderingContext2D,
    projection: CanvasProjection,
    primitive: RenderPrimitive,
    theme: FreeLabCanvasTheme
): void {
    ctx.lineWidth = primitive.style.lineWidth ?? 2;
    ctx.strokeStyle = roleColor(theme, primitive.style.role, primitive.style.color);
    ctx.setLineDash(primitive.style.dashed ? [6, 5] : []);
    switch (primitive.kind) {
        case 'circle': {
            const center = projection.toScreen(primitive.center);
            const radius = Math.max(primitive.radius * projection.scale, 2);
            ctx.beginPath();
            ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
            ctx.fillStyle = roleColor(theme, primitive.style.role, primitive.style.color);
            ctx.globalAlpha = 0.22;
            ctx.fill();
            ctx.globalAlpha = 1;
            ctx.stroke();
            break;
        }
        case 'line': {
            const from = projection.toScreen(primitive.from);
            const to = projection.toScreen(primitive.to);
            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
            ctx.stroke();
            break;
        }
        case 'polyline': {
            ctx.beginPath();
            primitive.points.forEach((point, index) => {
                const screen = projection.toScreen(point);
                if (index === 0) ctx.moveTo(screen.x, screen.y);
                else ctx.lineTo(screen.x, screen.y);
            });
            ctx.stroke();
            break;
        }
        case 'arrow': {
            const from = projection.toScreen(primitive.from);
            const to = projection.toScreen(primitive.to);
            const angle = Math.atan2(to.y - from.y, to.x - from.x);
            const head = Math.max(7, (primitive.style.lineWidth ?? 2) * 4);
            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(to.x, to.y);
            ctx.lineTo(to.x - head * Math.cos(angle - Math.PI / 7), to.y - head * Math.sin(angle - Math.PI / 7));
            ctx.lineTo(to.x - head * Math.cos(angle + Math.PI / 7), to.y - head * Math.sin(angle + Math.PI / 7));
            ctx.closePath();
            ctx.fillStyle = roleColor(theme, primitive.style.role, primitive.style.color);
            ctx.fill();
            if (primitive.label) {
                ctx.setLineDash([]);
                ctx.fillStyle = theme.textMuted;
                ctx.font = '11px system-ui, sans-serif';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(primitive.label, to.x + 6, to.y - 8);
            }
            break;
        }
        case 'text': {
            const at = projection.toScreen(primitive.at);
            ctx.setLineDash([]);
            ctx.fillStyle = roleColor(theme, primitive.style.role, primitive.style.color);
            ctx.font = '12px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(primitive.text, at.x, at.y);
            break;
        }
        case 'marker': {
            const at = projection.toScreen(primitive.at);
            ctx.beginPath();
            ctx.moveTo(at.x - 5, at.y);
            ctx.lineTo(at.x + 5, at.y);
            ctx.moveTo(at.x, at.y - 5);
            ctx.lineTo(at.x, at.y + 5);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = theme.textMuted;
            ctx.font = '11px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(primitive.label, at.x, at.y - 8);
            break;
        }
    }
    ctx.setLineDash([]);
}

/** 画一块半透明读数框（canvas 上的"仪器贴纸"） */
function drawReadoutBox(
    ctx: CanvasRenderingContext2D,
    theme: FreeLabCanvasTheme,
    x: number,
    y: number,
    lines: readonly string[],
    align: 'above' | 'left'
): void {
    if (lines.length === 0) return;
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    const padding = 5;
    const lineHeight = 14;
    const boxWidth = Math.max(...lines.map(line => ctx.measureText(line).width)) + padding * 2;
    const boxHeight = lines.length * lineHeight + padding * 2;
    const left = align === 'above' ? x - boxWidth / 2 : x;
    const top = align === 'above' ? y - boxHeight : y;
    ctx.setLineDash([]);
    ctx.fillStyle = theme.readoutBg;
    ctx.fillRect(left, top, boxWidth, boxHeight);
    ctx.strokeStyle = theme.readoutBorder;
    ctx.lineWidth = 1;
    ctx.strokeRect(left, top, boxWidth, boxHeight);
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((line, index) => ctx.fillText(line, left + padding, top + padding + index * lineHeight));
}

export interface DrawFreeLabOptions {
    readonly scene: RenderScene;
    readonly width: number;
    readonly height: number;
    readonly theme: 'dark' | 'light';
    /** 轨迹尾迹（来自引擎 tracks 的投影，纯展示） */
    readonly trails?: readonly { readonly bodyId: string; readonly points: readonly Vector2D[] }[];
    /** 每体读数（贴在该物体上方） */
    readonly perBodyReadouts?: readonly { readonly bodyId: string; readonly lines: readonly string[] }[];
    /** 系统级读数（画布左上角 HUD） */
    readonly systemReadouts?: readonly string[];
    readonly selectedBodyId?: string | null;
    /**
     * 视口覆盖（默认用 `scene.viewport`）。
     *
     * 舞台会传 `fitViewport(...)` 的结果：绘制、网格、命中测试必须用**同一个**视口，
     * 否则"看到的位置"和"点得到的位置"会错位。
     */
    readonly viewport?: RenderScene['viewport'];
}

/** 画一帧（纯绘制：不读 store、不读时钟） */
export function drawFreeLabScene(ctx: CanvasRenderingContext2D, options: DrawFreeLabOptions): void {
    const { scene, width, height } = options;
    const theme = FREE_LAB_CANVAS_THEMES[options.theme];
    const viewport = options.viewport ?? scene.viewport;
    const projection = createProjection(viewport, width, height);

    ctx.setLineDash([]);
    ctx.fillStyle = theme.background;
    ctx.fillRect(0, 0, width, height);

    // 网格：步长按当前缩放选，保证格子在 40–160 px 之间
    const step = niceGridStep(viewport.maxX - viewport.minX, width);
    const startX = Math.ceil(viewport.minX / step) * step;
    const startY = Math.ceil(viewport.minY / step) * step;
    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= viewport.maxX; x += step) {
        const screen = projection.toScreen({ x, y: 0 });
        ctx.moveTo(screen.x, 0);
        ctx.lineTo(screen.x, height);
    }
    for (let y = startY; y <= viewport.maxY; y += step) {
        const screen = projection.toScreen({ x: 0, y });
        ctx.moveTo(0, screen.y);
        ctx.lineTo(width, screen.y);
    }
    ctx.stroke();

    // 坐标轴（原点在视口内才画）
    ctx.strokeStyle = theme.axis;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (viewport.minX <= 0 && viewport.maxX >= 0) {
        const originX = projection.toScreen({ x: 0, y: 0 }).x;
        ctx.moveTo(originX, 0);
        ctx.lineTo(originX, height);
    }
    if (viewport.minY <= 0 && viewport.maxY >= 0) {
        const originY = projection.toScreen({ x: 0, y: 0 }).y;
        ctx.moveTo(0, originY);
        ctx.lineTo(width, originY);
    }
    ctx.stroke();

    // 轨迹尾迹（先画，避免盖住器材）
    if (options.trails) {
        ctx.strokeStyle = theme.trail;
        ctx.lineWidth = 1.5;
        for (const trail of options.trails) {
            if (trail.points.length < 2) continue;
            ctx.beginPath();
            trail.points.forEach((point, index) => {
                const screen = projection.toScreen(point);
                if (index === 0) ctx.moveTo(screen.x, screen.y);
                else ctx.lineTo(screen.x, screen.y);
            });
            ctx.stroke();
        }
    }

    for (const primitive of scene.geometry) strokePrimitive(ctx, projection, primitive, theme);
    for (const primitive of scene.dynamic) strokePrimitive(ctx, projection, primitive, theme);

    // 选中高亮：在物体外圈画虚线环
    if (options.selectedBodyId) {
        const circle = scene.dynamic.find(
            primitive => primitive.kind === 'circle' && primitive.id === `body:${options.selectedBodyId}`
        );
        if (circle && circle.kind === 'circle') {
            const center = projection.toScreen(circle.center);
            ctx.strokeStyle = theme.selection;
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.arc(center.x, center.y, Math.max(circle.radius * projection.scale, 2) + 6, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
        }
    }

    // 逐体读数：贴在物体正上方
    for (const readout of options.perBodyReadouts ?? []) {
        const circle = scene.dynamic.find(
            primitive => primitive.kind === 'circle' && primitive.id === `body:${readout.bodyId}`
        );
        if (!circle || circle.kind !== 'circle') continue;
        const center = projection.toScreen(circle.center);
        const radiusPx = Math.max(circle.radius * projection.scale, 2);
        drawReadoutBox(ctx, theme, center.x, center.y - radiusPx - 10, readout.lines, 'above');
    }

    // 系统读数：左上角 HUD
    drawReadoutBox(ctx, theme, 10, 10, options.systemReadouts ?? [], 'left');
}

/** 命中测试：屏幕点落在哪个物体上（半径按投影放大 + 容差） */
export function hitTestBody(
    scene: RenderScene,
    projection: CanvasProjection,
    pointer: ScreenPoint,
    tolerancePx = 8
): string | null {
    let hit: string | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const primitive of scene.dynamic) {
        if (primitive.kind !== 'circle') continue;
        const center = projection.toScreen(primitive.center);
        const distance = Math.hypot(pointer.x - center.x, pointer.y - center.y);
        const radiusPx = Math.max(primitive.radius * projection.scale, 2) + tolerancePx;
        if (distance <= radiusPx && distance < bestDistance) {
            bestDistance = distance;
            hit = primitive.id.startsWith('body:') ? primitive.id.slice('body:'.length) : null;
        }
    }
    return hit;
}
