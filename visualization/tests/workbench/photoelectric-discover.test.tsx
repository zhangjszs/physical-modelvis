// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { PhotoelectricDiscover, type PhotoelectricPart } from '../../src/components/simulation3d/PhotoelectricDiscover';

afterEach(cleanup);
function Harness({ threshold }: { threshold?: number }) {
    const [part, setPart] = useState<PhotoelectricPart | null>(null);
    return <PhotoelectricDiscover part={part} onPartChange={setPart} threshold={threshold} />;
}

describe('光电管部件导览', () => {
    it('区分极限频率与截止电压并允许撤下高亮', () => {
        render(<Harness threshold={556.1} />);
        const cathode = screen.getByRole('button', { name: '阴极 K' });
        const anode = screen.getByRole('button', { name: '阳极 A' });
        expect(screen.queryByRole('status')).toBeNull();
        fireEvent.click(cathode);
        expect(cathode.getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByRole('status').textContent).toContain('556.1 THz');
        fireEvent.click(anode);
        expect(cathode.getAttribute('aria-pressed')).toBe('false');
        expect(screen.getByRole('status').textContent).toContain('反向电压达到截止电压');
        fireEvent.click(anode);
        expect(screen.queryByRole('status')).toBeNull();
    });
    it('缺少阈值时不编造默认频率', () => {
        render(<Harness threshold={NaN} />);
        fireEvent.click(screen.getByRole('button', { name: '阴极 K' }));
        expect(screen.getByRole('status').textContent).toContain('当前结果未提供');
        expect(screen.getByRole('status').textContent).not.toMatch(/NaN|[0-9]+\s+THz/);
    });
});
