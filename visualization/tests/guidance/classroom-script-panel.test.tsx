import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ClassroomScriptPanel } from '../../src/components/guidance/ClassroomScriptPanel';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { energy_conservationScene } from '../../src/scenes/scenes/mechanics/energy-conservation';
import { projectileScene } from '../../src/scenes/scenes/mechanics/projectile';
import { getClassroomScript, getTeachingFlow } from '../../src/scenes/classroomScripts';
import { useSimulationStore } from '../../src/store/simulationStore';
import { getTotalDuration } from '../../src/utils/frameUtils';

const initial = useSimulationStore.getState();

function solve() {
    const script = getClassroomScript('projectile')!;
    const { result, error } = runSceneSimulation(projectileScene, { ...script.demoParams });
    if (!result) throw new Error(error ?? '求解失败');
    return { result, script };
}

beforeAll(() => {
    // 面板会持久化记录，测试前清空
    localStorage.clear();
});

afterEach(() => {
    cleanup();
    useSimulationStore.setState(initial);
    localStorage.clear();
});

describe('课堂 12 段流程面板', () => {
    it('渲染 12 段选择器，默认停在「目的」', () => {
        const { result, script } = solve();
        useSimulationStore.setState({
            currentScene: 'projectile',
            simulationResult: result,
            parameters: { ...script.demoParams }
        });
        render(<ClassroomScriptPanel onRunSimulation={() => undefined} />);

        const select = screen.getByLabelText('选择教学段') as HTMLSelectElement;
        expect(select.options).toHaveLength(12);
        expect(select.options[0]!.textContent).toContain('目的');
        expect(select.options[11]!.textContent).toContain('思考与拓展');
        expect(select.value).toBe('0');
        expect(screen.getByText(/【目的】/)).toBeTruthy();
    });

    it('课堂演示模式可自由翻段，推进到「原理/器材/步骤」', () => {
        const { result, script } = solve();
        useSimulationStore.setState({
            currentScene: 'projectile',
            simulationResult: result,
            parameters: { ...script.demoParams }
        });
        render(<ClassroomScriptPanel onRunSimulation={() => undefined} />);

        fireEvent.click(screen.getByRole('button', { name: '下一段 →' }));
        expect(screen.getByText(/【原理】/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: '下一段 →' }));
        expect(screen.getByText(/【器材】/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: '下一段 →' }));
        expect(screen.getByText(/【步骤】/)).toBeTruthy();
    });

    it('学生探究模式：未答对「预测问题」不能进入下一段', () => {
        const { result, script } = solve();
        useSimulationStore.setState({
            currentScene: 'projectile',
            simulationResult: result,
            parameters: { ...script.demoParams }
        });
        const { container } = render(<ClassroomScriptPanel onRunSimulation={() => undefined} />);

        fireEvent.click(screen.getByRole('button', { name: '学生探究' }));
        const select = screen.getByLabelText('选择教学段') as HTMLSelectElement;
        act(() => {
            fireEvent.change(select, { target: { value: '4' } });
        });
        expect(screen.getByText(/【预测问题】/)).toBeTruthy();

        // 未作答时下一段被锁
        fireEvent.click(screen.getByRole('button', { name: '下一段 →' }));
        expect(screen.getByText(/【预测问题】/)).toBeTruthy();
        expect(screen.getByText('请先答对上一段的判定问题')).toBeTruthy();

        // 答对既有全部预测题后解锁（预测段的判定来自 script.quizzes）
        const quizSource = getClassroomScript('projectile')!;
        const cards = container.querySelectorAll('.quiz-card');
        expect(cards.length).toBe(quizSource.quizzes.length);
        quizSource.quizzes.forEach((quiz, quizIndex) => {
            const buttons = cards[quizIndex]!.querySelectorAll('.quiz-option');
            fireEvent.click(buttons[quiz.answer]!);
        });
        expect(screen.getAllByText('✅ 回答正确').length).toBe(quizSource.quizzes.length);

        fireEvent.click(screen.getByRole('button', { name: '下一段 →' }));
        expect(screen.getByText(/【参数控制】/)).toBeTruthy();
    });

    it('实验记录：记录当前参数、补填测量值，并持久化到 localStorage', () => {
        const { result, script } = solve();
        useSimulationStore.setState({
            currentScene: 'projectile',
            simulationResult: result,
            parameters: { ...script.demoParams },
            currentTime: 0.5
        });
        render(<ClassroomScriptPanel onRunSimulation={() => undefined} />);

        const select = screen.getByLabelText('选择教学段') as HTMLSelectElement;
        act(() => {
            fireEvent.change(select, { target: { value: '7' } });
        });
        expect(screen.getByText(/【数据记录】/)).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: '记录当前参数' }));
        const table = document.querySelector('.teach-record table')!;
        expect(table.textContent).toContain(String(script.demoParams['v0']));
        // 记录行写入 localStorage
        const stored = JSON.parse(localStorage.getItem('physvis:teach-records:projectile') ?? '[]');
        expect(stored).toHaveLength(1);

        // 参数字段只读，测量字段可编辑
        const textInputs = table.querySelectorAll('input.analysis-number');
        expect(textInputs.length).toBeGreaterThan(0);
        fireEvent.change(textInputs[0]!, { target: { value: '2.02' } });
        const storedAfter = JSON.parse(localStorage.getItem('physvis:teach-records:projectile') ?? '[]');
        expect(Object.values(storedAfter[0] as Record<string, string>)).toContain('2.02');
    });

    it('观察现象段的关键帧可定位时间轴', () => {
        const { result, script } = solve();
        useSimulationStore.setState({
            currentScene: 'projectile',
            simulationResult: result,
            parameters: { ...script.demoParams },
            currentTime: 0
        });
        render(<ClassroomScriptPanel onRunSimulation={() => undefined} />);

        const select = screen.getByLabelText('选择教学段') as HTMLSelectElement;
        act(() => {
            fireEvent.change(select, { target: { value: '6' } });
        });
        expect(screen.getByText(/【观察现象】/)).toBeTruthy();

        const flow = getTeachingFlow('projectile')!;
        const frame = flow.keyframes.find(item => item.t > 0)!;
        const locateButtons = screen.getAllByRole('button', { name: '定位' });
        expect(locateButtons.length).toBe(flow.keyframes.length);
        fireEvent.click(locateButtons[flow.keyframes.indexOf(frame)]!);
        expect(useSimulationStore.getState().currentTime).toBeCloseTo(frame.t, 6);
    });

    it('关键帧超出物理时长时定位到实际时间并说明（机械能守恒回归）', () => {
        const params = { h0: 10, v0: 0, mass: 1, g: 9.8 };
        const { result, error } = runSceneSimulation(energy_conservationScene, params);
        if (!result) throw new Error(error ?? '求解失败');
        const total = getTotalDuration(result.trajectories);
        expect(total).toBeCloseTo(1.4286, 3);

        useSimulationStore.setState({
            currentScene: 'energy-conservation',
            simulationResult: result,
            parameters: params,
            currentTime: 0
        });
        render(<ClassroomScriptPanel onRunSimulation={() => undefined} />);

        const select = screen.getByLabelText('选择教学段') as HTMLSelectElement;
        act(() => {
            fireEvent.change(select, { target: { value: '6' } });
        });
        const flow = getTeachingFlow('energy-conservation')!;
        const landing = flow.keyframes.find(frame => frame.t > total)!;
        expect(landing.t).toBe(2);
        // 列表里直接标出实际可定位的时刻，而不是只写越界的 2 s
        expect(screen.getByText(/t = 2 s（超出时长，实际 1\.43 s）/)).toBeTruthy();

        const locateButtons = screen.getAllByRole('button', { name: '定位' });
        fireEvent.click(locateButtons[flow.keyframes.indexOf(landing)]!);

        expect(useSimulationStore.getState().currentTime).toBeCloseTo(total, 6);
        const note = screen.getByText(/已定位到 t = /);
        expect(note.textContent).toContain('已定位到 t = 1.43 s');
        expect(note.textContent).not.toContain('已定位到 t = 2 s');
    });

    it('未收录的场景给出空态而不是崩溃', () => {
        useSimulationStore.setState({ currentScene: 'no-such-scene', simulationResult: null });
        render(<ClassroomScriptPanel onRunSimulation={() => undefined} />);
        expect(screen.getByText(/暂无精编课堂脚本/)).toBeTruthy();
    });
});
