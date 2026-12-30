import { rigReadoutKeys } from '../../utils/rigReadoutDock';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { useSceneRig } from './useSceneRig';
import { useSimulationStore } from '../../store/simulationStore';
import { MeasurementToolbox } from '../tools/MeasurementToolbox';
import type { StageMeasureApi, StageMeasureSink } from '../simulation3d/stageMeasure';

// EquipmentStage 自带完整的 Three.js (≈450 kB gzip)，用 lazy 隔离出首屏 bundle
const LazyEquipmentStage = lazy(() =>
    import('../simulation3d/EquipmentStage').then(m => ({ default: m.EquipmentStage }))
);

// WebGL 上下文拥有者 (#81)：renderer/canvas 常驻，跨场景复用；同为 three 消费方，必须 lazy
const LazyStageRenderer = lazy(() => import('../simulation3d/StageRenderer').then(m => ({ default: m.StageRenderer })));

// SimulationCanvas 2D 渲染链同样 lazy，与 3D 路径对称 (#16)
const LazySimulationCanvas = lazy(() =>
    import('../simulation/SimulationCanvas').then(m => ({ default: m.SimulationCanvas }))
);

function EquipmentLoading() {
    return (
        <div className="equipment-loading">
            <div className="loading-spinner" />
            <span>加载 3D 实验器材…</span>
        </div>
    );
}

interface SceneStageProps {
    /**
     * 3D 失败回退通知。
     * `deviceLevel=true` 表示 WebGL 本身不可用（初始化失败 / 上下文丢失未恢复），
     * 上层应**记忆性**回退 2D，不再逐场景重试；false 表示该场景自身出错。
     */
    onFallback?: (reason: string, options: { deviceLevel: boolean }) => void;
    renderMode?: '3d' | '2d';
    dataOpen?: boolean;
}

/** 舞台视口：3D 器材装载（支持 3D/2D 模式切换与失败回退 2D Canvas） */
export function SceneStage({ renderMode = '3d', onFallback, dataOpen = false }: SceneStageProps) {
    const [compact, setCompact] = useState(false);
    const [portrait, setPortrait] = useState(false);
    const [shortPortrait, setShortPortrait] = useState(false);
    const [readoutDock, setReadoutDock] = useState<HTMLDivElement | null>(null);
    /** 测量工具箱的数据源（EquipmentStage 写入，工具箱读取；2D 下清空） */
    const measureSink: StageMeasureSink = useRef<StageMeasureApi | null>(null);
    useEffect(() => {
        const query = window.matchMedia?.('(max-width: 820px) and (max-height: 520px)');
        if (!query) return;
        const update = () => setCompact(query.matches);
        update();
        query.addEventListener?.('change', update);
        return () => query.removeEventListener?.('change', update);
    }, []);
    useEffect(() => {
        const query = window.matchMedia?.('(max-width: 480px) and (min-height: 521px)');
        if (!query) return;
        const update = () => setPortrait(query.matches);
        update();
        query.addEventListener?.('change', update);
        return () => query.removeEventListener?.('change', update);
    }, []);
    useEffect(() => {
        const query = window.matchMedia?.('(max-width: 480px) and (min-height: 521px) and (max-height: 720px)');
        if (!query) return;
        const update = () => setShortPortrait(query.matches);
        update();
        query.addEventListener?.('change', update);
        return () => query.removeEventListener?.('change', update);
    }, []);
    const currentScene = useSimulationStore(s => s.currentScene);
    const { rig, rigReady, rigError, is3DScene } = useSceneRig(currentScene);
    // rig 加载失败时必须真的回退 2D Canvas, 否则下方那句「已回退 2D 画面」只是空承诺,
    // 用户会对着永久 spinner 什么也做不了
    const show3D = is3DScene && renderMode === '3d' && !rigError;

    useEffect(() => {
        if (rigError && renderMode === '3d') onFallback?.(rigError, { deviceLevel: false });
    }, [rigError, renderMode, onFallback]);
    const dockRigReadout = show3D && rigReadoutKeys(currentScene).length > 0;
    const dockReadout =
        show3D &&
        ((currentScene === 'simple-pendulum' && (compact || shortPortrait || (portrait && dataOpen))) ||
            (currentScene === 'projectile' && shortPortrait));
    return (
        <>
            <div className="stage-viewport" data-render-mode={show3D ? '3d' : '2d'}>
                <ErrorBoundary
                    key={show3D ? '3d' : '2d'}
                    onError={
                        show3D
                            ? error => onFallback?.(error.message || '3D 舞台渲染异常', { deviceLevel: false })
                            : undefined
                    }
                    label="3D 实验舞台"
                    fallback={
                        <Suspense
                            fallback={
                                <div className="equipment-loading">
                                    <div className="loading-spinner" />
                                    <span>加载 2D 仿真画面…</span>
                                </div>
                            }
                        >
                            <LazySimulationCanvas />
                            <div className="equipment-error" role="alert">
                                ⚠ 该实验 3D 渲染出错，已回退到 2D 画面
                            </div>
                        </Suspense>
                    }
                >
                    {show3D ? (
                        <Suspense fallback={<EquipmentLoading />}>
                            {/* 等新 rig 时只卸载器材，不卸载持有 WebGL context 的舞台。 */}
                            <LazyStageRenderer
                                onUnavailable={reason => onFallback?.(reason, { deviceLevel: true })}
                                onGeneration={() => {
                                    // 上下文恢复后旧场景的 GPU 资源已作废：清空测量数据源，
                                    // 由重建后的 EquipmentStage 重新写入，避免工具箱读到失效投影。
                                    measureSink.current = null;
                                }}
                            >
                                {renderer => (
                                    <Suspense fallback={<EquipmentLoading />}>
                                        {rigReady && rig ? (
                                            <LazyEquipmentStage
                                                key={currentScene}
                                                rig={rig}
                                                renderer={renderer}
                                                readoutDock={dockReadout || dockRigReadout ? readoutDock : null}
                                                measureSink={measureSink}
                                            />
                                        ) : (
                                            <EquipmentLoading />
                                        )}
                                    </Suspense>
                                )}
                            </LazyStageRenderer>
                        </Suspense>
                    ) : (
                        <Suspense
                            fallback={
                                <div className="equipment-loading">
                                    <div className="loading-spinner" />
                                    <span>加载 2D 仿真画面…</span>
                                </div>
                            }
                        >
                            <LazySimulationCanvas />
                        </Suspense>
                    )}
                </ErrorBoundary>

                {/* 交互测量工具箱 (尺子 + 光电门)：读舞台投影与引擎轨迹，不自己编数据 */}
                {show3D && <MeasurementToolbox measureSink={measureSink} />}
            </div>
            {(dockReadout || dockRigReadout) && (
                <div className={dockRigReadout ? 'rig-readout-dock' : 'pendulum-readout-dock'} ref={setReadoutDock} />
            )}
            {rigError && renderMode === '3d' && !onFallback && (
                <div className="equipment-error" role="alert">
                    ⚠ {rigError}
                </div>
            )}
        </>
    );
}
