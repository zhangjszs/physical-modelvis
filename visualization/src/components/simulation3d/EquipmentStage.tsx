import { rigReadoutKeys } from '../../utils/rigReadoutDock';
import { usesSpatialTrajectory } from '../../utils/trajectoryPresentation';
import { createAnimationClock } from '../../scientific/animationClock';
import { TRACE_LEGEND, traceSegments } from '../../scientific/traceEvidence';
import { createStageTraceEvidence } from './stageTraceEvidence';
import { type OverlayPlacement } from '../../scientific/overlayLayout';
import { WorldAnchorOverlay, updateWorldAnchorOverlay, type WorldAnchor } from './worldAnchorOverlay';
import { QUANTITY_SEMANTICS, quantityCssColor, quantityLegend } from '../../scientific/quantitySemantics';
/**
 * EquipmentStage — 通用 3D 实验舞台
 *
 * 复用抛体模板的 build-once / mutate-via-refs / render-in-rAF 模式，
 * 把"环境 + 运动证据 + 动画循环"抽象成通用层，
 * 把"器材 + 坐标映射"下放给各场景的 rig 配置。
 *
 * 每个实验只需定义一个 rig：
 *   - buildEquipment(scene, params)  → 返回 { group, handles }
 *   - updateEquipment(handles, params) → 参数变化时更新器材
 *   - getVisualPosition(pos, params) → 物理坐标 → 3D 坐标
 *   - getOrigin(params)             → 轨迹起点（发射口 / 释放点）
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    PENDULUM_VELOCITY_MAX_PX,
    PENDULUM_VELOCITY_PX_PER_MPS,
    pendulumStagePoint,
    pendulumVelocityArrow
} from './pendulumStageProjection';
import { measurePendulumPeriod } from '../../rendering/pendulumMetrics';
import { PhotoelectricDiscover, type PhotoelectricPart } from './PhotoelectricDiscover';
import {
    AUTO_FRAMING_MAX_POLAR_ANGLE,
    collectFramingBounds,
    computeAutoFraming,
    type AutoFraming,
    type ViewPreset
} from './autoFraming';
import * as THREE from 'three';
import type { SimulationResult } from 'physics-core';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
    ownsManagedPlayback,
    ownsPendulumPlayback,
    readPendulumFrame,
    readCollisionFrame,
    readProjectileFrame,
    useSimulationStore
} from '../../store/simulationStore';
import { getFrame, getPlaybackDuration } from '../../utils/frameUtils';
import { MAX_PLAYBACK_FRAME_STEP_MS } from '../../scientific/playbackTimeline';
import { getPlaybackPlan } from '../../scientific/playbackPlan';
import { resolveStage3DBackground } from '../../utils/themeTokens';
import {
    acquireStage,
    createEnvironment,
    createStudioEnvironment,
    makeTrajectoryLine,
    makeGhostBalls,
    makeShadowPlate,
    makeProjectionLine,
    disposeObject,
    releaseStage,
    makeSphere
} from './primitives';
import { currentRenderPerfTier, type RenderPerfTier } from './webglCapability';
import {
    StageInteractionController,
    quantizeParamValue,
    worldToScreen,
    type StageDragHandle,
    type StagePickHandle
} from './stageInteraction';
import type { ApparatusPlane, MeasureSample, StageMeasureApi, StageMeasureSink } from './stageMeasure';

// ---------------------------------------------------------------------------
// rig 接口 — 每个实验场景实现此接口即可接入 3D 舞台
// ---------------------------------------------------------------------------

export interface SceneRig {
    /** 世界尺度（米 → Three.js 单位），默认 0.16 */
    worldScale?: number;
    /** 球的半径，默认 0.22 */
    ballRadius?: number;
    /** W14 可选：此 Rig 的轨迹坐标可用于 Trail、Path、Strobe。 */
    scientificTrace?: boolean;
    /** 是否把球体夹高到地面以上（仅抛体/落体/斜面等有地面实验开启，默认 false） */
    clampToGround?: boolean;
    /**
     * 自定义初始取景（可选）。
     * 返回后舞台不再用轨迹包围盒自动居中 —— 左右对称 / 自带固定展台的场景
     * （卫星轨道、圆周运动、光电效应）必须显式给出，否则默认相机注视的是
     * 舞台中心 x≈3.2，而器材在 x=0，画面整体偏左且轨道会落到地面以下。
     */
    framing?(params: Record<string, number>, result?: SimulationResult | null): SceneFraming | undefined;
    /**
     * 持续自主动画（可选）：讲解型装置（如光电效应）不依赖仿真时间轴，
     * 每帧推进 rig 自己的演示时钟并渲染。普通运动场景不要开启。
     */
    autoAnimate?: boolean;
    /** 展示动画有独立时钟；Rig 的 time 仍是物理游标。 */
    separateAnimationClock?: boolean;
    /**
     * rig 自己绘制运动质点（可选）。
     *
     * 舞台默认行为是「每条引擎轨迹一个球 + 一条轨迹线」，这隐含了
     * 「一条轨迹 = 一个物理物体」的假设。机械波场景不满足该假设:
     * 引擎输出的是**介质质点群**（一条轨迹 = 介质上的一个质点），
     * 按轨迹生成球会得到一堆积在极小空间里的彩色球 (彩虹柱),
     * 且介质质点与波形线必须同尺度才能读出传播过程。
     *
     * 开启后：舞台不再生成默认球/轨迹线/残影/投影线/阴影板，
     * rig 在 onAnimate 里用自己的几何消费引擎结果 (含 rig.framing 自定义取景)。
     */
    ownParticles?: boolean;
    /** 宽器材自定义镜头的最小设计宽高比；窄屏保持视角方向并拉远。 */
    minFramingAspect?: number;
    /**
     * 构建器材，返回挂载到场景的 group 和内部句柄。
     *
     * 约定（推荐）：器材全部 add 到 group 内部，Stage 负责 scene.add(group) 和统一 dispose。
     * 兼容（现状）：也可直接 scene.add(...)，返回空 group — 场景切换时靠 key 整组件 remount +
     * disposeObject(scene) 清理。新 rig 请遵循推荐写法，避免未来"同 Stage 内重建 rig"时泄漏。
     */
    buildEquipment(
        scene: THREE.Scene,
        params: Record<string, number>,
        result?: SimulationResult | null
    ): {
        group: THREE.Group;
        handles: unknown;
    };
    /** 参数或结果变化时更新器材；结果只用于展示几何，不重算物理。 */
    updateEquipment(handles: unknown, params: Record<string, number>, result?: SimulationResult | null): void;
    /** 物理坐标 (米) → 3D 世界坐标，与器材共用本次结果上下文。 */
    getVisualPosition(
        pos: { x: number; y: number },
        params: Record<string, number>,
        result?: SimulationResult | null
    ): THREE.Vector3;
    /** 轨迹起点在 3D 空间的位置（发射口 / 释放点） */
    getOrigin(params: Record<string, number>, result?: SimulationResult | null): THREE.Vector3;
    /** 可选教学锚点；实物位置由器材 Rig 提供，屏幕标签由舞台布局。 */
    getOverlayAnchors?(handles: unknown, params: Record<string, number>): readonly WorldAnchor[];
    /**
     * 可直接拖拽的器材手柄（WP05）。
     *
     * 舞台用射线拾取 `object`（含子节点），拖拽时把指针投到 `plane` 上，
     * 交给 `toValue` 换算成**参数值**，再由 store 写参数 → 引擎重解 →
     * `updateEquipment` 把器材摆到新位置。**不允许**在这里直接改 mesh 位置：
     * 那样读数/轨迹/2D 板书会与器材脱节。
     *
     * 每次参数或结果变化都会重新调用本函数，因此闭包可以放心读最新 params。
     */
    dragHandles?(
        handles: unknown,
        params: Record<string, number>,
        result?: SimulationResult | null
    ): readonly StageDragHandle[];
    /** 可点选的离散操作（如翻转磁场方向）；返回值是参数补丁，同样走真实重解。 */
    pickHandles?(
        handles: unknown,
        params: Record<string, number>,
        result?: SimulationResult | null
    ): readonly StagePickHandle[];
    /** 测量器材平面（缺省 xy = 竖直板书平面；地面上的实验用 xz） */
    measurementPlane?: ApparatusPlane;
    /** 世界单位 → 米；缺省按 worldScale 推导，特殊缩放的 rig 可覆盖 */
    metersPerWorldUnit?(params: Record<string, number>, result?: SimulationResult | null): number;
    /** 动画每帧回调 (用于悬绳、弹簧等器材部件实时连接到小球当前位置) */
    onAnimate?(
        handles: unknown,
        ctx: {
            time: number;
            displayAnimation?: ReturnType<ReturnType<typeof createAnimationClock>['tick']>;
            physicsPlaying?: boolean;
            ballPos: THREE.Vector3;
            params: Record<string, number>;
            result?: SimulationResult | null;
            /** 引擎当前帧速度 (物理 m/s) —— 速度矢量方向走单一真源 */
            velocity?: { x: number; y: number };
            recordedSource?: boolean;
            screenReadout?: boolean;
            photoelectricPart?: PhotoelectricPart | null;
            observationMissing?: boolean;
        }
    ): void;
    /**
     * rig 缓存淘汰清理钩子 (useSceneRig LRU 上限, #79)。
     * 现有 rig 均为无状态单例, 不实现即 no-op；根治单 (#81) 引入在单例上捕获
     * handles/纹理的有状态 rig 后, 必须实现本钩子否则淘汰后仍持资源。
     */
    dispose?(): void;
}

