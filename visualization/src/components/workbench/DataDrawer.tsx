import { usesNativeModelChart } from '../../utils/trajectoryPresentation';
import { lazy, useEffect, useState } from 'react';
import { LazyPanel } from '../common/LazyPanel';
import { StateInspector } from '../simulation/StateInspector';
import { useSimulationStore } from '../../store/simulationStore';

// 非首屏关键组件懒加载（保持主 chunk 体积不变）
const ModelChartPanel = lazy(() => import('../charts/ModelChartPanel').then(m => ({ default: m.ModelChartPanel })));
const GraphPanel = lazy(() => import('../charts/GraphPanel').then(m => ({ default: m.GraphPanel })));
const AnalysisWorkbench = lazy(() =>
    import('../analysis/AnalysisWorkbench').then(m => ({ default: m.AnalysisWorkbench }))
);
const DiagnosticsPanel = lazy(() =>
    import('../diagnostics/DiagnosticsPanel').then(m => ({ default: m.DiagnosticsPanel }))
);
const PhotogateTimer = lazy(() => import('../simulation/PhotogateTimer').then(m => ({ default: m.PhotogateTimer })));

interface DataDrawerProps {
    onClose?: () => void;
    /** 从外部（教学面板动作）指定初始页签 */
    initialTab?: DataDrawerTab;
}

type DataDrawerTab = 'chart' | 'analysis';

/** 数据抽屉：图表 / 分析工具 + 光电门(air-track) + 状态检查器 + 诊断报告 */
export function DataDrawer({ onClose, initialTab = 'chart' }: DataDrawerProps) {
    const currentScene = useSimulationStore(s => s.currentScene);
    const [tab, setTab] = useState<DataDrawerTab>(initialTab);

    useEffect(() => {
        setTab(initialTab);
    }, [initialTab]);

    return (
        <div className="classroom-data-drawer-wrapper">
            <div className="data-drawer-header">
                <span className="data-drawer-title">📊 实验动力学图表与数据分析</span>
                <div className="data-drawer-tabs" role="tablist" aria-label="数据视图">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'chart'}
                        className={`data-drawer-tab ${tab === 'chart' ? 'active' : ''}`}
                        onClick={() => setTab('chart')}
                    >
                        数据图表
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'analysis'}
                        className={`data-drawer-tab ${tab === 'analysis' ? 'active' : ''}`}
                        onClick={() => setTab('analysis')}
                    >
                        分析工具
                    </button>
                </div>
                {onClose && (
                    <button type="button" className="btn btn-sm" onClick={onClose} aria-label="收起数据抽屉">
                        ✕ 收起
                    </button>
                )}
            </div>
            {tab === 'chart' ? (
                <div className="classroom-data-drawer">
                    <LazyPanel label="数据图表" errorText="图表加载失败">
                        {usesNativeModelChart(currentScene) ? <ModelChartPanel /> : <GraphPanel />}
                    </LazyPanel>
                    <div className="classroom-data-side">
                        {currentScene === 'air-track' && (
                            <LazyPanel label="数字毫秒计">
                                <PhotogateTimer />
                            </LazyPanel>
                        )}
                        <StateInspector />
                        <LazyPanel label="诊断报告">
                            <DiagnosticsPanel />
                        </LazyPanel>
                    </div>
                </div>
            ) : (
                <div className="classroom-data-drawer analysis-drawer-body">
                    <LazyPanel label="分析工具" errorText="分析工具加载失败">
                        <AnalysisWorkbench />
                    </LazyPanel>
                </div>
            )}
        </div>
    );
}
