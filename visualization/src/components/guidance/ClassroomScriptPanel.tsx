/**
 * 课堂教案面板（WP06 重构）
 *
 * 在既有 5 段脚本（演示 / 对比 / 提问 / 结论）之上，渲染 12 段完整教学流程：
 * 目的 → 原理 → 器材 → 步骤 → 预测问题 → 参数控制 → 观察现象 →
 * 数据记录 → 理论推导 → 误差分析 → 实验结论 → 思考与拓展。
 *
 * 三种课堂能力：
 *   - 关键帧讲解：一键把时间轴定位到关键帧，并提示应看到的现象；
 *   - 课堂演示模式：全段可翻阅 + 关键帧连播（适合教师投影）；
 *   - 学生自主探究模式：每段判定答对才解锁下一段，记录表可导出；
 *   - 实验记录：按「参数 + 测量值」记录，字段绑定单位，持久化到 localStorage。
 */

import { useEffect, useMemo, useState } from 'react';
import { useSimulationStore } from '../../store/simulationStore';
import { getClassroomScript, getTeachingFlow } from '../../scenes/classroomScripts';
import {
    clampKeyframeTime,
    orderedSections,
    recordRowFromState,
    recordsToCsv,
    type TeachingCheck,
    type TeachingMode,
    type TeachingRecordRow,
    type TeachingSection
} from '../../scenes/teachingFlow';
import { downloadCsv } from '../../utils/exportCsv';
import { getTotalDuration } from '../../utils/frameUtils';

const RECORDS_PREFIX = 'physvis:teach-records:';

function loadRecords(sceneId: string): TeachingRecordRow[] {
    if (typeof localStorage === 'undefined') return [];
    try {
        const raw = localStorage.getItem(RECORDS_PREFIX + sceneId);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? (parsed as TeachingRecordRow[]) : [];
    } catch {
        return [];
    }
}

function persistRecords(sceneId: string, rows: TeachingRecordRow[]): void {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(RECORDS_PREFIX + sceneId, JSON.stringify(rows));
    } catch {
        /* 隐私模式下写入失败不影响课堂使用 */
    }
}

/** 关键帧列表里的时刻文案：越界时直接标出实际可定位的时刻 */
function keyframeTimeText(t: number, totalDuration: number): string {
    const clamped = clampKeyframeTime(t, totalDuration);
    return clamped < t - 1e-6 ? `t = ${t} s（超出时长，实际 ${clamped.toFixed(2)} s）` : `t = ${t} s`;
}

function openAnalysis(): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('physvis:open-analysis'));
}

interface CheckCardProps {
    check: TeachingCheck;
    selected: number | undefined;
    onSelect: (index: number) => void;
    /** 探究模式下答错是否直接揭示解析 */
    reveal: boolean;
}

function CheckCard({ check, selected, onSelect, reveal }: CheckCardProps) {
    const answered = selected !== undefined;
    const correct = selected === check.answer;
    return (
        <div className="quiz-card">
            <div className="quiz-question">
                <span className="quiz-index">预测</span> {check.question}
            </div>
            <div className="quiz-options">
                {check.options.map((option, optionIndex) => {
                    let className = 'quiz-option';
                    if (answered) {
                        if (optionIndex === selected) className += correct ? ' correct' : ' wrong';
                        else if (optionIndex === check.answer) className += ' correct-target';
                    }
                    return (
                        <button key={optionIndex} className={className} onClick={() => onSelect(optionIndex)}>
                            <span className="option-mark">{String.fromCharCode(65 + optionIndex)}.</span>
                            <span>{option}</span>
                        </button>
                    );
                })}
            </div>
            {answered && (correct || reveal) && (
                <div className={`quiz-explanation ${correct ? 'exp-correct' : 'exp-wrong'}`}>
                    <div className="exp-badge">{correct ? '✅ 回答正确' : '❌ 存在典型认知偏差'}</div>
                    <div className="exp-text">{check.explain}</div>
                </div>
            )}
        </div>
    );
}

