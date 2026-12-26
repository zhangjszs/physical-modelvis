import { roundRectPath, mutedColor, panelFill, textColor } from './renderingUtils';

export interface BoardReadouts {
    title: string;
    subtitle?: string;
    rows: ReadonlyArray<{ label: string; value: string }>;
    footer: string;
}

/** 按实际字体换行，不改变、截断或缩放物理读数。 */
export function wrapBoardText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
    const lines: string[] = [];
    let line = '';
    for (const token of text.trim().split(/\s+/)) {
        const combined = line ? `${line} ${token}` : token;
        if (measure(combined) <= maxWidth) {
            line = combined;
            continue;
        }
        if (line) lines.push(line);
        line = '';
        // 中英文或公式中的长词无空格时逐字断行，完整保留原字符。
        for (const char of Array.from(token)) {
            if (line && measure(line + char) > maxWidth) {
                lines.push(line);
                line = '';
            }
            line += char;
        }
    }
    if (line) lines.push(line);
    return lines;
}

/**
 * 窄屏专用物理板书文字布局：标题/副标题/实时 HUD 占独立顶部区域，
 * 说明行置底并按量测宽度换行。调用方用 top/bottom 计算示意图的真实可用空间。
 * 桌面路径保持原版式，数据/公式来自调用方，不在这里再计算。
 */
export function createBoardReadoutBands(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    isDark: boolean,
    { title, subtitle, rows, footer }: BoardReadouts
): { top: number; bottom: number; draw: () => void } {
    const margin = 8;
    const inset = 8;
    const maxWidth = Math.max(1, width - 2 * (margin + inset));
    const measure = (s: string) => ctx.measureText(s).width;
    ctx.save();
    ctx.font = 'bold 15px sans-serif';
    const titleLines = wrapBoardText(title, maxWidth, measure);
    ctx.font = '12px sans-serif';
    const subtitleLines = subtitle ? wrapBoardText(subtitle, maxWidth, measure) : [];
    ctx.font = 'bold 11px monospace';

    const cells: Array<{ text: string; x: number; row: number }> = [];
    let x = 0;
    let row = 0;
    for (const item of rows) {
        const text = `${item.label} = ${item.value}`;
        const parts = wrapBoardText(text, maxWidth, measure);
        if (parts.length > 1 && x > 0) {
            x = 0;
            row++;
        }
        for (const [i, part] of parts.entries()) {
            const w = measure(part);
            if (x > 0 && x + w > maxWidth) {
                x = 0;
                row++;
            }
            cells.push({ text: part, x, row });
            x += w + 16;
            if (i < parts.length - 1) {
                x = 0;
                row++;
            }
        }
    }
    const headerTextHeight = titleLines.length * 19 + subtitleLines.length * 15;
    const hudY = margin + headerTextHeight + 5;
    const hudH = cells.length ? (row + 1) * 15 + 10 : 0;
    const top = hudY + hudH + 7;

    ctx.font = '12px sans-serif';
    const footerLines = wrapBoardText(footer, maxWidth, measure);
    const footerH = footerLines.length * 15 + 10;
    const footerY = height - margin - footerH;
    const bottom = footerY - 7;
    ctx.restore();

    return {
        top,
        bottom,
        draw() {
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.font = 'bold 15px sans-serif';
            ctx.fillStyle = textColor(isDark);
            titleLines.forEach((line, i) => ctx.fillText(line, width / 2, margin + i * 19));
            ctx.font = '12px sans-serif';
            ctx.fillStyle = mutedColor(isDark);
            subtitleLines.forEach((line, i) => ctx.fillText(line, width / 2, margin + titleLines.length * 19 + i * 15));
            if (cells.length) {
                ctx.fillStyle = panelFill(isDark);
                roundRectPath(ctx, margin, hudY, width - margin * 2, hudH, 5);
                ctx.fill();
                ctx.font = 'bold 11px monospace';
                ctx.textAlign = 'left';
                ctx.fillStyle = textColor(isDark);
                cells.forEach(cell => ctx.fillText(cell.text, margin + inset + cell.x, hudY + 5 + cell.row * 15));
            }
            ctx.fillStyle = panelFill(isDark);
            roundRectPath(ctx, margin, footerY, width - margin * 2, footerH, 5);
            ctx.fill();
            ctx.font = '12px sans-serif';
            ctx.fillStyle = mutedColor(isDark);
            ctx.textAlign = 'center';
            footerLines.forEach((line, i) => ctx.fillText(line, width / 2, footerY + 5 + i * 15));
            ctx.restore();
        }
    };
}
