/**
 * StageRenderer — WebGL 上下文拥有者 (#81) + 可靠性状态机 (WP05)
 *
 * 把 renderer/canvas 的生命周期从 EquipmentStage（按场景 key remount）提升到本组件
 * （不随场景切换重挂）：上下文与 shader 程序缓存跨场景常驻，切换场景只重建 Scene 内容。
 *
 * 所有权与生命周期：
 *   - 挂载于 SceneStage 的 show3D 分支之下 —— 切 2D 模式 / 离开工作台时随子树卸载，
 *     在卸载回调里 dispose + forceContextLoss（全应用唯一做上下文销毁的地方）；
 *   - 不按 currentScene 加 key —— 场景切换不经过本组件；
 *   - StrictMode dev 双挂载只发生在页面加载时（create→dispose→create 各一次），
 *     场景切换路径上不存在双建。
 *
 * WP05 新增的可靠性状态（失败原因不再靠 ErrorBoundary 猜）：
 *   - `failed`：WebGL 初始化失败（无 GPU / 禁用 WebGL / 驱动黑名单）。
 *     捕获构造异常并向上报告可读原因，上层据此**记忆性**回退 2D，不再每个场景重试；
 *   - `lost`：运行期 `webglcontextlost`。先挂遮罩暂停画面，等 `webglcontextrestored`
 *     后递增 generation 重建场景（旧 GPU 资源在丢上下文时已全部作废）；
 *   - 超时未恢复 → 同样报告失败并回退 2D，避免用户对着黑屏等待。
 *
 * renderer 通过 render-prop 注入 EquipmentStage；#70 的 key remount + sceneId 绑定 rig
 * 语义在 children 一侧原样保留。
 */