export function ClassroomScriptPanel({ onRunSimulation }: { onRunSimulation: () => void }) {
    const currentScene = useSimulationStore(s => s.currentScene);
    const parameters = useSimulationStore(s => s.parameters);
    const currentTime = useSimulationStore(s => s.currentTime);
    const setCurrentTime = useSimulationStore(s => s.setCurrentTime);
    const simulationResult = useSimulationStore(s => s.simulationResult);
    const applyPreset = useSimulationStore(s => s.applyPreset);
    const play = useSimulationStore(s => s.play);
    const pause = useSimulationStore(s => s.pause);
    const compareMode = useSimulationStore(s => s.compareMode);
    const toggleCompareMode = useSimulationStore(s => s.toggleCompareMode);
    const setCompareConfig = useSimulationStore(s => s.setCompareConfig);

    const script = getClassroomScript(currentScene);
    const flow = getTeachingFlow(currentScene);
    const sections = useMemo(() => (flow ? orderedSections(flow) : []), [flow]);
    const totalDuration = getTotalDuration(simulationResult?.trajectories ?? []);

    const [mode, setMode] = useState<TeachingMode>('demo');
    const [index, setIndex] = useState(0);
    const [answers, setAnswers] = useState<Record<string, number>>({});
    const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
    const [records, setRecords] = useState<TeachingRecordRow[]>(() => loadRecords(currentScene));
    const [errorsChecked, setErrorsChecked] = useState<string[]>([]);
    const [autoPlay, setAutoPlay] = useState(false);
    const [demoReady, setDemoReady] = useState(false);
    const [note, setNote] = useState('');

    useEffect(() => {
        setIndex(0);
        setAnswers({});
        setQuizAnswers({});
        setRecords(loadRecords(currentScene));
        setErrorsChecked([]);
        setAutoPlay(false);
        setDemoReady(false);
        setNote('');
    }, [currentScene]);

    useEffect(() => {
        persistRecords(currentScene, records);
    }, [currentScene, records]);

    // 关键帧连播：仅在课堂演示模式与可播放场景下运行
    useEffect(() => {
        if (!autoPlay || !flow || totalDuration <= 0) return;
        const frames = flow.keyframes.filter(frame => frame.t > 0).sort((a, b) => a.t - b.t);
        if (frames.length === 0) {
            setAutoPlay(false);
            return;
        }
        let cursor = 0;
        const tick = () => {
            if (cursor >= frames.length) {
                setAutoPlay(false);
                pause();
                return;
            }
            setCurrentTime(clampKeyframeTime(frames[cursor]!.t, totalDuration));
            cursor += 1;
        };
        tick();
        const timer = window.setInterval(tick, 2200);
        return () => window.clearInterval(timer);
    }, [autoPlay, flow, totalDuration, setCurrentTime, pause]);

    // ↓↓↓ hooks 结束，以下允许早退 ↓↓↓
    if (!script) {
        return (
            <div className="classroom-script-panel empty-script">
                <div className="panel-section-title">课堂教学脚本</div>
                <div className="empty-hint">当前实验暂无精编课堂脚本，可直接调节参数进行自由探索。</div>
            </div>
        );
    }

    if (!flow || sections.length === 0) {
        return (
            <div className="classroom-script-panel" aria-label="课堂教学脚本">
                <div className="script-header">
                    <div className="script-badge">课堂教案</div>
                    <h4 className="script-title">{script.title}</h4>
                    <div className="script-subtitle">{script.subtitle}</div>
                </div>
                <p className="goal-text">{script.goal}</p>
                <p className="empty-hint">该实验的 12 段教学流程尚未编入。</p>
            </div>
        );
    }

    const activeSection = sections[Math.min(index, sections.length - 1)]!;

    const handleApplyDemo = () => {
        applyPreset(script.demoParams);
        onRunSimulation();
        play();
        setNote('已载入黄金参数并开始播放');
    };

    const handleStartCompare = () => {
        const { paramName, range, count } = script.compareFocus;
        setCompareConfig({ paramName, min: range[0], max: range[1], count });
        if (!compareMode) toggleCompareMode();
        setNote(`已发起 ${paramName} 参数对比（${count} 组）`);
    };

    const checkOf = (section: TeachingSection): TeachingCheck | undefined => section.check;

    const isCorrect = (section: TeachingSection, quizzes: typeof script.quizzes): boolean => {
        // 「预测问题」段没有独立 check，判定来自既有 quizzes：全部答对才解锁
        if (section.id === 'predict' && !section.check) {
            return quizzes.every((quiz, quizIndex) => quizAnswers[quizIndex] === quiz.answer);
        }
        const check = checkOf(section);
        if (!check) return true;
        return answers[section.id] === check.answer;
    };

    const unlocked = (target: number): boolean => {
        if (mode === 'demo') return true;
        for (let i = 0; i < target; i++) {
            if (!isCorrect(sections[i]!, script.quizzes)) return false;
        }
        return true;
    };

    const goTo = (target: number) => {
        const clamped = Math.max(0, Math.min(sections.length - 1, target));
        if (!unlocked(clamped)) {
            setNote('请先答对上一段的判定问题');
            return;
        }
        setIndex(clamped);
        setNote('');
    };

    const addRecord = () => {
        setRecords(prev => [...prev, recordRowFromState(flow.recordFields, parameters, currentTime)]);
        setNote('已记录当前参数（测量值请补填）');
    };

    const updateRecord = (rowIndex: number, key: string, value: string) => {
        setRecords(prev => prev.map((row, i) => (i === rowIndex ? { ...row, [key]: value } : row)));
    };

    const exportRecords = () => {
        if (records.length === 0) {
            setNote('暂无实验记录');
            return;
        }
        downloadCsv(`${currentScene}_records.csv`, recordsToCsv(flow.recordFields, records));
        setNote('已导出实验记录 CSV');
    };

    const locate = (t: number) => {
        if (totalDuration <= 0) {
            setNote('该实验为静态图表，无时间轴可定位');
            return;
        }
        // 关键帧按典型参数编写，换参数后物理时长可能更短：必须先夹取，提示实际定位时刻
        const clamped = clampKeyframeTime(t, totalDuration);
        setCurrentTime(clamped);
        setNote(
            clamped < t - 1e-6
                ? `关键帧 t = ${t} s 超出本段时长 ${totalDuration.toFixed(2)} s，已定位到 t = ${clamped.toFixed(2)} s`
                : `已定位到 t = ${clamped.toFixed(2)} s`
        );
    };

    const progress = ((index + 1) / sections.length) * 100;

    return (
        <div className="classroom-script-panel" aria-label="课堂教学脚本">
            <div className="script-header">
                <div className="script-badge">课堂教案 · 12 段</div>
                <h4 className="script-title">{script.title}</h4>
                <div className="script-subtitle">{script.subtitle}</div>
            </div>

            <div className="teach-quick-demo">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDemoReady(true)}>
                    下一步：进入启发演示
                </button>
                {demoReady && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={handleApplyDemo}>
                        ⚡ 一键载入黄金参数并播放
                    </button>
                )}
            </div>

            <div className="teach-mode-switch" role="group" aria-label="教学模式">
                <button
                    type="button"
                    className={`btn btn-sm ${mode === 'demo' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setMode('demo')}
                >
                    课堂演示
                </button>
                <button
                    type="button"
                    className={`btn btn-sm ${mode === 'inquiry' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setMode('inquiry')}
                >
                    学生探究
                </button>
                {mode === 'demo' && totalDuration > 0 && (
                    <button
                        type="button"
                        className={`btn btn-sm ${autoPlay ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setAutoPlay(prev => !prev)}
                    >
                        {autoPlay ? '停止连播' : '关键帧连播'}
                    </button>
                )}
            </div>

            <div className="teach-progress" aria-hidden="true">
                <span style={{ width: `${progress}%` }} />
            </div>

            <div className="teach-nav">
                <button type="button" className="btn btn-sm" onClick={() => goTo(index - 1)} disabled={index === 0}>
                    ← 上一段
                </button>
                <label className="teach-select-wrap">
                    <span className="visually-hidden">选择教学段</span>
                    <select
                        className="compare-select"
                        aria-label="选择教学段"
                        value={index}
                        onChange={event => goTo(Number(event.currentTarget.value))}
                    >
                        {sections.map((section, i) => (
                            <option key={section.id} value={i} disabled={!unlocked(i)}>
                                {i + 1}. {section.title}
                                {!unlocked(i) ? '（未解锁）' : ''}
                            </option>
                        ))}
                    </select>
                </label>
                <span className="teach-step-count">
                    {index + 1}/{sections.length}
                </span>
                <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => goTo(index + 1)}
                    disabled={index === sections.length - 1}
                >
                    下一段 →
                </button>
            </div>

            {note && (
                <p className="analysis-note" role="status">
                    {note}
                </p>
            )}

            <div className="script-body">
                <div className="step-content" data-section={activeSection.id}>
                    <div className="content-label">
                        【{activeSection.title}】{activeSection.summary}
                    </div>
                    <ul className="takeaways-list">
                        {activeSection.items.map((item, itemIndex) => (
                            <li key={itemIndex}>{item}</li>
                        ))}
                    </ul>

                    {activeSection.actions && activeSection.actions.length > 0 && (
                        <div className="step-actions">
                            {activeSection.actions.map((action, actionIndex) => (
                                <button
                                    key={actionIndex}
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => {
                                        if (action.kind === 'apply-demo') handleApplyDemo();
                                        else if (action.kind === 'compare') handleStartCompare();
                                        else if (action.kind === 'seek' && action.t !== undefined) locate(action.t);
                                        else if (action.kind === 'open-analysis') openAnalysis();
                                    }}
                                >
                                    {action.label}
                                </button>
                            ))}
                        </div>
                    )}

                    {activeSection.id === 'control' && (
                        <div className="compare-detail">
                            <div className="preset-params-list">
                                {Object.entries(script.demoParams).map(([key, value]) => (
                                    <span key={key} className="param-pill">
                                        {key} = {value}
                                    </span>
                                ))}
                            </div>
                            <span className="compare-desc">{script.compareFocus.description}</span>
                            <div className="step-actions">
                                <button className="btn btn-primary btn-sm" onClick={handleApplyDemo}>
                                    ⚡ 载入黄金参数并播放
                                </button>
                                <button className="btn btn-secondary btn-sm" onClick={handleStartCompare}>
                                    📊 发起参数对比
                                </button>
                            </div>
                        </div>
                    )}

                    {activeSection.id === 'observe' && (
                        <div className="teach-keyframes">
                            {flow.keyframes.map((frame, frameIndex) => (
                                <div key={frameIndex} className="teach-keyframe">
                                    <div>
                                        <strong>{frame.label}</strong>
                                        <span className="analysis-unit">
                                            {' '}
                                            {keyframeTimeText(frame.t, totalDuration)}
                                        </span>
                                    </div>
                                    <div className="analysis-unit">{frame.expect}</div>
                                    <button
                                        type="button"
                                        className="btn btn-sm btn-ghost"
                                        onClick={() => locate(frame.t)}
                                        disabled={totalDuration <= 0}
                                    >
                                        定位
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}

                    {activeSection.id === 'record' && (
                        <div className="teach-record">
                            <div className="step-actions">
                                <button type="button" className="btn btn-primary btn-sm" onClick={addRecord}>
                                    记录当前参数
                                </button>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={exportRecords}>
                                    导出记录 CSV
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-sm btn-ghost"
                                    onClick={() => setRecords([])}
                                    disabled={records.length === 0}
                                >
                                    清空
                                </button>
                            </div>
                            {records.length === 0 ? (
                                <p className="analysis-unit">
                                    还没有记录。点击「记录当前参数」开始，测量值列可手动填写。
                                </p>
                            ) : (
                                <div className="teach-record-scroll">
                                    <table>
                                        <thead>
                                            <tr>
                                                {flow.recordFields.map(field => (
                                                    <th key={field.key}>
                                                        {field.label}
                                                        <span className="analysis-unit">（{field.unit}）</span>
                                                    </th>
                                                ))}
                                                <th>操作</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {records.map((row, rowIndex) => (
                                                <tr key={rowIndex}>
                                                    {flow.recordFields.map(field => (
                                                        <td key={field.key}>
                                                            {field.readonly || field.param ? (
                                                                <span>{row[field.key] ?? ''}</span>
                                                            ) : (
                                                                <input
                                                                    className="analysis-number"
                                                                    aria-label={`${field.label}（${field.unit}）`}
                                                                    value={row[field.key] ?? ''}
                                                                    onChange={event =>
                                                                        updateRecord(
                                                                            rowIndex,
                                                                            field.key,
                                                                            event.currentTarget.value
                                                                        )
                                                                    }
                                                                />
                                                            )}
                                                        </td>
                                                    ))}
                                                    <td>
                                                        <button
                                                            type="button"
                                                            className="btn btn-sm btn-ghost"
                                                            onClick={() =>
                                                                setRecords(prev =>
                                                                    prev.filter((_, i) => i !== rowIndex)
                                                                )
                                                            }
                                                        >
                                                            删除
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                            <p className="analysis-unit">记录以 sceneId 为键保存在本机，切换实验后仍会保留。</p>
                        </div>
                    )}

                    {activeSection.id === 'error' && (
                        <div className="teach-errors">
                            {flow.errorSources.map(source => (
                                <label key={source} className="analysis-check">
                                    <input
                                        type="checkbox"
                                        checked={errorsChecked.includes(source)}
                                        onChange={event =>
                                            setErrorsChecked(prev =>
                                                event.currentTarget.checked
                                                    ? [...prev, source]
                                                    : prev.filter(item => item !== source)
                                            )
                                        }
                                    />
                                    {source}
                                </label>
                            ))}
                            <p className="analysis-unit">
                                已勾选 {errorsChecked.length}/{flow.errorSources.length} 项，可写入实验记录。
                            </p>
                        </div>
                    )}

                    {activeSection.id === 'conclusion' && (
                        <>
                            <div className="content-label">【核心知识与规律】</div>
                            <ul className="takeaways-list">
                                {script.conclusion.takeaways.map((item, takeawayIndex) => (
                                    <li key={takeawayIndex}>{item}</li>
                                ))}
                            </ul>
                            <div className="formulas-box">
                                {script.conclusion.formulas.map((formula, formulaIndex) => (
                                    <div key={formulaIndex} className="formula-code">
                                        <code>{formula}</code>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}

                    {activeSection.id === 'predict' && (
                        <div className="teach-quiz">
                            {script.quizzes.map((quiz, quizIndex) => {
                                const userAnswer = quizAnswers[quizIndex];
                                const answered = userAnswer !== undefined;
                                const correct = userAnswer === quiz.answer;
                                return (
                                    <div key={quizIndex} className="quiz-card">
                                        <div className="quiz-question">
                                            <span className="quiz-index">Q{quizIndex + 1}.</span> {quiz.question}
                                        </div>
                                        <div className="quiz-options">
                                            {quiz.options.map((option, optionIndex) => {
                                                let className = 'quiz-option';
                                                if (answered) {
                                                    if (optionIndex === userAnswer)
                                                        className += correct ? ' correct' : ' wrong';
                                                    else if (optionIndex === quiz.answer)
                                                        className += ' correct-target';
                                                }
                                                return (
                                                    <button
                                                        key={optionIndex}
                                                        className={className}
                                                        onClick={() =>
                                                            setQuizAnswers(prev => ({
                                                                ...prev,
                                                                [quizIndex]: optionIndex
                                                            }))
                                                        }
                                                    >
                                                        <span className="option-mark">
                                                            {String.fromCharCode(65 + optionIndex)}.
                                                        </span>
                                                        <span>{option}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        {answered && (
                                            <div
                                                className={`quiz-explanation ${correct ? 'exp-correct' : 'exp-wrong'}`}
                                            >
                                                <div className="exp-badge">
                                                    {correct ? '✅ 回答正确' : '❌ 存在典型认知偏差'}
                                                </div>
                                                <div className="exp-text">{quiz.misconception}</div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {checkOf(activeSection) && (
                        <CheckCard
                            check={checkOf(activeSection)!}
                            selected={answers[activeSection.id]}
                            onSelect={option => setAnswers(prev => ({ ...prev, [activeSection.id]: option }))}
                            reveal={mode === 'demo'}
                        />
                    )}

                    {mode === 'inquiry' && checkOf(activeSection) && !isCorrect(activeSection, script.quizzes) && (
                        <p className="analysis-warn">答对本题后解锁下一段。</p>
                    )}
                </div>
            </div>

            {mode === 'inquiry' && (
                <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                        setAnswers({});
                        setQuizAnswers({});
                        setIndex(0);
                        setNote('已重置探究进度');
                    }}
                >
                    重置探究进度
                </button>
            )}
        </div>
    );
}
