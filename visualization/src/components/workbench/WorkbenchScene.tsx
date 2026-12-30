import { lazy, useCallback, useEffect, useRef, useState } from 'react';
import { enablePendulumTimeline, useSimulationStore } from '../../store/simulationStore';
import { LazyPanel } from '../common/LazyPanel';
import { OverlayDrawer } from '../common/OverlayDrawer';
import { ExportDataButton } from '../export/ExportDataButton';
import { PlaybackControls } from '../controls/PlaybackControls';
import { TextbookDirectory } from './TextbookDirectory';
import { SceneStage } from './SceneStage';
import { InspectorPanel } from './InspectorPanel';
import { DataDrawer } from './DataDrawer';
import { useSceneSimulation } from './useSceneSimulation';
import { useCompareSimulations } from './useCompareSimulations';
import { CurrentPendulumBindingPreview } from './PendulumBindingPreview';
import { hasSceneRig } from '../simulation3d/rigs';
import { resetWebGLProbeCache } from '../simulation3d/webglCapability';

const NARROW_DIRECTORY_QUERY = '(max-width: 820px)';

const FormulaPanel = lazy(() => import('../formula/FormulaPanel').then(m => ({ default: m.FormulaPanel })));
const DenseSeriesPreview = lazy(() => import('./DenseSeriesPreview'));

function DenseSeriesEntry() {
    const [active, setActive] = useState(false);
    return (
        <section>
            <h4>曲线采样 · 高密合成数据</h4>
            {active ? (
                <LazyPanel label="高密曲线">
                    <DenseSeriesPreview />
                </LazyPanel>
            ) : (
                <button type="button" className="btn btn-secondary" onClick={() => setActive(true)}>
                    打开高密曲线验证
                </button>
            )}
        </section>
    );
}

/**
 * 课堂演示工作台 — 所有场景的统一入口。
 * 壳组件只做布局编排；仿真/对比/3D 逻辑由 hooks 提供。
 */
