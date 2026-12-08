import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PendulumBindingPreview } from '../../src/components/workbench/PendulumBindingPreview';
import type { PendulumChannels } from '../../src/scientific/pendulumProvider';

const full: PendulumChannels = {
    position: { kind: 'value', value: { x: 0, y: -1 } },
    velocity: { kind: 'missing' },
    angle: { kind: 'value', value: 0 }
};
afterEach(cleanup);

describe('只读单摆绑定预览', () => {
    it('由已验证的绑定渲染实际零摆角，而不是缺测标记', () => {
        render(<PendulumBindingPreview channels={full} recorded={false} />);
        const section = within(screen.getByRole('region', { name: '单摆静态绑定预览' }));
        expect(section.getByLabelText('绑定摆角').textContent).toContain('0.00°');
        expect(section.getByText(/x 向右，y 向上/).textContent).toContain('(0.000, -1.000) m');
    });

    it.each([
        ['missing', '此时刻没有摆角观测。'],
        ['unknown-unit', '单位未知。']
    ] as const)('可选摆角 %s 时只隐藏对应标注', (kind, reason) => {
        render(<PendulumBindingPreview channels={{ ...full, angle: { kind } }} recorded />);
        expect(screen.queryByLabelText('绑定摆角')).toBeNull();
        expect(screen.getByText('已隐藏摆角：' + reason)).toBeTruthy();
        expect(screen.getByText(/x 向右，y 向上/)).toBeTruthy();
    });

    it('位置缺测时不渲染失去锚点的可选标注', () => {
        render(<PendulumBindingPreview channels={{ ...full, position: { kind: 'missing' } }} recorded />);
        expect(screen.queryByLabelText('绑定摆角')).toBeNull();
        expect(screen.getByText(/没有可用的摆球位置/)).toBeTruthy();
    });
});