export interface SceneFraming {
    /** 相机位置 */
    position: [number, number, number];
    /** 相机注视目标（画面中心） */
    target: [number, number, number];
    /** 相机到目标的期望距离（用于视角预设「全景居中」） */
    distance?: number;
}

interface EquipmentStageProps {
    rig: SceneRig;
    /** 由 StageRenderer 注入的共享 WebGL 上下文 (#81) —— 跨场景复用, 本组件绝不 dispose */
    renderer: THREE.WebGLRenderer;
    /** 相机初始位置 */
    cameraPosition?: [number, number, number];
    /** 相机注视目标 */
    cameraTarget?: [number, number, number];
    /** 舞台说明文字 */
    caption?: (params: Record<string, number>) => string;
    readoutDock?: HTMLElement | null;
    /** 测量工具箱读取的投影/轨迹数据源（由 SceneStage 持有） */
    measureSink?: StageMeasureSink;
}

// ---------------------------------------------------------------------------
// 内部句柄
// ---------------------------------------------------------------------------

/** 视角预设: 3D透视 / 立面正视(X-Y) / 垂直俯视 / 纵深视角 */
export type { ViewPreset } from './autoFraming';

const VIEW_PRESET_LABEL: Record<ViewPreset, string> = {
    default: '3D透视',
    side: '立面(X-Y)',
    top: '俯视',
    front: '纵深'
};

interface StageHandles {
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    ball: THREE.Mesh;
    /** 多体运动球 (balls[0] === ball), 数量随引擎轨迹数同步 */
    balls: THREE.Mesh[];
    trajectory: THREE.Line;
    /** 多体轨迹线 (trajectories[0] === trajectory), 数量随引擎轨迹数同步 */
    trajectories: THREE.Line[];
    ghostBalls: THREE.Mesh[];
    shadowPlate: THREE.Mesh;
    projectionLine: THREE.Line;
    equipmentGroup: THREE.Group;
    equipmentHandles: unknown;
}

/** 多体球/轨迹线配色 (引擎 trajectories[0] 主球保持原蓝色) */
const BALL_COLORS = [0x2563eb, 0xdc2626, 0x16a34a] as const;

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