import { Fragment, createElement, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { currentRenderPerfTier, describeWebGLSupport, pixelRatioCap, probeWebGLSupport } from './webglCapability';
import { invalidateStudioEnvironment } from './primitives';
import { useSimulationStore } from '../../store/simulationStore';

/** 丢失后等待浏览器自动恢复的宽限时间；超时即认为不可救，回退 2D */
const CONTEXT_RESTORE_TIMEOUT_MS = 6000;

type StageStatus = 'pending' | 'ready' | 'lost' | 'failed';

export interface StageRendererProps {
    children: (renderer: THREE.WebGLRenderer) => ReactNode;
    /** WebGL 不可用 / 上下文无法恢复 → 上层回退 2D */
    onUnavailable?: (reason: string) => void;
    /** 上下文恢复代数：每次恢复 +1，上层据此重建场景（旧 GPU 资源已失效） */
    onGeneration?: (generation: number) => void;
}

export function StageRenderer({ children, onUnavailable, onGeneration }: StageRendererProps) {
    const stageRef = useRef<HTMLDivElement | null>(null);
    const hostRef = useRef<HTMLDivElement | null>(null);
    const [renderer, setRenderer] = useState<THREE.WebGLRenderer | null>(null);
    const [status, setStatus] = useState<StageStatus>('pending');
    const [generation, setGeneration] = useState(0);
    const [failureReason, setFailureReason] = useState<string | null>(null);
    const playing = useSimulationStore(state => state.isPlaying);
    const restoreTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const unavailableRef = useRef(onUnavailable);
    const generationRef = useRef(onGeneration);
    unavailableRef.current = onUnavailable;
    generationRef.current = onGeneration;

    const reportUnavailable = useCallback((reason: string) => {
        setFailureReason(reason);
        setStatus('failed');
        unavailableRef.current?.(reason);
    }, []);

    useEffect(() => {
        const stage = stageRef.current;
        const host = hostRef.current;
        if (!stage || !host) return;

        const perfTier = currentRenderPerfTier();
        let instance: THREE.WebGLRenderer;
        try {
            instance = new THREE.WebGLRenderer({ antialias: true, alpha: false });
        } catch (error) {
            // 构造失败的根因只在探测里能拿到人话（浏览器把细节塞在 getContext 的返回里）
            const support = probeWebGLSupport({ useCache: false });
            const reason =
                support.reason ?? (error instanceof Error ? `WebGL 初始化失败：${error.message}` : 'WebGL 初始化失败');
            console.error('[StageRenderer] WebGL 初始化失败:', error);
            reportUnavailable(reason);
            return;
        }

        instance.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatioCap(perfTier)));
        instance.shadowMap.enabled = true;
        // 软阴影：PCFSoft 在小半径下不会有硬锯齿，且比 VSM 廉价稳定
        instance.shadowMap.type = THREE.PCFSoftShadowMap;
        host.appendChild(instance.domElement);

        const resize = () => {
            const rect = stage.getBoundingClientRect();
            const w = Math.max(1, Math.floor(rect.width));
            const h = Math.max(1, Math.floor(rect.height));
            instance.setSize(w, h, false);
        };
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(stage);

        // —— 上下文丢失 / 恢复 ——
        const canvas = instance.domElement;
        const onLost = () => {
            setStatus('lost');
            if (restoreTimer.current) clearTimeout(restoreTimer.current);
            restoreTimer.current = setTimeout(() => {
                reportUnavailable('3D 渲染上下文丢失且未能在预期时间内恢复，已回退 2D 板书');
            }, CONTEXT_RESTORE_TIMEOUT_MS);
        };
        const onRestored = () => {
            if (restoreTimer.current) {
                clearTimeout(restoreTimer.current);
                restoreTimer.current = null;
            }
            // 环境贴图是丢上下文前的 GPU 资源，已作废，必须重建
            setStatus('ready');
            setGeneration(prev => {
                const next = prev + 1;
                generationRef.current?.(next);
                return next;
            });
        };
        canvas.addEventListener('webglcontextlost', onLost);
        canvas.addEventListener('webglcontextrestored', onRestored);

        // dev-only 验收探针 (#81 / WP05)：巡检/子代理可读 renderer.info.programs / memory
        if (import.meta.env.DEV) {
            const probe = window as unknown as Record<string, unknown>;
            probe['__physvisRenderer'] = instance;
            probe['__physvisWebGL'] = {
                tier: perfTier,
                support: describeWebGLSupport(probeWebGLSupport())
            };
        }

        setRenderer(instance);
        setStatus('ready');

        return () => {
            ro.disconnect();
            if (restoreTimer.current) {
                clearTimeout(restoreTimer.current);
                restoreTimer.current = null;
            }
            canvas.removeEventListener('webglcontextlost', onLost);
            canvas.removeEventListener('webglcontextrestored', onRestored);
            if (import.meta.env.DEV) {
                delete (window as unknown as Record<string, unknown>)['__physvisRenderer'];
                delete (window as unknown as Record<string, unknown>)['__physvisWebGL'];
            }
            // 摄影棚环境贴图（PMREM 生成，按 renderer 缓存在 WeakMap 里）随 renderer 一起作废：
            // 不显式释放的话，每次「卸载 3D 舞台 → 再进入」都会留下一份 cubeUV 渲染目标。
            invalidateStudioEnvironment(instance);
            instance.dispose();
            try {
                instance.forceContextLoss();
            } catch {
                // 防御异常
            }
            instance.domElement.remove();
        };
    }, [reportUnavailable]);

    /**
     * 播放期把像素比压到 1（WP08 R2）。
     *
     * 高 DPI 屏上 2x 像素比意味着 4 倍片元工作量；运动画面优先保帧率，暂停立刻恢复到
     * 设备像素比（上限仍受 perfTier 约束），静态画质与截图口径完全不变。
     * DPR=1 的桌面上这是零变化 —— 该项只对高分屏/弱 GPU 组合有效。
     */
    useEffect(() => {
        const stage = stageRef.current;
        if (!renderer || !stage) return;
        const cap = pixelRatioCap(currentRenderPerfTier());
        const ratio = Math.min(window.devicePixelRatio, playing ? Math.min(1, cap) : cap);
        if (renderer.getPixelRatio() === ratio) return;
        renderer.setPixelRatio(ratio);
        const rect = stage.getBoundingClientRect();
        renderer.setSize(Math.max(1, Math.floor(rect.width)), Math.max(1, Math.floor(rect.height)), false);
    }, [playing, renderer]);

    const overlay =
        status === 'lost' ? (
            <div className="stage-context-lost" role="status">
                <div className="loading-spinner" />
                <span>3D 渲染上下文丢失，正在恢复…</span>
            </div>
        ) : status === 'failed' ? (
            <div className="stage-context-lost" role="alert">
                <span>⚠ {failureReason ?? '3D 渲染不可用'}</span>
            </div>
        ) : null;

    // children 等 renderer 就绪后再渲染并显式注入实例, 保证 EquipmentStage 挂载时 renderer 已存在
    return (
        <div className="projectile-3d-stage" ref={stageRef} data-stage-status={status}>
            <div className="stage-canvas-host" ref={hostRef} />
            {/* 恢复代数变更时强制重建子树：旧 Scene 的 GPU 资源已随上下文丢失作废。
                Fragment 只换 key 不引入 DOM 包裹层，overlay 的绝对定位基准保持不变。 */}
            {renderer ? createElement(Fragment, { key: generation }, children(renderer)) : null}
            {overlay}
        </div>
    );
}

export default StageRenderer;
