// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { solveProblem } from 'physics-core';
import { afterEach, describe, expect, it } from 'vitest';
import { PhotoelectricDiscover, type PhotoelectricPart } from '../../src/components/simulation3d/PhotoelectricDiscover';

import { PlaybackControls } from '../../src/components/controls/PlaybackControls';
import { projectileScene } from '../../src/scenes/scenes/mechanics/projectile';
import { useSimulationStore } from '../../src/store/simulationStore';

afterEach(() => {
    cleanup();
    useSimulationStore.getState().setScene('projectile');
});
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
    it('聚焦部件导览按钮时，Space 由按钮处理而不启动全局播放', () => {
        const store = useSimulationStore.getState();
        store.setScene('projectile');
        store.setSimulationResult(solveProblem(projectileScene.buildProblem({ h0: 5, angle: 0 })));
        render(
            <>
                <PlaybackControls />
                <Harness threshold={556.1} />
            </>
        );
        const anode = screen.getByRole('button', { name: '阳极 A' });
        anode.focus();
        expect(fireEvent.keyDown(anode, { key: ' ', code: 'Space' })).toBe(true);
        expect(useSimulationStore.getState().isPlaying).toBe(false);
    });

    it('缺少阈值时不编造默认频率', () => {
        render(<Harness threshold={NaN} />);
        fireEvent.click(screen.getByRole('button', { name: '阴极 K' }));
        expect(screen.getByRole('status').textContent).toContain('当前结果未提供');
        expect(screen.getByRole('status').textContent).not.toMatch(/NaN|[0-9]+\s+THz/);
    });
});