export function EquipmentStage({
    rig,
    renderer,
    cameraPosition,
    cameraTarget,
    caption,
    readoutDock,
    measureSink
}: EquipmentStageProps) {
    const worldAnchorRef = useRef<HTMLDivElement>(null);
    const traceRef = useRef<ReturnType<typeof createStageTraceEvidence> | null>(null);
    const previousAnchors = useRef<OverlayPlacement[]>([]);
    const overlayRef = useRef<HTMLDivElement>(null);
    const readoutRef = useRef<HTMLDivElement>(null);
    const rigReadoutRef = useRef<HTMLDivElement>(null);
    const anchorRef = useRef<SVGCircleElement>(null);
    const velocityArrowRef = useRef<SVGPathElement>(null);
    const angleReadoutRef = useRef<HTMLSpanElement>(null);
    const speedReadoutRef = useRef<HTMLSpanElement>(null);
    const overlaySize = useRef({ width: 0, height: 0 });
    const handlesRef = useRef<StageHandles | null>(null);
    const lastTimeRef = useRef(0);
    /** autoAnimate rig 的演示时钟（与仿真时间轴解耦） */
    const demoTimeRef = useRef(0);
    const displayClock = useMemo(createAnimationClock, []);

    // 用 ref 保存 rAF 循环需要读取的最新值，避免 effect 依赖 currentTime 导致每帧重建循环
    const currentTimeRef = useRef(0);
    const parametersRef = useRef<Record<string, number>>({});
    const visibleLayersRef = useRef({ trajectory: true, axes: true, velocityVector: true });
    const initialViewRef = useRef<{
        pos: [number, number, number];
        target: [number, number, number];
        dist: number;
    } | null>(null);

    const [viewPreset, setViewPreset] = useState<ViewPreset>('default');
    const presetRef = useRef<ViewPreset>('default');
    const manualCameraRef = useRef(false);
    const autoBoundsRef = useRef<THREE.Box3 | null>(null);
    const [photoelectricPart, setPhotoelectricPart] = useState<PhotoelectricPart | null>(null);
    const photoelectricPartRef = useRef<PhotoelectricPart | null>(null);

    // —— WP05 直接操作 / 测量数据源 ——
    /** 性能档：决定透射玻璃与环境反射是否启用（低端设备降级） */
    const perfTier = useMemo<RenderPerfTier>(() => currentRenderPerfTier(), []);
    const scenes = useSimulationStore(s => s.scenes);
    const applyStageEdit = useSimulationStore(s => s.applyStageEdit);
    const interactionRef = useRef<StageInteractionController | null>(null);
    /** 引擎轨迹的世界采样（供测量工具箱做光电门穿越分析） */
    const samplesRef = useRef<readonly MeasureSample[]>([]);
    const dragHudRef = useRef<HTMLDivElement>(null);

    // 按需渲染脏标记 (#79)：暂停期间只有交互(controls change)或 store 状态变化才补一帧,
    // 初始为 true 保证挂载后首帧一定渲染
    const dirtyRef = useRef(true);
    // A responsive move remounts the same panel; refresh its text even if paused.
    useEffect(() => {
        dirtyRef.current = true;
    }, [readoutDock]);
    const selectPhotoelectricPart = (part: PhotoelectricPart | null) => {
        photoelectricPartRef.current = part;
        setPhotoelectricPart(part);
        dirtyRef.current = true;
    };

    const playbackSpeed = useSimulationStore(s => s.playbackSpeed);
    const requestedParameters = useSimulationStore(s => s.parameters);
    const visibleLayers = useSimulationStore(s => s.visibleLayers);
    const simulationResult = useSimulationStore(s => s.simulationResult);
    const recording = useSimulationStore(s => s.recordedPendulum);
    const sceneId = useSimulationStore(s => s.currentScene);
    const showProjectileVelocity = sceneId === 'projectile';
    const useScientificTrace = rig.scientificTrace === true;
    const showPendulumReadout = ownsPendulumPlayback(simulationResult);
    // 只读 UI 和器材用已经发布的摆长；参数滑块防抖期间不能混用新摆长与旧摆球。
    const pendulumLength = useMemo(() => {
        const start = showPendulumReadout ? simulationResult?.trajectories[0]?.[0]?.position : null;
        const length = start ? Math.hypot(start.x, start.y) : NaN;
        return Number.isFinite(length) && length > 0 ? length : null;
    }, [showPendulumReadout, simulationResult]);
    const parameters = useMemo(
        () => (pendulumLength === null ? requestedParameters : { ...requestedParameters, length: pendulumLength }),
        [pendulumLength, requestedParameters]
    );
    const pendulumPeriod = useMemo(
        () => (showPendulumReadout && !recording ? measurePendulumPeriod(simulationResult?.trajectories[0]) : null),
        [showPendulumReadout, recording, simulationResult]
    );

    /** 场景声明的参数范围（拖拽 clamp 的依据；不允许拖出非法物理量） */
    const paramBounds = useMemo(() => {
        const scene = scenes.find(s => s.id === sceneId);
        const bounds = new Map<string, { min: number; max: number; step?: number }>();
        for (const param of scene?.parameters ?? []) {
            bounds.set(param.name, { min: param.min, max: param.max, step: param.step });
        }
        return bounds;
    }, [scenes, sceneId]);
    const paramBoundsRef = useRef(paramBounds);
    paramBoundsRef.current = paramBounds;

    /** 直接操作期间的值提示（不走 React state，避免拖拽每帧重渲染整棵子树） */
    const showDragHud = (text: string | null) => {
        const node = dragHudRef.current;
        if (!node) return;
        if (text === null) {
            if (!node.hidden) node.hidden = true;
            return;
        }
        if (node.textContent !== text) node.textContent = text;
        if (node.hidden) node.hidden = false;
    };
    // 挂载期 effect 只跑一次：用 ref 取最新的 action / 提示函数 / 结果，避免闭包过期
    const applyStageEditRef = useRef(applyStageEdit);
    applyStageEditRef.current = applyStageEdit;
    const showDragHudRef = useRef(showDragHud);
    showDragHudRef.current = showDragHud;
    const simulationResultRef = useRef(simulationResult);
    simulationResultRef.current = simulationResult;

    const isPlaying = useSimulationStore(s => s.isPlaying);
    const theme = useSimulationStore(s => s.theme);
    // action / stable selectors 返回稳定引用, 不会触发重渲染
    const setCurrentTime = useSimulationStore(s => s.setCurrentTime);
    const pause = useSimulationStore(s => s.pause);

    // 监听 currentTime 变动，仅写入 ref，不触发 React 重渲染，彻底解耦 60fps 动画与 React 调度
    useEffect(() => {
        currentTimeRef.current = useSimulationStore.getState().currentTime;
        return useSimulationStore.subscribe(state => {
            currentTimeRef.current = state.currentTime;
            // 暂停期间的任何 store 写入 (拖进度条 / 改参数 / 换结果 / 换主题) 都标记需要补一帧；
            // 播放中本就每帧渲染，多置一次脏标记无副作用
            dirtyRef.current = true;
        });
    }, []);

    // 动态主题联动：背景色与雾效跟随深/浅色切换（色值单一真源 = styles.css 令牌）
    useEffect(() => {
        const handles = handlesRef.current;
        if (!handles) return;
        const bgColor = resolveStage3DBackground(theme);
        handles.scene.background = new THREE.Color(bgColor);
        if (handles.scene.fog instanceof THREE.Fog) handles.scene.fog.color.setHex(bgColor);
    }, [theme]);

    // 每次 render 把最新值写进 ref，rAF 循环只读 ref
    parametersRef.current = parameters;
    visibleLayersRef.current = visibleLayers;

    const ballRadius = rig.ballRadius ?? 0.22;
    /** rig 自绘质点 → 舞台不生成默认球/轨迹线/残影/投影 */
    const nonSpatial = !usesSpatialTrajectory(sceneId);
    const ownsParticles = Boolean(rig.ownParticles) || nonSpatial;

    function applyView(preset: ViewPreset, fitted?: AutoFraming) {
        const handles = handlesRef.current;
        const init = initialViewRef.current;
        if (!handles || !init) return;
        const { camera, controls } = handles;
        const [x, y, z] = fitted?.target ?? init.target;
        const dist = init.dist;
        // 先消耗尚未结束的惯性，不能把旧拖动增量带进新预设。
        const damping = controls.enableDamping;
        controls.enableDamping = false;
        controls.update();
        controls.target.set(x, y, z);
        if (fitted) camera.position.set(...fitted.position);
        else if (preset === 'default') camera.position.set(...init.pos);
        else if (preset === 'side') camera.position.set(x, y, z + dist * 1.15);
        else if (preset === 'top') camera.position.set(x, y + dist * 1.25, z + 0.001);
        else camera.position.set(x + dist * 1.1, y + 0.4, z);
        if (!fitted && rig.minFramingAspect && camera.aspect < rig.minFramingAspect) {
            const scale = rig.minFramingAspect / Math.max(0.25, camera.aspect);
            camera.position.sub(controls.target).multiplyScalar(scale).add(controls.target);
            controls.maxDistance = Math.max(controls.maxDistance, camera.position.distanceTo(controls.target) * 1.25);
        }
        controls.update();
        controls.enableDamping = damping;
        manualCameraRef.current = false;
        dirtyRef.current = true;
    }

    function refitCamera() {
        const handles = handlesRef.current;
        const bounds = autoBoundsRef.current;
        if (!handles || !bounds) return;
        const { camera, controls, scene } = handles;
        const options = { bounds, aspect: camera.aspect, fovDeg: camera.fov, near: camera.near };
        const defaultFit = computeAutoFraming([], options);
        if (!defaultFit) return;
        // 不把当前教学预设当成无有效包围盒时的默认回退视角。
        initialViewRef.current = { pos: defaultFit.position, target: defaultFit.target, dist: defaultFit.distance };
        if (manualCameraRef.current) return;

        const preset = presetRef.current;
        const auto = preset === 'default' ? defaultFit : computeAutoFraming([], { ...options, preset });
        if (!auto) return;
        // OrbitControls 原上限 80 会把窄屏/大纵深下求出的适配距离夹回视锥内。
        controls.maxDistance = Math.max(80, auto.distance * 1.25);
        const radius = bounds.getSize(new THREE.Vector3()).length() / 2;
        camera.far = Math.max(auto.far, controls.maxDistance + radius + 1);
        camera.updateProjectionMatrix();
        if (scene.fog instanceof THREE.Fog) {
            // 远景剪裁修正后，避免超过旧雾墙的主体仍然不可见。
            scene.fog.near = Math.max(24, auto.distance + radius);
            scene.fog.far = Math.max(72, scene.fog.near + 48);
        }
        applyView(preset, auto);
    }

    // —— 1. 初始化：构建环境 + 器材 + 运动证据 ——
    // renderer 由 StageRenderer 注入 (#81)：跨场景复用, 本组件只重建 Scene/Camera/Controls,
    // 卸载时绝不 dispose renderer / forceContextLoss —— 那是每切场景重建上下文的旧病根
    useEffect(() => {
        const canvas = renderer.domElement;
        if (!canvas) return;
        manualCameraRef.current = false;
        autoBoundsRef.current = null;

        const bgColor = resolveStage3DBackground(theme);
        // Scene/Camera 按 renderer 复用（见 primitives.acquireStage）：three 的透射渲染目标
        // 是按「场景 × 相机」缓存的，每挂载一次新建一对就会漏一张视口大小的 RGBA8 RT。
        const { scene, camera } = acquireStage(renderer);
        scene.background = new THREE.Color(bgColor);
        scene.fog = new THREE.Fog(bgColor, 24, 72);

        const initialFraming = rig.framing?.(parameters, simulationResult);
        const defaultCamPos = cameraPosition ?? initialFraming?.position ?? [6.5, 4.5, 8.0];
        camera.position.set(...defaultCamPos);

        const controls = new OrbitControls(camera, canvas);
        const defaultTarget = cameraTarget ?? initialFraming?.target ?? [3.2, 0.8, 0];
        controls.target.set(...defaultTarget);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.minDistance = 0.5;
        controls.maxDistance = 80;
        controls.zoomSpeed = 1.2;
        controls.panSpeed = 1.0;
        controls.maxPolarAngle = AUTO_FRAMING_MAX_POLAR_ANGLE;
        controls.update();
        // 相机一动 (拖拽/滚轮/阻尼滑行/视角预设/缩放按钮) 就标记需要补帧 —— 暂停时的按需渲染依据
        let interacting = false;
        const beginInteraction = () => {
            interacting = true;
        };
        const endInteraction = () => {
            interacting = false;
        };
        const markDirty = () => {
            if (interacting) manualCameraRef.current = true;
            dirtyRef.current = true;
        };
        controls.addEventListener('start', beginInteraction);
        controls.addEventListener('end', endInteraction);
        controls.addEventListener('change', markDirty);
        if (rig.getOverlayAnchors) window.addEventListener('scroll', markDirty, true);
        initialViewRef.current = { pos: defaultCamPos, target: defaultTarget, dist: initialFraming?.distance ?? 9.0 };

        // 摄影棚环境贴图：金属反射与玻璃层次的真源（每 renderer 只生成一次，低端档返回 null）
        const environment = createStudioEnvironment(renderer, perfTier);
        createEnvironment(scene, undefined, undefined, { environment, perfTier });

        // 器材 — try-catch 防御：rig.buildEquipment 抛错时用空 group 兜底，避免白屏
        let equipmentGroup: THREE.Group;
        let equipmentHandles: unknown;
        try {
            const built = rig.buildEquipment(scene, parameters, simulationResult);
            equipmentGroup = built.group;
            equipmentHandles = built.handles;
        } catch (err) {
            console.error('[EquipmentStage] buildEquipment failed:', err);
            equipmentGroup = new THREE.Group();
            equipmentHandles = {};
        }
        scene.add(equipmentGroup);

        // 运动证据
        const ball = makeSphere(ballRadius, 0x2563eb, {
            emissive: 0x1d4ed8,
            emissiveIntensity: 0.1
        });
        ball.castShadow = true;
        scene.add(ball);

        const ghostBalls = makeGhostBalls(9, ballRadius);
        ghostBalls.forEach(g => scene.add(g));

        const trajectory = makeTrajectoryLine();
        scene.add(trajectory);

        const projectionLine = makeProjectionLine();
        scene.add(projectionLine);

        const shadowPlate = makeShadowPlate(ballRadius);
        scene.add(shadowPlate);

        // rig 自绘质点的场景: 舞台默认运动证据全部隐藏 (由 rig 自己画)
        if (ownsParticles) {
            ball.visible = false;
            trajectory.visible = false;
            ghostBalls.forEach(g => {
                g.visible = false;
            });
            projectionLine.visible = false;
            shadowPlate.visible = false;
        }

        handlesRef.current = {
            scene,
            camera,
            renderer,
            controls,
            ball,
            balls: [ball],
            trajectory,
            trajectories: [trajectory],
            ghostBalls,
            shadowPlate,
            projectionLine,
            equipmentGroup,
            equipmentHandles
        };

        const resize = () => {
            // 尺寸调整由 StageRenderer 负责 (renderer.setSize)；这里只同步相机纵横比
            const w = Math.max(1, Math.floor(canvas.clientWidth));
            const h = Math.max(1, Math.floor(canvas.clientHeight));
            overlaySize.current = { width: w, height: h };
            const aspect = w / h;
            if (camera.aspect !== aspect) {
                camera.aspect = aspect;
                camera.updateProjectionMatrix();
                if (autoBoundsRef.current) refitCamera();
                else if (rig.minFramingAspect && !manualCameraRef.current) applyView(presetRef.current);
            }
            // #111 症状 B：setSize 无条件重置 canvas bitmap（清 buffer），暂停态 dirty
            // 已消耗时画面空白且永不补帧。canvas 样式 100% 跟随舞台，任何触发布局变化
            // 的 setSize 都会同时触发本回调 → 置脏，下一 tick 补一帧（仍保持 #79 按需语义，
            // 无尺寸变化时 RO 不触发，不增加渲染）。
            dirtyRef.current = true;
        };
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(canvas);

        // —— WP05 直接操作：射线拾取器材 → 写参数（拖拽全程不改 mesh） ——
        const interaction = new StageInteractionController(
            { canvas, camera, controls, params: () => parametersRef.current },
            {
                onEdit(handle, value, phase) {
                    const bounds = handle.bounds ?? paramBoundsRef.current.get(handle.param);
                    const next = quantizeParamValue(value, bounds);
                    applyStageEditRef.current({ [handle.param]: next });
                    if (import.meta.env.DEV) {
                        const log = ((window as unknown as Record<string, unknown>)['__physvisDragLog'] ??=
                            [] as unknown[]);
                        if (Array.isArray(log)) {
                            log.push({ id: handle.id, param: handle.param, value: next, phase });
                            if (log.length > 200) log.shift();
                        }
                    }
                    if (phase === 'end') showDragHudRef.current(null);
                    else showDragHudRef.current(describeDrag(handle, next));
                },
                onPick(handle, patch) {
                    applyStageEditRef.current(patch);
                    dirtyRef.current = true;
                    void handle;
                },
                onHover(hint) {
                    showDragHudRef.current(hint ? hint.label : null);
                }
            }
        );
        interactionRef.current = interaction;

        // —— 测量工具箱数据源（屏幕 ↔ 世界 ↔ 米） ——
        const measureApi: StageMeasureApi = {
            screenToPlane(clientX, clientY) {
                const plane = rig.measurementPlane ?? 'xy';
                const normal = plane === 'xy' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
                const point = screenRayPoint(canvas, camera, clientX, clientY, normal);
                return point ? { x: point.x, y: point.y, z: point.z } : null;
            },
            worldToScreen(point) {
                const rect = canvas.getBoundingClientRect();
                const projected = worldToScreen(new THREE.Vector3(point.x, point.y, point.z), camera, {
                    width: rect.width,
                    height: rect.height
                });
                return projected;
            },
            canvasRect() {
                const rect = canvas.getBoundingClientRect();
                return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
            },
            metersPerUnit() {
                const custom = rig.metersPerWorldUnit?.(parametersRef.current, simulationResultRef.current);
                return typeof custom === 'number' && custom > 0 ? custom : 1 / (rig.worldScale ?? 0.16);
            },
            samples() {
                return samplesRef.current;
            },
            plane() {
                return rig.measurementPlane ?? 'xy';
            },
            time() {
                return currentTimeRef.current;
            },
            ready() {
                return samplesRef.current.length > 1;
            }
        };
        if (measureSink) measureSink.current = measureApi;

        // dev-only 验收探针：给出当前可拖拽手柄的**屏幕坐标**（用真实几何投影算出），
        // 供 QA/巡检脚本在真实浏览器里点击器材 —— 不需要在脚本里硬编码像素位置。
        if (import.meta.env.DEV) {
            const probe = window as unknown as Record<string, unknown>;
            const mountId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
            probe['__physvisStageMount'] = mountId;
            probe['__physvisDragTargets'] = () => {
                const current = handlesRef.current;
                if (!current) return [];
                const drags =
                    rig.dragHandles?.(current.equipmentHandles, parametersRef.current, simulationResultRef.current) ??
                    [];
                const rect = canvas.getBoundingClientRect();
                return drags.map(drag => {
                    const world = drag.object.getWorldPosition(new THREE.Vector3());
                    const screen = worldToScreen(world, camera, { width: rect.width, height: rect.height });
                    return {
                        id: drag.id,
                        param: drag.param,
                        x: rect.left + screen.x,
                        y: rect.top + screen.y,
                        visible: screen.visible
                    };
                });
            };
        }

        return () => {
            ro.disconnect();
            if (measureSink && measureSink.current === measureApi) measureSink.current = null;
            if (import.meta.env.DEV) delete (window as unknown as Record<string, unknown>)['__physvisDragTargets'];
            interaction.dispose();
            interactionRef.current = null;
            controls.removeEventListener('start', beginInteraction);
            controls.removeEventListener('end', endInteraction);
            controls.removeEventListener('change', markDirty);
            if (rig.getOverlayAnchors) window.removeEventListener('scroll', markDirty, true);
            controls.dispose();
            releaseStage(scene);
            handlesRef.current = null;
        };
    }, []);

    // —— 2. 参数变化：更新器材 ——
    useEffect(() => {
        const handles = handlesRef.current;
        if (!handles) return;
        try {
            rig.updateEquipment(handles.equipmentHandles, parameters, simulationResult);
        } catch (err) {
            console.error('[EquipmentStage] updateEquipment failed:', err);
        }
        refreshInteractionHandles(handles, parameters, simulationResult);
        // 自定义 Rig 始终提供默认视角；改参不会夺回用户已调整的镜头。
        const framing = rig.framing?.(parameters, simulationResult);
        if (framing) {
            initialViewRef.current = {
                pos: framing.position,
                target: framing.target,
                dist: framing.distance ?? 9.0
            };
            if (!manualCameraRef.current) applyView(presetRef.current);
        }
    }, [parameters, simulationResult, rig]);

    function selectViewPreset(preset: ViewPreset) {
        presetRef.current = preset;
        manualCameraRef.current = false;
        setViewPreset(preset);
        if (autoBoundsRef.current) refitCamera();
        else applyView(preset);
    }

    /**
     * 重建直接操作手柄。参数或结果变化后器材位置会变，手柄的闭包/平面必须同步刷新；
     * rig 抛错时清空手柄（宁可不能拖，也不能拖出错误参数）。
     */
    function refreshInteractionHandles(
        handles: StageHandles,
        params: Record<string, number>,
        result: SimulationResult | null
    ) {
        const interaction = interactionRef.current;
        if (!interaction) return;
        if (!rig.dragHandles && !rig.pickHandles) {
            interaction.setHandles([], []);
            return;
        }
        try {
            const drags = rig.dragHandles?.(handles.equipmentHandles, params, result) ?? [];
            const picks = rig.pickHandles?.(handles.equipmentHandles, params, result) ?? [];
            interaction.setHandles(drags, picks);
        } catch (error) {
            console.error('[EquipmentStage] dragHandles failed:', error);
            interaction.setHandles([], []);
        }
    }

    // —— 3. 仿真结果变化：同步多体球/轨迹线数量 + 重建轨迹线 + 残影 ——
    useEffect(() => {
        const handles = handlesRef.current;
        if (!handles) return;
        autoBoundsRef.current = null;
        if (!simulationResult) {
            samplesRef.current = [];
            if (!rig.framing && (!ownsParticles || nonSpatial)) {
                autoBoundsRef.current = collectFramingBounds([], handles.equipmentGroup, ballRadius);
                refitCamera();
            }
            return;
        }
        // rig 自绘质点 → 舞台不生成默认球/轨迹线 (也不做自动取景, 由 rig.framing 接管)
        if (ownsParticles) {
            samplesRef.current = [];
            if (nonSpatial && !rig.framing) {
                autoBoundsRef.current = collectFramingBounds([], handles.equipmentGroup, ballRadius);
                refitCamera();
            }
            return;
        }
        const trajCount = simulationResult.trajectories.length;

        // 运动球数量与引擎轨迹数同步 (collision/inertia/newton-third-law 等双体场景)
        while (handles.balls.length < trajCount) {
            const i = handles.balls.length;
            const color = BALL_COLORS[i % BALL_COLORS.length]!;
            const ball = makeSphere(ballRadius, color, { emissive: color, emissiveIntensity: 0.1 });
            ball.castShadow = true;
            handles.scene.add(ball);
            handles.balls.push(ball);
        }
        while (handles.balls.length > trajCount) {
            const extra = handles.balls.pop()!;
            handles.scene.remove(extra);
            disposeObject(extra);
        }

        // 轨迹线数量同步
        while (handles.trajectories.length < trajCount) {
            const i = handles.trajectories.length;
            const line = makeTrajectoryLine(BALL_COLORS[i % BALL_COLORS.length]!, 0.82);
            handles.scene.add(line);
            handles.trajectories.push(line);
        }
        while (handles.trajectories.length > trajCount) {
            const extra = handles.trajectories.pop()!;
            handles.scene.remove(extra);
            disposeObject(extra);
        }

        // 逐轨迹重建线段
        const visualPointsList: THREE.Vector3[][] = [];
        for (let i = 0; i < trajCount; i++) {
            const points = simulationResult.trajectories[i] ?? [];
            let visualPoints: THREE.Vector3[];
            try {
                // 部分 Rig 复用一个 scratch Vector3，必须在下一次调用前保存独立坐标。
                visualPoints = points.map(p => rig.getVisualPosition(p.position, parameters, simulationResult).clone());
            } catch (err) {
                console.error('[EquipmentStage] getVisualPosition failed:', err);
                return;
            }
            const line = handles.trajectories[i];
            if (line) {
                line.geometry.dispose();
                line.geometry = new THREE.BufferGeometry().setFromPoints(visualPoints);
                line.visible = visibleLayers.trajectory;
            }
            visualPointsList.push(visualPoints);
        }

        const mainVisual = visualPointsList[0] ?? [];
        // 测量工具箱的轨迹采样：世界坐标 + 引擎速率（同一份 getVisualPosition 映射）
        const mainTrack = simulationResult.trajectories[0] ?? [];
        samplesRef.current = mainVisual.map((world, index) => {
            const sample = mainTrack[index];
            return {
                t: sample?.t ?? index,
                world: { x: world.x, y: world.y, z: world.z },
                speed: sample ? Math.hypot(sample.velocity.x, sample.velocity.y) : 0
            };
        });
        refreshInteractionHandles(handles, parameters, simulationResult);
        if (!rig.framing) {
            autoBoundsRef.current = collectFramingBounds(
                visualPointsList,
                handles.equipmentGroup,
                ballRadius,
                rig.clampToGround
            );
            refitCamera();
        }

        handles.ghostBalls.forEach((ghost, i) => {
            if (mainVisual.length === 0) {
                ghost.visible = false;
                return;
            }
            const idx = Math.min(
                mainVisual.length - 1,
                Math.round((i / Math.max(1, handles.ghostBalls.length - 1)) * (mainVisual.length - 1))
            );
            ghost.position.copy(mainVisual[idx]!);
            ghost.visible = visibleLayers.trajectory;
        });
    }, [simulationResult, parameters, visibleLayers.trajectory, rig, ballRadius, ownsParticles, nonSpatial]);

    useEffect(() => {
        const handles = handlesRef.current;
        if (!handles || !useScientificTrace || !simulationResult || !visibleLayers.trajectory) return;
        const samples = recording?.trailPairs ?? simulationResult.trajectories[0];
        if (!samples?.length) return;
        const segments = traceSegments(samples, Boolean(recording));
        if (!segments.length) return;
        let evidence: ReturnType<typeof createStageTraceEvidence>;
        try {
            evidence = createStageTraceEvidence(segments, sample =>
                rig.getVisualPosition(sample.position, parameters, simulationResult).clone()
            );
        } catch (error) {
            console.error('[EquipmentStage] scientific trace mapping failed:', error);
            return;
        }
        evidence.seek(currentTimeRef.current);
        traceRef.current = evidence;
        handles.scene.add(evidence.group);
        dirtyRef.current = true;
        return () => {
            handles.scene.remove(evidence.group);
            if (handlesRef.current === handles) disposeObject(evidence.group);
            traceRef.current = null;
            dirtyRef.current = true;
        };
    }, [useScientificTrace, simulationResult, recording, parameters, visibleLayers.trajectory, rig]);

    // —— 4. 动画循环：时间推进 + 球体位置 + 渲染 ——
    // 依赖保持稳定：只在这几个真正会“换场景/换仿真”时重建循环；
    // 播放过程中 currentTime 每帧变化，通过 ref 读取，不触发 effect 重建。
    useEffect(() => {
        let running = true;
        const reduceMotion =
            typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
        const viewProbe = new THREE.Vector3();
        const bobNdc = new THREE.Vector3();
        const tipWorld = new THREE.Vector3();
        const tipDirection = new THREE.Vector3();
        const worldProbe = new THREE.Vector3();
        const tick = (timestamp: number) => {
            if (!running) return;
            const handles = handlesRef.current;
            if (lastTimeRef.current === 0) lastTimeRef.current = timestamp;
            const delta = (timestamp - lastTimeRef.current) / 1000;
            lastTimeRef.current = timestamp;

            // 从 ref 读取最新值（避免 effect 依赖 currentTime）
            const activePendulum = ownsPendulumPlayback(simulationResult);
            const managed = ownsManagedPlayback(simulationResult);
            const now = managed ? useSimulationStore.getState().currentTime : currentTimeRef.current;
            const recorded = activePendulum ? useSimulationStore.getState().recordedPendulum : null;
            const params = parametersRef.current;
            const layers = visibleLayersRef.current;
            const autoAnimate = Boolean(rig.autoAnimate);
            const animating = isPlaying || autoAnimate;
            // 播放时演示时钟跟随 store.currentTime（2D 板书与 3D 装置同步扫频）；
            // 暂停时继续用自有时钟，保证讲解型装置打开即持续演示。
            if (autoAnimate) {
                demoTimeRef.current = isPlaying ? now : demoTimeRef.current + delta;
            }

            if (simulationResult && isPlaying && !managed) {
                const state = useSimulationStore.getState();
                const total =
                    getPlaybackPlan(simulationResult)?.durationS ??
                    getPlaybackDuration(simulationResult.trajectories, state);
                // 旧播放路径同样把单帧推进钳到 50 ms, 避免长帧后一次跳过大段时间。
                const step = Math.min(MAX_PLAYBACK_FRAME_STEP_MS / 1000, Math.max(0, delta));
                const next = state.currentTime + step * playbackSpeed;
                if (next >= total) {
                    setCurrentTime(total);
                    pause();
                } else {
                    setCurrentTime(next);
                }
            }

            if (handles && simulationResult) {
                // damping 收敛与交互探测每帧照跑 (update 本身不做 GPU 工作, 相机未动时近乎空转)；
                // 同步场景对象 + render 只在播放中或有脏标记时执行 —— 暂停且无交互时 0 render (#79)
                handles.controls.update();
                if (animating || dirtyRef.current) {
                    dirtyRef.current = false;
                    // 逐物体更新球位置 (多体场景: 每轨迹一个球)
                    // rig 自绘质点的场景 (ownParticles): 舞台不生成/更新默认球, 由 rig 自己消费引擎结果
                    let primaryBallPos: THREE.Vector3 | null = null;
                    let primaryVelocity: { x: number; y: number } | undefined;
                    if (!ownsParticles) {
                        const pendulum = activePendulum ? readPendulumFrame(simulationResult, now) : null;
                        for (let i = 0; i < handles.balls.length; i++) {
                            const channels = i === 0 ? pendulum?.channels : undefined;
                            const ball = handles.balls[i];
                            if (!ball) continue;
                            // 现有 rig 接受引擎 y 向下坐标；Provider 在装配边界转回，不再从原轨道重取。
                            const pos = channels?.position;
                            const vel = channels?.velocity;
                            const sample =
                                readCollisionFrame(simulationResult, now)?.[i] ??
                                (i === 0 ? readProjectileFrame(simulationResult, now)?.sample : undefined);
                            const legacy = channels || recorded ? null : (sample ?? getFrame(simulationResult, now, i));
                            const position =
                                pos?.kind === 'value' ? { x: pos.value.x, y: -pos.value.y } : legacy?.position;
                            const velocity =
                                vel?.kind === 'value' ? { x: vel.value.x, y: -vel.value.y } : legacy?.velocity;
                            if (channels || recorded) ball.visible = Boolean(position);
                            if (!position) continue;
                            let ballPos: THREE.Vector3;
                            try {
                                ballPos = rig.getVisualPosition(position, params, simulationResult);
                            } catch (err) {
                                console.error('[EquipmentStage] getVisualPosition in tick failed:', err);
                                ballPos = new THREE.Vector3(0, 1, 0);
                            }
                            if (rig.clampToGround) {
                                ballPos.y = Math.max(ballRadius, ballPos.y);
                            }
                            ball.position.copy(ballPos);
                            ball.rotation.y += delta * 2.4;
                            if (i === 0) {
                                primaryBallPos = ballPos;
                                primaryVelocity = velocity;
                                // 投影线/阴影跟随主球
                                handles.shadowPlate.position.set(ballPos.x, 0.028, ballPos.z);
                                const projPos = handles.projectionLine.geometry.attributes['position'] as
                                    THREE.BufferAttribute | undefined;
                                if (projPos && projPos.array) {
                                    const arr = projPos.array as Float32Array;
                                    arr[0] = ballPos.x;
                                    arr[1] = 0.035;
                                    arr[2] = ballPos.z;
                                    arr[3] = ballPos.x;
                                    arr[4] = ballPos.y;
                                    arr[5] = ballPos.z;
                                    projPos.needsUpdate = true;
                                }
                            }
                        }
                    }
                    // rig 动画回调: 每帧调用一次 (主球位置 + 引擎帧速度)
                    if (rig.onAnimate) {
                        try {
                            let ballPos: THREE.Vector3;
                            if (primaryBallPos) {
                                ballPos = primaryBallPos;
                            } else {
                                try {
                                    ballPos = rig.getOrigin(params, simulationResult);
                                } catch {
                                    ballPos = new THREE.Vector3(0, 1, 0);
                                }
                            }
                            rig.onAnimate(handles.equipmentHandles, {
                                time: autoAnimate && !rig.separateAnimationClock ? demoTimeRef.current : now,
                                displayAnimation: rig.separateAnimationClock
                                    ? displayClock.tick(
                                          timestamp,
                                          photoelectricPartRef.current !== null,
                                          reduceMotion?.matches
                                      )
                                    : undefined,
                                physicsPlaying: isPlaying,
                                ballPos,
                                params,
                                result: simulationResult,
                                velocity: primaryVelocity,
                                recordedSource: Boolean(recorded),
                                screenReadout: activePendulum && overlayRef.current !== null,
                                photoelectricPart: photoelectricPartRef.current,
                                observationMissing: Boolean(recorded && !primaryBallPos)
                            });
                        } catch {
                            // 防御异常不中断循环
                        }
                    }
                    // 图层可见性 (rig 自绘质点的场景: 默认运动证据的可见性归 rig 自己管)
                    if (!ownsParticles) {
                        handles.trajectory.visible = layers.trajectory && !recorded && !traceRef.current;
                        handles.trajectories.forEach((t, i) => {
                            t.visible =
                                layers.trajectory &&
                                !recorded &&
                                !traceRef.current &&
                                i < simulationResult.trajectories.length;
                        });
                        handles.ghostBalls.forEach(g => {
                            g.visible = layers.trajectory && !recorded && !traceRef.current;
                        });
                        handles.projectionLine.visible = layers.axes && (!recorded || Boolean(primaryBallPos));
                        handles.shadowPlate.visible = layers.trajectory && (!recorded || Boolean(primaryBallPos));
                    }
                    traceRef.current?.seek(now);
                    const overlay = overlayRef.current;
                    const anchor = anchorRef.current;
                    if (overlay && anchor) {
                        let point: ReturnType<typeof pendulumStagePoint> = null;
                        let velocityArrow: string | null = null;
                        const readable = activePendulum ? readPendulumFrame(simulationResult, now) : null;
                        const positionAvailable =
                            showProjectileVelocity || readable?.channels.position.kind === 'value';
                        if (positionAvailable && primaryBallPos) {
                            handles.camera.updateMatrixWorld();
                            const inFront =
                                viewProbe.copy(primaryBallPos).applyMatrix4(handles.camera.matrixWorldInverse).z < 0;
                            const { width, height } = overlaySize.current;
                            bobNdc.copy(primaryBallPos).project(handles.camera);
                            point = pendulumStagePoint(bobNdc, inFront, width, height);
                            const observedVelocity = readable?.channels.velocity;
                            const velocity = showProjectileVelocity
                                ? primaryVelocity
                                : observedVelocity?.kind === 'value'
                                  ? observedVelocity.value
                                  : undefined;
                            if (point && layers.velocityVector && velocity) {
                                const { x, y } = velocity;
                                const speed = Math.hypot(x, y);
                                if (Number.isFinite(speed) && speed > 0) {
                                    // The pendulum rig maps its canonical x/y to 3D x/y, one world unit per meter.
                                    // Project a 2-cm direction probe; use the actual physical speed for CSS arrow length.
                                    tipDirection.set(x / speed, y / speed, 0);
                                    tipWorld.copy(primaryBallPos).addScaledVector(tipDirection, 0.02);
                                    if (
                                        viewProbe.copy(tipWorld).applyMatrix4(handles.camera.matrixWorldInverse).z < 0
                                    ) {
                                        const tipNdc = tipWorld.project(handles.camera);
                                        velocityArrow = pendulumVelocityArrow(
                                            point,
                                            {
                                                x: ((tipNdc.x - bobNdc.x) * width) / 2,
                                                y: ((bobNdc.y - tipNdc.y) * height) / 2
                                            },
                                            speed
                                        );
                                    }
                                }
                            }
                        }
                        anchor.style.display = point ? '' : 'none';
                        if (point) {
                            anchor.setAttribute('cx', point.x.toFixed(2));
                            anchor.setAttribute('cy', point.y.toFixed(2));
                        }
                        // Update numeric text from exactly the same frame as the arrow. Only write
                        // when the displayed digits change; this uses no React state or layout reads.
                        if (readable?.channels.position.kind === 'value') {
                            const { angle, velocity } = readable.channels;
                            const angleText =
                                angle.kind === 'value' ? `${((angle.value * 180) / Math.PI).toFixed(1)}°` : '—';
                            const speedText =
                                velocity.kind === 'value'
                                    ? `${Math.hypot(velocity.value.x, velocity.value.y).toFixed(2)} m/s`
                                    : '—';
                            if (angleReadoutRef.current && angleReadoutRef.current.textContent !== angleText) {
                                angleReadoutRef.current.textContent = angleText;
                            }
                            if (speedReadoutRef.current && speedReadoutRef.current.textContent !== speedText) {
                                speedReadoutRef.current.textContent = speedText;
                            }
                        }
                        const arrow = velocityArrowRef.current;
                        if (arrow) {
                            if (velocityArrow && arrow.getAttribute('d') !== velocityArrow) {
                                arrow.setAttribute('d', velocityArrow);
                            } else if (!velocityArrow && arrow.hasAttribute('d')) {
                                arrow.removeAttribute('d');
                            }
                        }
                        if (showProjectileVelocity && speedReadoutRef.current) {
                            const speedText = primaryVelocity
                                ? `${Math.hypot(primaryVelocity.x, primaryVelocity.y).toFixed(2)} m/s`
                                : '—';
                            if (speedReadoutRef.current.textContent !== speedText)
                                speedReadoutRef.current.textContent = speedText;
                        }
                        const hidden = !positionAvailable || !primaryBallPos;
                        overlay.hidden = hidden;
                        if (readoutRef.current) readoutRef.current.hidden = hidden;
                    }
                    const anchorRoot = worldAnchorRef.current;
                    if (anchorRoot && rig.getOverlayAnchors) {
                        handles.camera.updateMatrixWorld();
                        const { width, height } = overlaySize.current;
                        const anchors = [...rig.getOverlayAnchors(handles.equipmentHandles, params)];
                        if (activePendulum && primaryBallPos) anchors.unshift({ id: 'bob', point: primaryBallPos });
                        if (photoelectricPartRef.current === 'anode') anchors.reverse();
                        previousAnchors.current = updateWorldAnchorOverlay(
                            anchorRoot,
                            anchors.map(({ id, point }) => {
                                worldProbe.set(point.x, point.y, point.z);
                                const front =
                                    viewProbe.copy(worldProbe).applyMatrix4(handles.camera.matrixWorldInverse).z < 0;
                                return {
                                    id,
                                    point: pendulumStagePoint(worldProbe.project(handles.camera), front, width, height)
                                };
                            }),
                            previousAnchors.current
                        );
                    }
                    const rigReadout = rigReadoutRef.current;
                    if (rigReadout && handles.equipmentHandles && typeof handles.equipmentHandles === 'object') {
                        const labels = handles.equipmentHandles as Record<string, unknown>;
                        const text = rigReadoutKeys(sceneId)
                            .flatMap(key => {
                                const sprite = labels[key];
                                if (!(sprite instanceof THREE.Sprite)) return [];
                                // 原标牌读数由 rig 更新；只改变呈现位置，不另建或推算数据。
                                sprite.visible = false;
                                return typeof sprite.userData.text === 'string' && sprite.userData.text.trim()
                                    ? [sprite.userData.text]
                                    : [];
                            })
                            .join('\n');
                        if (rigReadout.textContent !== text) rigReadout.textContent = text;
                    }
                    handles.renderer.render(handles.scene, handles.camera);
                    if (import.meta.env.DEV && handles.renderer.info) {
                        // 逐帧巡检探针：证明"这一帧到底是谁画的、画了多少"，
                        // 避免"舞台 ready 了但画面还是上一个场景"的假通过。
                        const probe = window as unknown as Record<string, unknown>;
                        probe['__physvisStageStats'] = {
                            mountId: probe['__physvisStageMount'],
                            sceneId: useSimulationStore.getState().currentScene,
                            frame: handles.renderer.info.render.frame,
                            triangles: handles.renderer.info.render.triangles,
                            geometries: handles.renderer.info.memory.geometries,
                            textures: handles.renderer.info.memory.textures,
                            programs: handles.renderer.info.programs?.length ?? 0
                        };
                    }
                }
            }
            if (running) {
                animId = requestAnimationFrame(tick);
            }
        };
        let animId = requestAnimationFrame(tick);
        return () => {
            running = false;
            cancelAnimationFrame(animId);
        };
    }, [
        simulationResult,
        isPlaying,
        playbackSpeed,
        setCurrentTime,
        pause,
        rig,
        ballRadius,
        ownsParticles,
        showProjectileVelocity,
        displayClock
    ]);

    const captionText = caption?.(parameters) ?? '';

    const handleZoomIn = () => {
        const handles = handlesRef.current;
        if (!handles) return;
        manualCameraRef.current = true;
        handles.controls.dollyIn(1.25);
        handles.controls.update();
    };

    const handleZoomOut = () => {
        const handles = handlesRef.current;
        if (!handles) return;
        manualCameraRef.current = true;
        handles.controls.dollyOut(1.25);
        handles.controls.update();
    };

    const readout = (
        <div
            className="pendulum-stage-readout-panel"
            ref={readoutRef}
            hidden
            role="group"
            aria-label={showPendulumReadout ? '3D 单摆读数' : '3D 抛体速度'}
            tabIndex={0}
        >
            {recording && <span>合成回放</span>}
            {showPendulumReadout && (
                <>
                    <span>摆长 {pendulumLength === null ? '—' : `${pendulumLength.toFixed(2)} m`}</span>
                    {pendulumPeriod !== null && <span>周期 {pendulumPeriod.toFixed(2)} s（仿真）</span>}
                    <span>
                        摆角 <span ref={angleReadoutRef}>—</span>
                    </span>
                </>
            )}
            <span>
                速度 <span ref={speedReadoutRef}>—</span>
            </span>
            {visibleLayers.trajectory && (
                <span className="pendulum-stage-velocity-key">
                    {recording ? TRACE_LEGEND.recording : TRACE_LEGEND.engine} · {TRACE_LEGEND.played} ·{' '}
                    {TRACE_LEGEND.strobe}
                </span>
            )}
            {visibleLayers.velocityVector && (
                <span
                    className="pendulum-stage-velocity-key"
                    title="箭头方向为速度在当前视角中的投影"
                    aria-label={`屏幕速度箭头：每米每秒 ${PENDULUM_VELOCITY_PX_PER_MPS} 像素，最长 ${PENDULUM_VELOCITY_MAX_PX} 像素`}
                >
                    {quantityLegend('velocity')} · {PENDULUM_VELOCITY_PX_PER_MPS} px/(m/s) · ≤{PENDULUM_VELOCITY_MAX_PX}{' '}
                    px
                </span>
            )}
        </div>
    );

    // 舞台容器与 canvas 由 StageRenderer 持有；本组件只渲染逐场景的 overlay UI
    return (
        <>
            {captionText && (
                <div className="stage-caption">
                    <span>{captionText}</span>
                    <em>拖动旋转视角，滚轮缩放，右键平移</em>
                </div>
            )}
            {(showPendulumReadout ||
                (showProjectileVelocity && (visibleLayers.velocityVector || visibleLayers.trajectory))) && (
                <div className="pendulum-stage-readout" ref={overlayRef} hidden>
                    <svg className="pendulum-stage-anchor" aria-hidden="true">
                        <circle ref={anchorRef} r={8} />
                        <path
                            ref={velocityArrowRef}
                            className="pendulum-stage-velocity"
                            style={{ stroke: quantityCssColor('velocity') }}
                            strokeDasharray={QUANTITY_SEMANTICS.velocity.dash.join(' ')}
                        />
                    </svg>
                    {readoutDock ? createPortal(readout, readoutDock) : readout}
                </div>
            )}
            {readoutDock &&
                rigReadoutKeys(sceneId).length > 0 &&
                createPortal(
                    <div className="rig-stage-readout" ref={rigReadoutRef} aria-label="器材读数" />,
                    readoutDock
                )}
            {rig.getOverlayAnchors && <WorldAnchorOverlay rootRef={worldAnchorRef} />}
            {/* 直接操作读数：拖拽/悬停时显示当前参数值（不是"预计值"，就是写进引擎的那个值） */}
            <div className="stage-drag-hud" ref={dragHudRef} hidden role="status" aria-live="polite" />
            {simulationResult?.meta?.model === 'photoelectric' && (
                <PhotoelectricDiscover
                    part={photoelectricPart}
                    onPartChange={selectPhotoelectricPart}
                    threshold={simulationResult.diagnostics?.maxValues?.['thresholdFrequency_THz']}
                />
            )}
            <div className="view-preset-bar" aria-label="视角预设与缩放控制">
                {(Object.keys(VIEW_PRESET_LABEL) as ViewPreset[]).map(p => (
                    <button
                        key={p}
                        type="button"
                        className={`view-preset-btn${p === viewPreset ? ' active' : ''}`}
                        onClick={() => selectViewPreset(p)}
                    >
                        {VIEW_PRESET_LABEL[p]}
                    </button>
                ))}
                <div className="view-preset-divider" />
                <button
                    type="button"
                    className="view-hud-btn"
                    title="放大视角"
                    onClick={handleZoomIn}
                    aria-label="放大"
                >
                    ➕
                </button>
                <button
                    type="button"
                    className="view-hud-btn"
                    title="缩小视角"
                    onClick={handleZoomOut}
                    aria-label="缩小"
                >
                    ➖
                </button>
                <button
                    type="button"
                    className="view-hud-btn"
                    title="全景自适应居中"
                    onClick={() => selectViewPreset('default')}
                    aria-label="全景居中"
                >
                    🎯
                </button>
            </div>
        </>
    );
}

/** 拖拽 HUD 文案：rig 可自定义，缺省显示参数名与当前写入值 */
function describeDrag(handle: StageDragHandle, value: number): string {
    if (handle.label) return handle.label(value);
    const text = Number.isInteger(value) ? String(value) : value.toFixed(2);
    return `${handle.param} = ${text}`;
}

/**
 * 屏幕点 → 指定法线平面上的世界点。
 * 用于测量尺/光电门「把屏幕上落下的点换算成器材平面坐标」。
 */
function screenRayPoint(
    canvas: HTMLCanvasElement,
    camera: THREE.PerspectiveCamera,
    clientX: number,
    clientY: number,
    normal: THREE.Vector3
): THREE.Vector3 | null {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, new THREE.Vector3(0, 0, 0));
    const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    return hit;
}
