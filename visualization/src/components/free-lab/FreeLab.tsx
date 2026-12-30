import { useEffect, useState } from 'react';
import { useFreeLabStore } from '../../store/freeLabStore';
import { useSimulationStore } from '../../store/simulationStore';
import { PanelSection } from '../common/PanelSection';
import { FreeLabStage } from './FreeLabStage';
import { FreeLabInspector } from './FreeLabInspector';

/**
 * 自由实验台（WP07 增量 3）— 页面壳。
 *
 * 入口是顶栏的「🧰 自由实验台」按钮（`appMode = 'free-lab'`），不新增路由、
 * 不改教材实验目录：123 个既有场景的导航、路由与工作台完全不动，本页面只是
 * 第三种顶层模式（与「🧪 组合实验台」同级）。
 *
 * 布局与 2D 舞台、检查器分离：本文件只做左栏（器材/历史/配置）与提示条，
 * 物理与渲染都不在这里。
 */

type JsonMode = 'reject' | 'ignore';

export function FreeLab() {
    const setAppMode = useSimulationStore(s => s.setAppMode);
    const hydrate = useFreeLabStore(s => s.hydrate);
    const endGesture = useFreeLabStore(s => s.endGesture);
    const addBody = useFreeLabStore(s => s.addBody);
    const addSpring = useFreeLabStore(s => s.addSpring);
    const addConstraint = useFreeLabStore(s => s.addConstraint);
    const selectedBodyId = useFreeLabStore(s => s.selectedBodyId);
    const undo = useFreeLabStore(s => s.undo);
    const redo = useFreeLabStore(s => s.redo);
    const canUndo = useFreeLabStore(s => s.undoStack.length > 0);
    const canRedo = useFreeLabStore(s => s.redoStack.length > 0);
    const undoDepth = useFreeLabStore(s => s.undoStack.length);
    const notice = useFreeLabStore(s => s.notice);
    const dismissNotice = useFreeLabStore(s => s.dismissNotice);
    const importJson = useFreeLabStore(s => s.importJson);
    const exportJson = useFreeLabStore(s => s.exportJson);
    const shareLink = useFreeLabStore(s => s.shareLink);
    const resetLab = useFreeLabStore(s => s.resetLab);
    const ignoredPaths = useFreeLabStore(s => s.ignoredPaths);
    const configHash = useFreeLabStore(s => s.configHash);

    const [jsonMode, setJsonMode] = useState<JsonMode>('reject');
    const [jsonText, setJsonText] = useState('');
    const [link, setLink] = useState('');
    const [copied, setCopied] = useState(false);
    /**
     * 挂载瞬间的地址（含 `#free-lab=` 深链）。
     *
     * 必须在**首次渲染**就抓下来：下面的"地址栏同步"副作用会先把 hash 改写成
     * 当前配置，如果 hydrate 之后才去读 location，深链就已经被默认配置覆盖了。
     */
    const [initialHref] = useState(() => (typeof window === 'undefined' ? '' : window.location.href));

    /**
     * 地址栏始终反映当前配置（`#free-lab=<token>`）：
     *   - 刷新页面 → App 识别深链 → 进自由实验台 → `hydrate` 从 hash 复现配置；
     *   - 直接把地址栏发给同事 = 分享链接。
     * 用 `replaceState` 而不是 `pushState`：不会把每一次参数微调灌进浏览器历史。
     */
    useEffect(() => {
        if (typeof window === 'undefined') return;
        window.history.replaceState(null, '', useFreeLabStore.getState().shareLink());
    }, [configHash]);

    // 挂载即恢复：分享链接 > 本地存档 > 默认配置（只跑一次）
    useEffect(() => {
        hydrate(initialHref || undefined);
        // 指针在任何地方松开都收尾一次手势，避免拖到画布外时历史卡在"进行中"
        const finish = () => endGesture();
        window.addEventListener('pointerup', finish);
        window.addEventListener('pointercancel', finish);
        return () => {
            window.removeEventListener('pointerup', finish);
            window.removeEventListener('pointercancel', finish);
        };
    }, [hydrate, endGesture, initialHref]);

    const handleExport = () => {
        const text = exportJson();
        setJsonText(text);
        if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return;
        try {
            const blob = new Blob([text], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = 'free-lab-config.json';
            anchor.click();
            URL.revokeObjectURL(url);
        } catch {
            // 无 Blob/URL 支持的环境（如 jsdom）只把 JSON 填进文本框，下载由浏览器负责
        }
    };

    const handleShare = () => {
        const url = shareLink();
        setLink(url);
        setCopied(false);
    };

    const handleCopy = async () => {
        if (!link) return;
        if (!navigator.clipboard) {
            setCopied(false);
            return;
        }
        try {
            await navigator.clipboard.writeText(link);
            setCopied(true);
        } catch {
            setCopied(false);
        }
    };

    return (
        <div className="classroom-scene free-lab-layout">
            <aside className="free-lab-panel" aria-label="自由实验台器材与配置">
                <PanelSection title="🧰 自由实验台">
                    <button type="button" className="btn btn-sm btn-block" onClick={() => setAppMode('scenes')}>
                        ← 返回教材实验
                    </button>
                    <p className="free-lab-hint">
                        自己搭力学实验：物体、重力、弹簧、阻尼、地面、摩擦、碰撞、约束；切换算法后画面与读数都来自该算法自己的
                        <code>SimulationResult</code>。
                    </p>
                </PanelSection>

                <PanelSection title="🧱 器材">
                    <div className="free-lab-palette">
                        <button type="button" className="btn btn-sm" onClick={addBody}>
                            ＋ 物体
                        </button>
                        <button type="button" className="btn btn-sm" onClick={addSpring}>
                            ＋ 弹簧
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm"
                            disabled={!selectedBodyId}
                            onClick={() => selectedBodyId && addConstraint(selectedBodyId, 'pin')}
                        >
                            ＋ 固定 pin
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm"
                            disabled={!selectedBodyId}
                            onClick={() => selectedBodyId && addConstraint(selectedBodyId, 'horizontal-guide')}
                        >
                            ＋ 水平导轨
                        </button>
                    </div>
                    <div className="free-lab-history">
                        <button
                            type="button"
                            className="btn btn-sm"
                            disabled={!canUndo}
                            onClick={undo}
                            title="Ctrl/Cmd+Z"
                        >
                            撤销（{undoDepth}）
                        </button>
                        <button type="button" className="btn btn-sm" disabled={!canRedo} onClick={redo}>
                            重做
                        </button>
                        <button type="button" className="btn btn-sm btn-danger-text" onClick={resetLab}>
                            清空重来
                        </button>
                    </div>
                </PanelSection>

                <PanelSection title="🗂 配置 JSON">
                    <div className="free-lab-json-mode" role="group" aria-label="未知字段策略">
                        <button
                            type="button"
                            className={`btn btn-sm${jsonMode === 'reject' ? ' active' : ''}`}
                            aria-pressed={jsonMode === 'reject'}
                            onClick={() => setJsonMode('reject')}
                            title="出现未建模字段即拒绝，并列出字段路径"
                        >
                            严格拒绝
                        </button>
                        <button
                            type="button"
                            className={`btn btn-sm${jsonMode === 'ignore' ? ' active' : ''}`}
                            aria-pressed={jsonMode === 'ignore'}
                            onClick={() => setJsonMode('ignore')}
                            title="忽略未建模字段并在提示里列出 ignoredPaths"
                        >
                            忽略未知字段
                        </button>
                    </div>
                    <textarea
                        className="free-lab-json"
                        aria-label="实验配置 JSON"
                        data-testid="free-lab-json"
                        value={jsonText}
                        placeholder="粘贴配置 JSON 后点「导入 JSON」"
                        onChange={event => setJsonText(event.target.value)}
                    />
                    <div className="free-lab-json-actions">
                        <button type="button" className="btn btn-sm" onClick={handleExport}>
                            导出 JSON
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => importJson(jsonText, jsonMode)}
                        >
                            导入 JSON
                        </button>
                    </div>
                    {ignoredPaths.length > 0 && (
                        <p className="free-lab-hint" data-testid="free-lab-ignored">
                            ignoredPaths：{ignoredPaths.join('、')}
                        </p>
                    )}
                </PanelSection>

                <PanelSection title="🔗 分享链接">
                    <button type="button" className="btn btn-sm btn-block" onClick={handleShare}>
                        生成分享链接（当前配置）
                    </button>
                    {link && (
                        <>
                            <input className="free-lab-link" readOnly aria-label="分享链接" value={link} />
                            <div className="free-lab-json-actions">
                                <button type="button" className="btn btn-sm" onClick={handleCopy}>
                                    复制
                                </button>
                                <span className="free-lab-hint">{copied ? '已复制' : '链接包含完整配置'}</span>
                            </div>
                        </>
                    )}
                    <p className="free-lab-hint">链接把配置放在 URL hash（#free-lab=…），刷新或换设备打开都能复现。</p>
                </PanelSection>

                {notice && (
                    <div
                        className={`free-lab-notice ${notice.kind === 'error' ? 'is-error' : 'is-info'}`}
                        role={notice.kind === 'error' ? 'alert' : 'status'}
                        data-testid="free-lab-notice"
                    >
                        <div className="free-lab-notice-head">
                            <span>{notice.message}</span>
                            <button type="button" className="btn btn-sm" onClick={dismissNotice}>
                                知道了
                            </button>
                        </div>
                        {notice.paths && notice.paths.length > 0 && (
                            <ul>
                                {notice.paths.map(path => (
                                    <li key={path}>{path}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}
            </aside>

            <FreeLabStage />
            <FreeLabInspector />
        </div>
    );
}
