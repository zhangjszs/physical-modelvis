import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import DenseSeriesPreview from '../../src/components/workbench/DenseSeriesPreview';
import { createDenseSeriesEvidence, DENSE_BUCKETS } from '../../src/scientific/fixtures/denseSeriesEvidence';

afterEach(cleanup);

describe('高密曲线真实视图', () => {
    it('保留每个无缺测子桶的原始精度峰谷、端点及四个注入的极值', () => {
        const { raw, display, min, max } = createDenseSeriesEvidence();
        expect(raw).toHaveLength(12_000);
        expect(display.length).toBeLessThan(250);
        expect(display[0]).toBe(raw[0]);
        expect(display.at(-1)).toBe(raw.at(-1));
        expect([min, max]).toEqual([-190.375, 250.125]);
        const drawn = new Set(display);
        for (const i of [1111, 2899, 5509, 9011]) expect(drawn.has(raw[i]!)).toBe(true);
        const width = Math.ceil(raw.length / DENSE_BUCKETS);
        for (let i = 0; i < raw.length; i += width) {
            const runs = raw.slice(i, i + width).reduce<(typeof raw)[]>(
                (groups, point) => {
                    if (point.value === null) groups.push([]);
                    else groups.at(-1)!.push(point);
                    return groups;
                },
                [[]]
            );
            for (const group of runs) {
                if (group.length === 0) continue;
                const sorted = group.slice().sort((a, b) => a.value! - b.value!);
                expect(drawn.has(sorted[0]!)).toBe(true);
                expect(drawn.has(sorted.at(-1)!)).toBe(true);
            }
        }
    });

    it('实际 SVG 断为三段；游标精确读未绘制的原样本和缺测值', () => {
        const { container } = render(<DenseSeriesPreview />);
        const path = container.querySelector('[data-series="dense-display"]')?.getAttribute('d') ?? '';
        expect(path.match(/M/g)).toHaveLength(3);
        const slider = screen.getByRole('slider');
        fireEvent.change(slider, { target: { value: '1001' } });
        expect(screen.getByLabelText('原始样本读数').textContent).toBe(
            `1.001 s · 幅值 ${1001 / 997 + 0.123456789}（未绘制此原始样本）`
        );
        fireEvent.change(slider, { target: { value: '4101' } });
        expect(screen.getByLabelText('原始样本读数').textContent).toBe('4.101 s · 缺测（未绘制此原始样本）');
    });
});
