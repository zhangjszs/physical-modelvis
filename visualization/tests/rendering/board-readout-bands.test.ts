import { describe, expect, it } from 'vitest';
import { createBoardReadoutBands, wrapBoardText } from '../../src/rendering/boardReadoutBands';
import { READOUT_BOARD_SCENES, hasReadoutBoardLayout } from '../../src/utils/readoutBoardLayout';
import { getScenesSync, loadAllScenes } from '../../src/scenes/sceneRegistry';
import { createRecordingCanvas } from '../utils/canvasMock';

describe('窄屏板书独立文字带', () => {
    it('文字超过一行时完整换行，不截断公式或汉字', () => {
        const value = '带电粒子在匀强电场中的偏转  a=qE/m=1.000m/s² v_max=4.27m/s';
        const measure = (s: string) => Array.from(s).length * 10;
        const lines = wrapBoardText(value, 130, measure);
        expect(lines.length).toBeGreaterThan(2);
        expect(lines.every(l => measure(l) <= 130)).toBe(true);
        expect(lines.join('').replace(/\s/g, '')).toBe(value.replace(/\s/g, ''));
    });

    it.each([298, 368])('宽 %i：标题、实时数据、说明各占自己的区域且全部可见', width => {
        const rec = createRecordingCanvas({ width, height: 460 });
        const rows = [
            { label: 't', value: '2.50 s' },
            { label: 'v', value: '4.00 m/s' },
            { label: 'a=qE/m', value: '1.000 m/s²' },
            { label: 'F', value: '1.23e−8 N' }
        ];
        const layout = createBoardReadoutBands(rec.ctx, width, 460, true, {
            title: '电磁复合场中的带电粒子运动 (速度选择器)',
            subtitle: 'E = 22.0 N/C B = 0.50 T v₀ = 20.0 m/s',
            rows,
            footer: '洛伦兹力与电场力平衡，速度选择条件 v₀ = E/B；示意图提供真实引擎轨迹。'
        });
        expect(layout.top).toBeGreaterThan(60);
        expect(layout.bottom - layout.top).toBeGreaterThan(180);
        expect(layout.bottom).toBeLessThan(460);
        rec.reset();
        layout.draw();
        let align = 'left';
        const texts: string[] = [];
        for (const call of rec.calls) {
            if (call.name === 'set textAlign') align = String(call.args[0]);
            if (call.name !== 'fillText') continue;
            const [text, x, y] = call.args as [string, number, number];
            const w = text.length * 6;
            const left = x - (align === 'center' ? w / 2 : 0);
            expect(left).toBeGreaterThanOrEqual(0);
            expect(left + w).toBeLessThanOrEqual(width);
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y + 15).toBeLessThanOrEqual(460);
            expect(y < layout.top || y > layout.bottom).toBe(true);
            texts.push(text);
        }
        for (const { label, value } of rows) expect(texts).toContain(`${label} = ${value}`);
    });

    it('只对逐景核查过的场景启用，所有 ID 存在且不影响单摆和抛体专用布局', async () => {
        await loadAllScenes();
        const ids = new Set(getScenesSync().map(scene => scene.id));
        for (const id of READOUT_BOARD_SCENES) expect(ids.has(id), id).toBe(true);
        expect(hasReadoutBoardLayout('projectile')).toBe(false);
        expect(hasReadoutBoardLayout('simple-pendulum')).toBe(false);
    });
});