export function WorkbenchScene({ onAssembleProjectile }: { onAssembleProjectile?: () => void }) {
    const currentScene = useSimulationStore(s => s.currentScene);
    const sceneLoadVersion = useSimulationStore(s => s.sceneLoadVersion);
    const scenes = useSimulationStore(s => s.scenes);
    const [formulaOpen, setFormulaOpen] = useState(false);
    const recorded = useSimulationStore(s => s.recordedPendulum);
    const ready = useSimulationStore(s => s.simulationResult !== null);
    const [recordingLoading, setRecordingLoading] = useState(false);
    const [recordingError, setRecordingError] = useState(false);
    const recordingRequest = useRef(0);
    useEffect(
        () => () => {
            recordingRequest.current++;
        },
        []
    );
    const activateRecording = useCallback(async () => {
        const start = useSimulationStore.getState();
        if (start.recordedPendulum || start.currentScene !== 'simple-pendulum' || !start.simulationResult) return;
        const request = ++recordingRequest.current;
        setRecordingLoading(true);
        setRecordingError(false);
        try {
            const { loadSyntheticPendulumDemo } = await import('../../scientific/fixtures/syntheticPendulum');
            const active = useSimulationStore.getState();
            if (
                recordingRequest.current === request &&
                active.sceneLoadVersion === start.sceneLoadVersion &&
                active.enterRecordedPendulum(loadSyntheticPendulumDemo())
            ) {
                setFormulaOpen(false);
            }
        } catch {
            if (recordingRequest.current === request) setRecordingError(true);
        } finally {
            if (recordingRequest.current === request) setRecordingLoading(false);
        }
    }, []);
    const toggleRecording = () => {
        const start = useSimulationStore.getState();
        if (start.recordedPendulum) start.leaveRecordedPendulum();
        else void activateRecording();
    };

    const [galleryOpen, setGalleryOpen] = useState(false);
    const [pendingGalleryRecording, setPendingGalleryRecording] = useState<number | null>(null);
    const galleryTrigger = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (pendingGalleryRecording === null) return;
        if (currentScene !== 'simple-pendulum' || sceneLoadVersion !== pendingGalleryRecording) {
            setPendingGalleryRecording(null);
        } else if (ready) {
            setPendingGalleryRecording(null);
            void activateRecording();
        }
    }, [activateRecording, currentScene, pendingGalleryRecording, ready, sceneLoadVersion]);

    const openGalleryEntry = (recording: boolean) => {
        if (recording && !enablePendulumTimeline) return;
        recordingRequest.current++;
        setRecordingLoading(false);
        setRecordingError(false);
        const state = useSimulationStore.getState();
        if (state.currentScene !== 'simple-pendulum') state.setScene('simple-pendulum');
        else if (!recording && state.recordedPendulum) state.leaveRecordedPendulum();
        setPendingGalleryRecording(recording ? useSimulationStore.getState().sceneLoadVersion : null);
        setGalleryOpen(false);
    };
    const [dataOpen, setDataOpen] = useState(false);
    const [dataTab, setDataTab] = useState<'chart' | 'analysis'>('chart');
    const [narrow, setNarrow] = useState(
        () => typeof window !== 'undefined' && window.matchMedia?.(NARROW_DIRECTORY_QUERY).matches === true
    );
    const [directoryOpen, setDirectoryOpen] = useState(false);
    const [inspectorReopenHost, setInspectorReopenHost] = useState<HTMLSpanElement | null>(null);
    const directoryTrigger = useRef<HTMLButtonElement>(null);
    const desktopDirectory = useRef<HTMLElement>(null);
    const transferDirectoryFocus = useRef(false);
    const closeDirectory = () => setDirectoryOpen(false);

    // 教学面板「打开分析工具」动作：展开数据抽屉并切到分析页，不改动 2D 板书版面
    useEffect(() => {
        const openAnalysis = () => {
            setDataOpen(true);
            setDataTab('analysis');
        };
        window.addEventListener('physvis:open-analysis', openAnalysis);
        return () => window.removeEventListener('physvis:open-analysis', openAnalysis);
    }, []);

    useEffect(() => {
        const media = window.matchMedia?.(NARROW_DIRECTORY_QUERY);
        if (!media) return;
        const sync = () => {
            setNarrow(media.matches);
            if (!media.matches) {
                transferDirectoryFocus.current = Boolean(document.activeElement?.closest('.directory-drawer-panel'));
                setDirectoryOpen(false);
            }
        };
        sync();
        media.addEventListener('change', sync);
        return () => media.removeEventListener('change', sync);
    }, []);

    useEffect(() => {
        if (!narrow && transferDirectoryFocus.current) {
            transferDirectoryFocus.current = false;
            desktopDirectory.current?.querySelector('input')?.focus();
        }
    }, [narrow]);

    const [requestedMode, setRenderMode] = useState<'3d' | '2d'>('3d');
    /**
     * 3D 回退状态。
     * `deviceLevel` 表示 WebGL 本身不可用（初始化失败 / 上下文丢失未恢复）—— 这种失败
     * 与场景无关，必须**记忆**下来：否则用户每切一个实验就要重踩一次同样的异常，
     * 每个场景都闪一下 3D 再回退 2D。场景级失败仍然逐场景重置。
     */
    const [fallback, setFallback] = useState<{ scene: string; reason: string | null; deviceLevel: boolean } | null>(
        null
    );
    const failed = fallback !== null && (fallback.deviceLevel || fallback.scene === currentScene);
    const renderMode = failed ? '2d' : requestedMode;
    useEffect(() => {
        // 切场景只清「场景级」失败；设备级失败保留，用户可显式点「3D 器材」重试
        setFallback(prev => (prev && prev.deviceLevel ? prev : null));
    }, [currentScene]);
    const is3DScene = hasSceneRig(currentScene);

    const scene = scenes.find(s => s.id === currentScene);
    const { runSimulation, scheduleSimulation } = useSceneSimulation();
    useCompareSimulations();

    return (
        <div className="classroom-scene">
            {!narrow && (
                <aside className="classroom-directory" ref={desktopDirectory}>
                    <TextbookDirectory />
                </aside>
            )}

            <main className="classroom-stage">
                <div className="stage-toolbar">
                    <div className="stage-heading">
                        <div>
                            <div className="stage-kicker">课堂演示模式</div>
                            <h2>{scene?.name ?? '物理实验'}</h2>
                        </div>
                        {narrow && (
                            <button
                                ref={directoryTrigger}
                                type="button"
                                className="btn btn-sm directory-drawer-trigger"
                                aria-haspopup="dialog"
                                aria-expanded={directoryOpen}
                                onClick={() => setDirectoryOpen(true)}
                            >
                                实验目录
                            </button>
                        )}
                        {narrow && !recorded && <span className="inspector-reopen-slot" ref={setInspectorReopenHost} />}
                    </div>
                    <div className="stage-actions">
                        <button
                            ref={galleryTrigger}
                            className="btn btn-sm"
                            type="button"
                            aria-haspopup="dialog"
                            aria-expanded={galleryOpen}
                            onClick={() => setGalleryOpen(true)}
                        >
                            实验示例
                        </button>
                        {currentScene === 'projectile' && onAssembleProjectile && (
                            <button type="button" className="btn btn-sm" onClick={onAssembleProjectile}>
                                在沙盒装配平抛
                            </button>
                        )}
                        {is3DScene && (
                            <div className="segmented-switch" aria-label="演示维度切换">
                                <button
                                    type="button"
                                    className={`btn btn-sm ${renderMode === '3d' ? 'btn-primary' : 'btn-secondary'}`}
                                    onClick={() => {
                                        setFallback(null);
                                        // 显式重试：清掉探测缓存，设备/驱动已修复时能真正回到 3D
                                        resetWebGLProbeCache();
                                        setRenderMode('3d');
                                    }}
                                    title="切换到 3D 实验器材仿真模式"
                                >
                                    🧊 3D 器材
                                </button>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${renderMode === '2d' ? 'btn-primary' : 'btn-secondary'}`}
                                    onClick={() => {
                                        setFallback(null);
                                        setRenderMode('2d');
                                    }}
                                    title="切换到 2D 板书示意模式"
                                >
                                    📐 2D 板书
                                </button>
                            </div>
                        )}
                        <button
                            className="btn btn-secondary"
                            onClick={() =>
                                setDataOpen(prev => {
                                    if (!prev) setDataTab('chart');
                                    return !prev;
                                })
                            }
                        >
                            {dataOpen ? '收起数据' : '数据/图像'}
                        </button>
                        {currentScene === 'simple-pendulum' && enablePendulumTimeline && (
                            <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={toggleRecording}
                                disabled={!ready || recordingLoading}
                            >
                                {recorded ? '退出 CSV 演示' : '独立 CSV 演示'}
                            </button>
                        )}
                        {!recorded && <ExportDataButton />}
                        {!recorded && (
                            <button className="btn btn-primary" onClick={() => setFormulaOpen(true)}>
                                公式推导
                            </button>
                        )}
                    </div>
                </div>

                {recorded && (
                    <p className="time-label" aria-label="当前合成数据源">
                        {recorded.title}（非实测；空段无观测）
                    </p>
                )}
                {recordingError && currentScene === 'simple-pendulum' && <p role="alert">无法加载独立 CSV 演示</p>}
                {failed && (
                    <div className="equipment-error" role="alert">
                        ⚠ {fallback?.reason ?? '该实验 3D 渲染出错'}，已回退到 2D 画面
                    </div>
                )}
                <SceneStage
                    renderMode={renderMode}
                    dataOpen={dataOpen}
                    onFallback={(reason, options) =>
                        setFallback({ scene: currentScene, reason, deviceLevel: options.deviceLevel })
                    }
                />
                <PlaybackControls />

                {dataOpen && <DataDrawer initialTab={dataTab} onClose={() => setDataOpen(false)} />}
            </main>

            {!recorded && (
                <InspectorPanel
                    renderMode={renderMode}
                    onRunSimulation={runSimulation}
                    onScheduleSimulation={scheduleSimulation}
                    reopenHost={narrow ? inspectorReopenHost : null}
                />
            )}

            <OverlayDrawer
                open={galleryOpen}
                onClose={() => setGalleryOpen(false)}
                triggerRef={galleryTrigger}
                title="实验示例"
                overlayClassName="formula-drawer-overlay"
                panelClassName="formula-drawer science-gallery-panel"
                headerClassName="formula-drawer-head"
                closeClassName="btn btn-sm"
                closeAriaLabel="关闭实验示例"
            >
                <div className="science-gallery-entries">
                    {galleryOpen && currentScene === 'simple-pendulum' && <CurrentPendulumBindingPreview />}
                    <section>
                        <h4>求解器 · 单摆仿真</h4>
                        <p>可调整摆长和初始角度；图表与摆球读取同一时刻的求解结果。</p>
                        <button type="button" className="btn btn-primary" onClick={() => openGalleryEntry(false)}>
                            打开单摆仿真
                        </button>
                    </section>
                    <section>
                        <h4>独立数据 · 单摆 CSV 回放</h4>
                        <p>合成样本，非实测。使用同一视图；0.90–1.50 秒之间没有采集点，不跨缺口连线。</p>
                        <button
                            type="button"
                            className="btn btn-primary"
                            disabled={!enablePendulumTimeline}
                            onClick={() => openGalleryEntry(true)}
                        >
                            打开单摆 CSV 回放
                        </button>
                    </section>
                    <DenseSeriesEntry />
                </div>
            </OverlayDrawer>

            <OverlayDrawer
                open={narrow && directoryOpen}
                onClose={closeDirectory}
                triggerRef={directoryTrigger}
                title="实验目录"
                overlayClassName="formula-drawer-overlay directory-drawer-overlay"
                panelClassName="directory-drawer-panel"
                headerClassName="formula-drawer-head"
                closeClassName="btn btn-sm"
                closeAriaLabel="关闭实验目录"
            >
                <TextbookDirectory onSelect={closeDirectory} />
            </OverlayDrawer>

            <OverlayDrawer
                open={formulaOpen}
                onClose={() => setFormulaOpen(false)}
                title="公式推导"
                headerBadge={<span>按需讲解</span>}
                overlayClassName="formula-drawer-overlay"
                panelClassName="formula-drawer"
                headerClassName="formula-drawer-head"
                closeClassName="btn btn-sm"
                closeText="关闭"
            >
                <LazyPanel label="公式推导" title="公式说明">
                    <FormulaPanel />
                </LazyPanel>
            </OverlayDrawer>
        </div>
    );
}
