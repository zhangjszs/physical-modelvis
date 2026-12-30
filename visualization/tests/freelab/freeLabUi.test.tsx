import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { FreeLab } from '../../src/components/free-lab/FreeLab';
import { useFreeLabStore } from '../../src/store/freeLabStore';
import { useSimulationStore } from '../../src/store/simulationStore';

/**
 * 自由实验台 UI 冒烟（WP07 增量 3）。
 *
 * 只覆盖"面板 ↔ store ↔ 读数"这条链：按钮是否真的接到了 store、读数是否随
 * 编辑/工具开关变化、非法 JSON 是否给出可见提示。画布像素与六档视口自适应
 * 由 `scripts/verify-free-lab.cjs` 在真实浏览器里验收（jsdom 没有真实 2D 上下文）。
 */

function resetStore(): void {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    useSimulationStore.setState({ appMode: 'free-lab' });
    useFreeLabStore.getState().resetLab();
    useFreeLabStore.setState({ undoStack: [], redoStack: [], comparison: null, comparisonError: null, notice: null });
    useFreeLabStore.getState().setSolver('analytical');
    useFreeLabStore.setState({ undoStack: [], redoStack: [], notice: null });
}

const state = () => useFreeLabStore.getState();

describe('FreeLab UI', () => {
    beforeEach(resetStore);

    it('渲染 8 件测量工具、读数表与画布', () => {
        render(<FreeLab />);
        for (const label of [
            '坐标尺',
            '速度计',
            '秒表',
            '弹簧测力计',
            '支持力传感器',
            '摩擦力传感器',
            '能量表',
            '动量计'
        ]) {
            expect(screen.getByRole('button', { name: label })).not.toBeNull();
        }
        expect(screen.getByTestId('free-lab-canvas')).not.toBeNull();
        expect(screen.getByTestId('free-lab-readouts').querySelectorAll('li').length).toBeGreaterThan(0);
        expect(screen.getByTestId('free-lab-readout-frame').textContent).toMatch(/读数取最近帧 #\d+/);
    });

    it('「全关」后读数清空，再开「能量表」读数回来（工具→读数链路）', () => {
        render(<FreeLab />);
        fireEvent.click(screen.getByRole('button', { name: '全关' }));
        expect(state().readings).toHaveLength(0);
        expect(screen.getByTestId('free-lab-readouts').textContent).toContain('未选测量工具');

        fireEvent.click(screen.getByRole('button', { name: '能量表' }));
        expect(state().tools).toEqual(['energy-meter']);
        expect(screen.getByTestId('free-lab-readouts').textContent).toContain('J');
    });

    it('数值输入改质量后轨迹重算，撤销可恢复（面板 ↔ 历史）', () => {
        render(<FreeLab />);
        const massInput = screen.getByRole('spinbutton', { name: '质量 m 数值输入' });
        fireEvent.change(massInput, { target: { value: '2.5' } });
        expect(state().config.bodies[0]!.mass).toBe(2.5);
        expect(state().undoStack.length).toBeGreaterThan(0);

        const undoButton = screen.getByRole('button', { name: /撤销/ }) as HTMLButtonElement;
        expect(undoButton.disabled).toBe(false);
        fireEvent.click(undoButton);
        expect(state().config.bodies[0]!.mass).toBe(1);
    });

    it('添加物体后物体会出现在下拉与配置里', async () => {
        render(<FreeLab />);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: '＋ 物体' }));
        });
        expect(state().config.bodies).toHaveLength(2);
        const select = screen.getByRole('combobox', { name: '选择物体' }) as HTMLSelectElement;
        expect(within(select).getAllByRole('option')).toHaveLength(2);
    });

    it('导出 JSON 后可从文本框导入；非法 JSON 给出 alert 提示', async () => {
        render(<FreeLab />);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: '导出 JSON' }));
        });
        const textarea = screen.getByTestId('free-lab-json') as HTMLTextAreaElement;
        expect(textarea.value.length).toBeGreaterThan(20);
        expect(() => JSON.parse(textarea.value)).not.toThrow();

        await act(async () => {
            fireEvent.change(textarea, { target: { value: '{"bodies": []}' } });
            fireEvent.click(screen.getByRole('button', { name: '导入 JSON' }));
        });
        const notice = screen.getByTestId('free-lab-notice');
        expect(notice.textContent).toContain('导入失败');
        expect(notice.getAttribute('role')).toBe('alert');
    });

    it('未知字段严格模式在界面上列出路径', async () => {
        render(<FreeLab />);
        const config = JSON.parse(state().exportJson()) as Record<string, unknown>;
        config.legacy = 1;
        const textarea = screen.getByTestId('free-lab-json') as HTMLTextAreaElement;
        await act(async () => {
            fireEvent.change(textarea, { target: { value: JSON.stringify(config) } });
            fireEvent.click(screen.getByRole('button', { name: '导入 JSON' }));
        });
        expect(screen.getByTestId('free-lab-notice').textContent).toContain('legacy');
    });

    it('分享链接按钮生成带 #free-lab= 的地址', async () => {
        render(<FreeLab />);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: '生成分享链接（当前配置）' }));
        });
        const link = screen.getByRole('textbox', { name: '分享链接' }) as HTMLInputElement;
        expect(link.value).toContain('#free-lab=');
        expect(link.value.startsWith('http')).toBe(true);
    });
});

