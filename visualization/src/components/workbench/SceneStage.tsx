import { rigReadoutKeys } from '../../utils/rigReadoutDock';
import { lazy, Suspense, useEffect, useState } from 'react';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { useSceneRig } from './useSceneRig';
import { useSimulationStore } from '../../store/simulationStore';
import { MeasurementToolbox } from '../tools/MeasurementToolbox';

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
    onFallback?: () => void;
    renderMode?: '3d' | '2d';
    dataOpen?: boolean;
}

/** 舞台视口：3D 器材装载（支持 3D/2D 模式切换与失败回退 2D Canvas） */
export function SceneStage({ renderMode = '3d', onFallback, dataOpen = false }: SceneStageProps) {
    const [compact, setCompact] = useState(false);
    const [portrait, setPortrait] = useState(false);
    const [shortPortrait, setShortPortrait] = useState(false);
    const [readoutDock, setReadoutDock] = useState<HTMLDivElement | null>(null);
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
        if (rigError && renderMode === '3d') onFallback?.();
    }, [rigError, renderMode, onFallback]);
    const dockRigReadout = show3D && rigReadoutKeys(currentScene).length > 0;
    const dockReadout =
        show3D &&
        ((currentScene === 'simple-pendulum' && (compact || shortPortrait || (portrait && dataOpen))) ||
            (currentScene === 'projectile' && shortPortrait));
    return (
        <>
            <div className="stage-viewport">
                <ErrorBoundary
                    key={show3D ? '3d' : '2d'}
                    onError={show3D ? onFallback : undefined}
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
                            <LazyStageRenderer>
                                {renderer => (
                                    <Suspense fallback={<EquipmentLoading />}>
                                        {rigReady && rig ? (
                                            <LazyEquipmentStage
                                                key={currentScene}
                                                rig={rig}
                                                renderer={renderer}
                                                readoutDock={dockReadout || dockRigReadout ? readoutDock : null}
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

                {/* 交互测量工具箱 (尺子 + 光电门，在 3D 实验舞台中可自由拖拽取用) */}
                {show3D && <MeasurementToolbox />}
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
