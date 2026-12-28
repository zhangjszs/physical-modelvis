/**
 * 2D 板书统一布局系统。
 *
 * 目标：把每个场景各自硬编码的标题 / HUD / 图例 / 公式栏，收敛为一张
 * "教科书版面"：
 *
 *   ┌──────────────────────────────┐
 *   │ 标题 + 副标题（header）        │
 *   │ 读数条（readout，独立区域）     │
 *   │                              │
 *   │ 核心物理绘制区（plot）          │
 *   │                              │
 *   │ 图例（legend）                 │
 *   │ 公式与结论（formula）           │
 *   └──────────────────────────────┘
 *
 * 版面对 320×640 到 1920×1080 六档视口自适应：安全边距、字号、换行、
 * 读数条列数、图例行数都由实测文本宽度决定，不使用固定像素坐标。
 *
 * 本模块只负责"把文字放到哪里"，不读取、不推导任何物理量；数据仍由
 * 场景从 physics-core / SimulationResult 取得。
 */

import { roundRectPath } from './renderingUtils';

export interface BoardReadout {
    label: string;
    value: string;
    /** 数值颜色（物理量语义色）；缺省用正文色 */
    color?: string;
}

export interface BoardLegendItem {
    label: string;
    color: string;
    /** 线型：实线 / 虚线 / 点划线 / 色块 */
    style?: 'solid' | 'dashed' | 'dashdot' | 'swatch';
}

export interface BoardSpec {
    title: string;
    subtitle?: string;
    readouts?: readonly BoardReadout[];
    legend?: readonly BoardLegendItem[];
    /** 公式行（数学符号，已由场景格式化） */
    formula?: string;
    /** 结论 / 读图提示（可含公式推导结论） */
    conclusion?: string;
}

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface BoardZone extends Rect {
    /** 该区是否具有内容 */
    visible: boolean;
}

export interface BoardFonts {
    title: number;
    subtitle: number;
    readout: number;
    legend: number;
    formula: number;
    conclusion: number;
}

export interface BoardLayout {
    readonly width: number;
    readonly height: number;
    readonly isDark: boolean;
    readonly compact: boolean;
    readonly margin: number;
    readonly fonts: BoardFonts;
    /** 安全区（扣除边距） */
    readonly safe: Rect;
    readonly header: BoardZone;
    readonly readout: BoardZone;
    /** 核心物理绘制区：场景所有几何都必须在其中 */
    readonly plot: Rect;
    readonly legend: BoardZone;
    readonly formula: BoardZone;
    /** 绘制标题 / 读数 / 图例 / 公式结论（不含 plot 内容） */
    drawChrome(): void;
    /** 文本换行（依据当前 measured font） */
    wrap(text: string, maxWidth: number, font: string): string[];
    /** 单行自适应字号：返回不超过 maxWidth 的最大字号 */
    fitFont(text: string, maxWidth: number, preferred: number, min: number, weight?: string): number;
    /** 主题色 */
    colors: {
        text: string;
        muted: string;
        panel: string;
        border: string;
        accent: string;
    };
}

const FONT_STACK = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
const MONO_STACK = '"JetBrains Mono", "SFMono-Regular", Consolas, monospace';

function themeColors(isDark: boolean) {
    return {
        text: isDark ? '#e2e8f0' : '#1e293b',
        muted: isDark ? '#94a3b8' : '#64748b',
        panel: isDark ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.72)',
        border: isDark ? 'rgba(148,163,184,0.28)' : 'rgba(100,116,139,0.25)',
        accent: isDark ? '#38bdf8' : '#0284c7'
    };
}

/**
 * 按实际字体宽度换行。中文/公式没有空格时逐字断行，完整保留字符。
 * 调用方负责先设置 ctx.font。
 */
export function wrapBoardText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
    const source = text.trim();
    if (!source) return [];
    const lines: string[] = [];
    let line = '';
    const push = () => {
        if (line) lines.push(line);
        line = '';
    };
    for (const token of source.split(/\s+/)) {
        const combined = line ? `${line} ${token}` : token;
        if (measure(combined) <= maxWidth) {
            line = combined;
            continue;
        }
        push();
        for (const char of Array.from(token)) {
            if (line && measure(line + char) > maxWidth) push();
            line += char;
        }
    }
    push();
    return lines;
}