describe('FreeLab UI · 验收修正（D1 / D2 / D3 / D4 / D6）', () => {
    beforeEach(resetStore);

    it('D1 勾选全局阻尼后系数输入不再禁用，且自动带上有效系数', () => {
        render(<FreeLab />);
        const dampingBox = screen.getByRole('checkbox', { name: /全局阻尼/ }) as HTMLInputElement;
        expect(dampingBox.checked).toBe(false);
        fireEvent.click(dampingBox);
        expect(dampingBox.checked).toBe(true);
        const coefficient = screen.getByRole('spinbutton', { name: '阻尼系数 c 数值输入' }) as HTMLInputElement;
        expect(coefficient.disabled).toBe(false);
        expect(Number(coefficient.value)).toBeGreaterThan(0);
        expect(state().config.environment.damping.enabled).toBe(true);

        fireEvent.change(coefficient, { target: { value: '0.8' } });
        fireEvent.click(screen.getByRole('checkbox', { name: /全局阻尼/ }));
        fireEvent.click(screen.getByRole('checkbox', { name: /全局阻尼/ }));
        expect(state().config.environment.damping.coefficient).toBeCloseTo(0.8, 12);
    });

    it('D2/D3 误差表显示「机器精度」并在配置变化后消失', async () => {
        render(<FreeLab />);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: '运行误差对比（参考解 = 解析解）' }));
        });
        const table = screen.getByTestId('free-lab-comparison');
        // 逐单元格断言：RK4 的 5 档实测阶必须都显示「机器精度」，且不出现负数阶
        const orderCells = [...table.querySelectorAll('td[data-numeric]')].map(cell => cell.textContent ?? '');
        expect(orderCells.filter(text => text === '机器精度')).toHaveLength(5);
        expect(orderCells.some(text => text.startsWith('-'))).toBe(false);
        expect(screen.getByTestId('free-lab-machine-precision').textContent).toContain('双精度');

        await act(async () => {
            fireEvent.click(screen.getByRole('checkbox', { name: '地面' }));
        });
        expect(screen.queryByTestId('free-lab-comparison')).toBeNull();
        expect(screen.queryByTestId('free-lab-machine-precision')).toBeNull();
        expect(screen.getByText(/解析解不可用/)).not.toBeNull();
    });

    it('D4 质量输入 0 时夹取有可见提示，不是静默改数', () => {
        render(<FreeLab />);
        const massInput = screen.getByRole('spinbutton', { name: '质量 m 数值输入' });
        fireEvent.change(massInput, { target: { value: '0' } });
        const notice = screen.getByTestId('free-lab-notice');
        expect(notice.textContent).toContain('已调整到允许范围');
        expect(notice.textContent).toContain('质量 m');
        expect(state().config.bodies[0]!.mass).toBe(0.1);
    });

    it('D6 提供「适配内容」按钮，取景后物体位置不变', () => {
        render(<FreeLab />);
        const before = state().config.bodies[0]!.position;
        const fit = screen.getByRole('button', { name: '适配内容' });
        fireEvent.click(fit);
        expect(state().config.bodies[0]!.position).toEqual(before);
        expect(state().time).toBe(0);
    });
});
