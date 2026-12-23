import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OverlayDrawer } from '../../src/components/common/OverlayDrawer';
import { TextbookDirectory } from '../../src/components/workbench/TextbookDirectory';
import { simple_pendulumScene } from '../../src/scenes/scenes/mechanics/simple-pendulum';
import { useSimulationStore } from '../../src/store/simulationStore';

const key = 'physvis.directory.shortcuts.v1';
const initial = useSimulationStore.getState();
const ids = ['test-lab-a', 'test-lab-b', 'test-lab-c', 'test-lab-d', 'test-lab-e', 'test-lab-f'] as const;
const scenes = ids.map(id => ({ ...simple_pendulumScene, id, name: id }));
const readSaved = () => JSON.parse(localStorage.getItem(key) ?? '{}');

beforeEach(() => {
    localStorage.removeItem(key);
    useSimulationStore.setState({
        currentScene: ids[0],
        scenes,
        setScene: id => useSimulationStore.setState({ currentScene: id })
    });
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.removeItem(key);
    useSimulationStore.setState(initial);
});

function chooseBySearch(id: string) {
    fireEvent.change(screen.getByRole('textbox', { name: '搜索实验' }), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: id }));
}

describe('textbook directory shortcuts', () => {
    it('keeps favorites across mounts and removes them through the same accessible toggle', () => {
        const first = render(<TextbookDirectory />);
        const label = '收藏当前实验';
        fireEvent.click(screen.getByRole('button', { name: label, pressed: false }));
        expect(screen.getByRole('button', { name: label, pressed: true })).toBeTruthy();
        expect(readSaved().favorites).toEqual([ids[0]]);
        first.unmount();

        render(<TextbookDirectory />);
        const group = screen.getByText('收藏实验（1）').closest('details');
        expect(group).not.toBeNull();
        expect(within(group!).getByRole('button', { name: ids[0] }).getAttribute('aria-current')).toBe('true');
        fireEvent.click(screen.getByRole('button', { name: label, pressed: true }));
        expect(screen.queryByText('收藏实验（1）')).toBeNull();
        expect(readSaved().favorites).toEqual([]);
    });

    it('keeps five unique recents in most-recent-first order', () => {
        render(<TextbookDirectory />);
        for (const id of ids) chooseBySearch(id);
        chooseBySearch(ids[2]);
        expect(readSaved().recent).toEqual([ids[2], ids[5], ids[4], ids[3], ids[1]]);
        fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
        const group = screen.getByText('最近实验（5）').closest('details');
        expect(group).not.toBeNull();
        expect(
            within(group!)
                .getAllByRole('button')
                .map(button => button.textContent)
        ).toEqual(readSaved().recent);
    });

    it('saves selection before a mobile drawer unmounts', () => {
        function DrawerHarness() {
            const [open, setOpen] = useState(true);
            return open ? <TextbookDirectory onSelect={() => setOpen(false)} /> : <p>目录已关闭</p>;
        }
        render(<DrawerHarness />);
        chooseBySearch(ids[1]);
        expect(screen.getByText('目录已关闭')).toBeTruthy();
        expect(readSaved().recent).toEqual([ids[1]]);
    });

    it('traps Tab in the real drawer without targeting collapsed chapter contents', () => {
        render(
            <OverlayDrawer open onClose={vi.fn()} title="实验目录" closeAriaLabel="关闭实验目录">
                <details>
                    <summary>最后一章</summary>
                    <button type="button">未展开实验</button>
                </details>
            </OverlayDrawer>
        );
        const close = screen.getByRole('button', { name: '关闭实验目录' });
        const last = screen.getByText('最后一章');
        expect(document.activeElement).toBe(close);
        fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
        expect(document.activeElement).toBe(last);
        fireEvent.keyDown(last, { key: 'Tab' });
        expect(document.activeElement).toBe(close);
    });

    it('ignores corrupted storage and unavailable storage without preventing a selection', () => {
        localStorage.setItem(key, '{not-json');
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('storage blocked');
        });
        render(<TextbookDirectory />);
        chooseBySearch(ids[1]);
        expect(useSimulationStore.getState().currentScene).toBe(ids[1]);
        expect(screen.getByRole('button', { name: ids[1] }).getAttribute('aria-current')).toBe('true');
    });
});