function packCells(
    cells: ReadonlyArray<{ text: string; width: number }>,
    maxWidth: number,
    gap: number
): Array<Array<{ text: string; width: number }>> {
    const rows: Array<Array<{ text: string; width: number }>> = [];
    let row: Array<{ text: string; width: number }> = [];
    let used = 0;
    for (const cell of cells) {
        const add = row.length ? gap : 0;
        if (row.length > 0 && used + add + cell.width > maxWidth) {
            rows.push(row);
            row = [];
            used = 0;
        }
        row.push(cell);
        used += (row.length > 1 ? gap : 0) + cell.width;
    }
    if (row.length) rows.push(row);
    return rows;
}

function zone(x: number, y: number, w: number, h: number, visible: boolean): BoardZone {
    return { x, y, w: Math.max(0, w), h: Math.max(0, h), visible };
}

/**
 * 创建板书版面。所有区块的位置和高度都由文本实测宽度推导。
 */
export function createBoardLayout(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    isDark: boolean,
    spec: BoardSpec
): BoardLayout {
    const compact = width < 560;
    const margin = width >= 1000 ? 18 : width >= 600 ? 14 : 10;
    const safeW = Math.max(1, width - margin * 2);
    const colors = themeColors(isDark);

    const fitFont = (text: string, maxWidth: number, preferred: number, min: number, weight = 'bold'): number => {
        let size = preferred;
        while (size > min) {
            ctx.font = `${weight} ${size}px ${FONT_STACK}`;
            if (ctx.measureText(text).width <= maxWidth) break;
            size -= 0.5;
        }
        return Math.max(min, size);
    };

    const wrap = (text: string, maxWidth: number, font: string): string[] => {
        ctx.save();
        ctx.font = font;
        const lines = wrapBoardText(text, maxWidth, s => ctx.measureText(s).width);
        ctx.restore();
        return lines;
    };

    // 自适应字号：窄屏优先可读性，不把整张板书等比缩小。
    let titleSize = width >= 900 ? 19 : width >= 560 ? 17 : 15;
    titleSize = fitFont(spec.title, safeW - 14, titleSize, 13);
    let subtitleSize = compact ? 11 : 12;
    let readoutSize = compact ? 10.5 : 11.5;
    let legendSize = compact ? 10 : 11;
    let formulaSize = compact ? 12 : 13.5;
    let conclusionSize = compact ? 10.5 : 11.5;

    const build = () => {
        const titleFont = `bold ${titleSize}px ${FONT_STACK}`;
        const subtitleFont = `${subtitleSize}px ${FONT_STACK}`;
        const readoutFont = `${readoutSize}px ${MONO_STACK}`;
        const legendFont = `${legendSize}px ${FONT_STACK}`;
        const formulaFont = `bold ${formulaSize}px ${MONO_STACK}`;
        const conclusionFont = `${conclusionSize}px ${FONT_STACK}`;

        const titleLines = wrap(spec.title, safeW - 14, titleFont);
        const subtitleLines = spec.subtitle ? wrap(spec.subtitle, safeW - 12, subtitleFont) : [];
        const titleLh = titleSize + 5;
        const subtitleLh = subtitleSize + 4;
        const headerH =
            titleLines.length * titleLh + (subtitleLines.length ? subtitleLines.length * subtitleLh + 2 : 0) + 4;

        // —— 读数条：每格 "标签 值" 实测宽度，按行打包 ——
        ctx.font = readoutFont;
        const padX = compact ? 7 : 9;
        const cells = (spec.readouts ?? []).map(r => {
            const text = `${r.label} ${r.value}`;
            return { text, width: ctx.measureText(text).width + padX * 2, source: r };
        });
        const rows = packCells(
            cells.map(c => ({ text: c.text, width: c.width })),
            safeW - 12,
            compact ? 4 : 8
        );
        const readoutLh = readoutSize + 9;
        const readoutH = rows.length ? rows.length * readoutLh + 8 : 0;

        // —— 图例：色线 + 文字，按行打包 ——
        ctx.font = legendFont;
        const legendCells = (spec.legend ?? []).map(item => ({
            text: item.label,
            width: ctx.measureText(item.label).width + 24
        }));
        const legendRows = packCells(legendCells, safeW, 12);
        const legendLh = legendSize + 7;
        const legendH = legendRows.length ? legendRows.length * legendLh + 4 : 0;

        // —— 公式与结论 ——
        const formulaLines = spec.formula ? wrap(spec.formula, safeW - 34, formulaFont) : [];
        const conclusionLines = spec.conclusion ? wrap(spec.conclusion, safeW - 4, conclusionFont) : [];
        const formulaLh = formulaSize + 5;
        const conclusionLh = conclusionSize + 4;
        const formulaH =
            formulaLines.length || conclusionLines.length
                ? formulaLines.length * formulaLh + conclusionLines.length * conclusionLh + 8
                : 0;

        const gaps = 7;
        const headerY = margin;
        const readoutY = headerY + headerH + (readoutH ? gaps : 0);
        const plotTop = readoutY + readoutH + (readoutH ? gaps : 0) + 2;
        const formulaY = height - margin - formulaH;
        const legendY = formulaY - (legendH ? gaps : 0) - legendH;
        const plotBottom = legendY - (legendH ? gaps : 0);
        const plotH = plotBottom - plotTop;

        return {
            headerH,
            headerY,
            titleLines,
            subtitleLines,
            titleLh,
            subtitleLh,
            readoutY,
            readoutH,
            rows,
            readoutLh,
            legendY,
            legendH,
            legendRows,
            legendLh,
            formulaY,
            formulaH,
            formulaLines,
            conclusionLines,
            formulaLh,
            conclusionLh,
            plotTop,
            plotBottom,
            plotH,
            fonts: {
                title: titleSize,
                subtitle: subtitleSize,
                readout: readoutSize,
                legend: legendSize,
                formula: formulaSize,
                conclusion: conclusionSize
            }
        };
    };

    let m = build();
    // 矮视口：先缩字号，再缩边距，保证核心绘制区至少占 38% 高度。
    const minPlot = Math.max(96, Math.min(180, height * 0.38));
    for (let attempt = 0; attempt < 4 && m.plotH < minPlot; attempt += 1) {
        titleSize = Math.max(12, titleSize - 1);
        subtitleSize = Math.max(9, subtitleSize - 0.5);
        readoutSize = Math.max(9, readoutSize - 0.5);
        legendSize = Math.max(8.5, legendSize - 0.5);
        formulaSize = Math.max(10, formulaSize - 0.5);
        conclusionSize = Math.max(9, conclusionSize - 0.5);
        m = build();
    }

    const header = zone(margin, m.headerY, safeW, m.headerH, true);
    const readout = zone(margin, m.readoutY, safeW, m.readoutH, m.rows.length > 0);
    const plot = {
        x: margin,
        y: Math.max(m.headerY + m.headerH + 2, m.plotTop),
        w: safeW,
        h: Math.max(40, m.plotBottom - Math.max(m.headerY + m.headerH + 2, m.plotTop))
    };
    const legend = zone(margin, m.legendY, safeW, m.legendH, m.legendRows.length > 0);
    const formula = zone(margin, m.formulaY, safeW, m.formulaH, m.formulaH > 0);
    const fonts: BoardFonts = m.fonts;

    const drawChrome = () => {
        const titleFont = `bold ${fonts.title}px ${FONT_STACK}`;
        const subtitleFont = `${fonts.subtitle}px ${FONT_STACK}`;
        const readoutFont = `${fonts.readout}px ${MONO_STACK}`;
        const legendFont = `${fonts.legend}px ${FONT_STACK}`;
        const formulaFont = `bold ${fonts.formula}px ${MONO_STACK}`;
        const conclusionFont = `${fonts.conclusion}px ${FONT_STACK}`;
        ctx.save();
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';

        // 标题：左侧强调条 + 主标题
        ctx.fillStyle = colors.accent;
        roundRectPath(ctx, margin, m.headerY + 1, 4, Math.max(14, fonts.title), 2);
        ctx.fill();
        ctx.fillStyle = colors.text;
        ctx.font = titleFont;
        m.titleLines.forEach((line, i) => ctx.fillText(line, margin + 12, m.headerY + i * m.titleLh));
        ctx.fillStyle = colors.muted;
        ctx.font = subtitleFont;
        const subTop = m.headerY + m.titleLines.length * m.titleLh + 2;
        m.subtitleLines.forEach((line, i) => ctx.fillText(line, margin + 12, subTop + i * m.subtitleLh));

        // 读数条：一个独立面板，标签灰色、数值按语义色
        if (readout.visible) {
            ctx.fillStyle = colors.panel;
            roundRectPath(ctx, readout.x, readout.y, readout.w, readout.h, 6);
            ctx.fill();
            ctx.strokeStyle = colors.border;
            ctx.lineWidth = 1;
            roundRectPath(ctx, readout.x, readout.y, readout.w, readout.h, 6);
            ctx.stroke();
            ctx.font = readoutFont;
            let cellIndex = 0;
            m.rows.forEach((row, rowIndex) => {
                let x = readout.x + 6;
                const y = readout.y + 4 + rowIndex * m.readoutLh + 4;
                for (const cell of row) {
                    const source = (spec.readouts ?? [])[cellIndex];
                    cellIndex += 1;
                    if (!source) continue;
                    ctx.fillStyle = colors.muted;
                    ctx.fillText(source.label, x + 7, y);
                    const labelW = ctx.measureText(source.label).width;
                    ctx.fillStyle = source.color ?? colors.text;
                    ctx.fillText(source.value, x + 7 + labelW + 5, y);
                    x += cell.width + (compact ? 4 : 8);
                }
            });
        }

        // 图例：线段样式 + 文字
        if (legend.visible) {
            let y = legend.y + 2;
            m.legendRows.forEach(row => {
                let x = margin;
                for (const cell of row) {
                    const item = (spec.legend ?? []).find(entry => entry.label === cell.text);
                    const cy = y + fonts.legend * 0.62;
                    if (item) {
                        ctx.strokeStyle = item.color;
                        ctx.fillStyle = item.color;
                        ctx.lineWidth = 2.2;
                        if (item.style === 'swatch') {
                            ctx.fillRect(x, cy - 4, 14, 8);
                        } else {
                            ctx.save();
                            ctx.setLineDash(
                                item.style === 'dashed' ? [5, 4] : item.style === 'dashdot' ? [8, 3, 1, 3] : []
                            );
                            ctx.beginPath();
                            ctx.moveTo(x, cy);
                            ctx.lineTo(x + 16, cy);
                            ctx.stroke();
                            ctx.restore();
                        }
                    }
                    ctx.fillStyle = colors.muted;
                    ctx.font = legendFont;
                    ctx.fillText(cell.text, x + 22, y);
                    x += cell.width + 12;
                }
                y += m.legendLh;
            });
        }

        // 公式与结论：顶部分隔线 + "公式" 小标签 + 数学行 + 结论行
        if (formula.visible) {
            ctx.strokeStyle = colors.border;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(margin, formula.y);
            ctx.lineTo(width - margin, formula.y);
            ctx.stroke();
            let y = formula.y + 5;
            if (m.formulaLines.length) {
                ctx.fillStyle = colors.accent;
                ctx.font = `bold ${Math.max(9, fonts.formula - 2)}px ${FONT_STACK}`;
                ctx.fillText('公式', margin, y + 2, 26);
                ctx.fillStyle = colors.text;
                ctx.font = formulaFont;
                m.formulaLines.forEach((line, i) => ctx.fillText(line, margin + 30, y + i * m.formulaLh));
                y += m.formulaLines.length * m.formulaLh + 1;
            }
            ctx.fillStyle = colors.muted;
            ctx.font = conclusionFont;
            m.conclusionLines.forEach((line, i) => ctx.fillText(line, margin, y + i * m.conclusionLh));
        }
        ctx.restore();
        ctx.textBaseline = 'alphabetic';
    };

    return {
        width,
        height,
        isDark,
        compact,
        margin,
        fonts,
        safe: { x: margin, y: margin, w: safeW, h: Math.max(1, height - margin * 2) },
        header,
        readout,
        plot,
        legend,
        formula,
        drawChrome,
        wrap,
        fitFont,
        colors
    };
}
