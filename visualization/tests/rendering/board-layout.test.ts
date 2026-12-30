import { describe, expect, it } from 'vitest';
import { createBoardLayout, wrapBoardText } from '../../src/rendering/boardLayout';
import { createRecordingCanvas } from '../utils/canvasMock';

/**
 * 六档视口对应的实际 2D 板书画布尺寸（由 App 在对应视口下测得）。
 * 1366×768 时目录展开，画布仅 246 px 宽，是最严格的排版边界。
 */
const CANVASES = [
    { viewport: '320×640', width: 298, height: 413 },
    { viewport: '390×844', width: 368, height: 413 },
    { viewport: '768×1024', width: 746, height: 413 },
    { viewport: '1366×768', width: 246, height: 413 },
    { viewport: '1440×900', width: 826, height: 413 },
    { viewport: '1920×1080', width: 1306, height: 480 }
] as const;

const READOUTS = [
    { label: 't', value: '1.234 s' },
    { label: 'x', value: '12.34 m' },
    { label: 'v', value: '9.80 m/s' },
    { label: 'a', value: '9.80 m/s²' },
    { label: 'E', value: '1.23×10⁻³ J' }
];

const LEGEND = [
    { label: '真实轨迹', color: '#38bdf8', style: 'solid' as const },
    { label: '预测轨迹', color: '#94a3b8', style: 'dashed' as const },
    { label: '等时点 0.25 s', color: '#94a3b8', style: 'swatch' as const }
];

function build(width: number, height: number, isDark: boolean) {
    const rec = createRecordingCanvas({ width, height });
    const layout = createBoardLayout(rec.ctx, width, height, isDark, {
        title: '自由落体运动',
        subtitle: '初速度 v₀ = 0 · h₀ = 20.0 m · g = 9.80 m/s²',
        readouts: READOUTS,
        legend: LEGEND,
        formula: 'h = ½gt²    v = gt    v² = 2gh',
        conclusion: '落地时刻由 h₀ 与 g 决定；速度随时间线性增加，位移随时间二次增加。'
    });
    return { rec, layout };
}

describe('统一板书布局', () => {
    describe.each(CANVASES)('$viewport', ({ width, height }) => {
        it.each([
            { theme: 'dark', isDark: true },
            { theme: 'light', isDark: false }
        ])('$theme：分区有序、互不重叠且全部落在安全区内', ({ isDark }) => {
            const { layout } = build(width, height, isDark);
            expect(layout.safe.x).toBeGreaterThanOrEqual(0);
            expect(layout.safe.x + layout.safe.w).toBeLessThanOrEqual(width);
            expect(layout.safe.y + layout.safe.h).toBeLessThanOrEqual(height);

            // 标题 → 读数 → 绘制区 → 图例 → 公式结论，顺序固定。
            expect(layout.header.y).toBeGreaterThanOrEqual(layout.margin);
            expect(layout.readout.y).toBeGreaterThanOrEqual(layout.header.y + layout.header.h);
            expect(layout.plot.y).toBeGreaterThanOrEqual(layout.readout.y + layout.readout.h - 0.001);
            expect(layout.plot.y + layout.plot.h).toBeLessThanOrEqual(layout.legend.y + 0.001);
            expect(layout.legend.y + layout.legend.h).toBeLessThanOrEqual(layout.formula.y + 0.001);
            expect(layout.formula.y + layout.formula.h).toBeLessThanOrEqual(height - layout.margin + 0.001);

            // 核心绘制区必须占据主要版面，而不是挤在上半部分。
            expect(layout.plot.w).toBeCloseTo(layout.safe.w, 5);
            expect(layout.plot.h).toBeGreaterThanOrEqual(Math.min(96, height * 0.24));
            expect(layout.plot.y + layout.plot.h).toBeGreaterThan(height * 0.5);
            expect(layout.plot.h / height).toBeGreaterThan(0.22);
        });

        it('标题与读数按实测宽度换行，不越出安全区', () => {
            const { rec, layout } = build(width, height, true);
            rec.reset();
            layout.drawChrome();
            const widthOf = (s: string) => s.length * 6;
            for (const call of rec.calls) {
                if (call.name !== 'fillText' && call.name !== 'strokeText') continue;
                const [text, x, y] = call.args as [string, number, number];
                const w = widthOf(text);
                expect(x).toBeGreaterThanOrEqual(layout.safe.x - 1);
                expect(x + w).toBeLessThanOrEqual(width - layout.margin + 1);
                expect(y).toBeGreaterThanOrEqual(layout.safe.y - 1);
                expect(y).toBeLessThanOrEqual(height - layout.margin + 1);
                expect(text.length).toBeGreaterThan(0);
            }
            // 标题与公式结论都真实绘制
            expect(rec.texts).toContain('自由落体运动');
            expect(rec.texts.some(t => t.includes('h = ½gt²'))).toBe(true);
        });

        it('深浅主题使用不同文字/面板颜色', () => {
            const dark = build(width, height, true).layout;
            const light = build(width, height, false).layout;
            expect(dark.colors.text).not.toBe(light.colors.text);
            expect(dark.colors.panel).not.toBe(light.colors.panel);
        });
    });

    it.each([96, 160])('窄文本区域逐字换行且不超宽：%i px', maxWidth => {
        const text = '相邻明纹间距 Δy = λL/d；中央为零级明纹';
        const measure = (s: string) => Array.from(s).length * 9;
        const lines = wrapBoardText(text, maxWidth, measure);
        expect(lines.length).toBeGreaterThan(1);
        expect(lines.every(line => measure(line) <= maxWidth)).toBe(true);
        expect(lines.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
    });

    it('fitFont 在超长标题上自动缩小而不低于下限', () => {
        const rec = createRecordingCanvas({ width: 246, height: 413 });
        const layout = createBoardLayout(rec.ctx, 246, 413, true, { title: '很长'.repeat(80) });
        const size = layout.fitFont('很长'.repeat(80), 200, 19, 13);
        expect(size).toBe(13);
    });
});
