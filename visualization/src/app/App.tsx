import { lazy, Suspense, useEffect, useState } from 'react';
import { useSimulationStore } from '../store/simulationStore';
import { OCRPanel } from '../components/ocr/OCRPanel';
import { GuidancePanel } from '../components/guidance/GuidancePanel';
import { PanelSection } from '../components/common/PanelSection';
import { connectPhysVisLabOS, isLabOSEmbed } from '../integrations/lab-os.mjs';

// WorkbenchScene 静态导入会把整条 2D 渲染链 + physics-core 求解器拖进首屏
// (SimulationCanvas / rendering / runSceneSimulation ≈ 300+ kB), 用 lazy 隔离;
// 场景打开后才下载对应 chunk。3D 器材 rig 在其内部继续按域懒加载。
const LazyWorkbenchScene = lazy(() =>
    import('../components/workbench/WorkbenchScene').then(m => ({ default: m.WorkbenchScene }))
);
// 组合实验台 (L4) 同样 lazy — three.js 交互舞台不进首屏包
const LazyCompositionLab = lazy(() =>
    import('../components/composition/CompositionLab').then(m => ({ default: m.CompositionLab }))
);

const LazyProjectileSandbox = lazy(() =>
    import('../components/composition/projectile/ProjectileSandbox').then(m => ({ default: m.ProjectileSandbox }))
);

// 自由实验台 (WP07 增量 3) 同样 lazy —— 自带画布/编辑器/误差对比面板，不进首屏包
const LazyFreeLab = lazy(() => import('../components/free-lab/FreeLab').then(m => ({ default: m.FreeLab })));

// 场景配置及 Suspense 内容就绪后连接；可见性仅为提示，不控制仿真时间轴。
function LabOSBridge() {
    const initialized = useSimulationStore(s => s.scenes.length > 0);
    useEffect(() => {
        if (!initialized) return;
        let bridge: ReturnType<typeof connectPhysVisLabOS> | undefined;
        const dispose = () => {
            bridge?.dispose();
            bridge = undefined;
            delete document.documentElement.dataset.labOsVisible;
            delete document.documentElement.dataset.labOsFocused;
        };
        const connect = () => {
            if (bridge) return;
            bridge = connectPhysVisLabOS({
                onTheme: theme => {
                    const state = useSimulationStore.getState();
                    if (state.theme !== theme) state.toggleTheme();
                },
                onVisibility: ({ visible, focused }) => {
                    document.documentElement.dataset.labOsVisible = String(visible);
                    document.documentElement.dataset.labOsFocused = String(focused);
                }
            });
            bridge.ready();
        };
        const resume = (event: PageTransitionEvent) => {
            if (event.persisted) connect();
        };
        connect();
        window.addEventListener('pagehide', dispose);
        window.addEventListener('pageshow', resume);
        return () => {
            window.removeEventListener('pagehide', dispose);
            window.removeEventListener('pageshow', resume);
            dispose();
        };
    }, [initialized]);
    return null;
}

export function App() {
    const embedded = isLabOSEmbed();
    const errorMessage = useSimulationStore(s => s.errorMessage);
    const theme = useSimulationStore(s => s.theme);
    const appMode = useSimulationStore(s => s.appMode);
    // action selectors 返回稳定引用, 不会触发重渲染
    const setErrorMessage = useSimulationStore(s => s.setErrorMessage);
    const toggleTheme = useSimulationStore(s => s.toggleTheme);
    const ensureScenesLoaded = useSimulationStore(s => s.ensureScenesLoaded);
    const setAppMode = useSimulationStore(s => s.setAppMode);
    /**
     * 分享链接深链：地址栏出现 `#free-lab=<token>` 时直接进入自由实验台。
     *
     * 这里**只做字符串判断**，不 import 配置解码器 —— App 在首屏包里，
     * 引入 physics-core 会把 194 kB 的 vendor-physics 拖进首屏（预算 70 kB）。
     * 真正的解码发生在懒加载的 FreeLab 里（`hydrate`），失败会以提示形式回落到默认配置。
     */
    const [freeLabDeepLink] = useState(
        () => typeof window !== 'undefined' && window.location.hash.startsWith('#free-lab=')
    );
    useEffect(() => {
        if (freeLabDeepLink) setAppMode('free-lab');
    }, [freeLabDeepLink, setAppMode]);
    const [projectileSandbox, setProjectileSandbox] = useState(false);
    const assembleProjectile = () => {
        setProjectileSandbox(true);
        setAppMode('composition-lab');
    };

    // 挂载即预载全部场景配置(懒加载领域 chunk)
    useEffect(() => {
        ensureScenesLoaded();
    }, [ensureScenesLoaded]);

    // #118：将主题镜像到 <html class="light">，使 createPortal 到 document.body 的浮层
    //（OCR 弹窗 / 导学面板）也能继承 :root 设计令牌并在亮色下正确取色（令牌见 styles.css :root / :root.light）。
    useEffect(() => {
        document.documentElement.classList.toggle('light', theme === 'light');
    }, [theme]);

    return (
        <div className={`app ${theme}`}>
            <header className="top-bar classroom-top-bar">
                <div className="top-bar-left">
                    <svg className="world-engine-mark" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
                        <path d="M20 4 35 12v16L20 36 5 28V12Z M5 12l15 8 15-8M20 20v16" />
                        <circle cx="20" cy="20" r="2.5" />
                    </svg>
                    <div className="world-engine-brand">
                        <p className="world-engine-wordmark" aria-hidden="true">
                            PHYSVIS <span>//</span> WORLD ENGINE
                        </p>
                        <h1 className="app-title">物理教学可视化平台</h1>
                    </div>
                </div>
                <div className="top-bar-right">
                    <button
                        className="btn btn-sm"
                        onClick={() => {
                            setProjectileSandbox(false);
                            setAppMode(appMode === 'composition-lab' ? 'scenes' : 'composition-lab');
                        }}
                    >
                        {appMode === 'composition-lab' ? '📚 教材实验' : '🧪 组合实验台'}
                    </button>
                    {appMode !== 'free-lab' && (
                        <button
                            className="btn btn-sm"
                            onClick={() => {
                                setProjectileSandbox(false);
                                setAppMode('free-lab');
                            }}
                        >
                            🧰 自由实验台
                        </button>
                    )}
                    {!embedded && <OCRPanel />}
                    <GuidancePanel />
                    <button className="btn btn-sm" onClick={toggleTheme}>
                        {theme === 'dark' ? '☀ 浅色' : '🌙 深色'}
                    </button>
                </div>
            </header>

            {errorMessage && (
                <div className="error-banner" role="alert">
                    <span>{errorMessage}</span>
                    <button className="error-close" aria-label="关闭错误提示" onClick={() => setErrorMessage(null)}>
                        x
                    </button>
                </div>
            )}

            <main className="main-content">
                <Suspense
                    fallback={
                        <div className="classroom-scene">
                            <PanelSection title="加载实验场景…">
                                <div style={{ padding: 12, color: '#94a3b8', fontSize: 12 }}>
                                    首次打开需加载场景与渲染模块
                                </div>
                            </PanelSection>
                        </div>
                    }
                >
                    {appMode === 'free-lab' ? (
                        <LazyFreeLab />
                    ) : appMode === 'composition-lab' ? (
                        projectileSandbox ? (
                            <LazyProjectileSandbox onReturn={() => setProjectileSandbox(false)} />
                        ) : (
                            <LazyCompositionLab
                                onExit={() => setAppMode('scenes')}
                                onAssembleProjectile={assembleProjectile}
                            />
                        )
                    ) : (
                        <LazyWorkbenchScene onAssembleProjectile={assembleProjectile} />
                    )}
                    {embedded && <LabOSBridge />}
                </Suspense>
            </main>
        </div>
    );
}
