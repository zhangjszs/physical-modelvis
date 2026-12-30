import type { RecordedPendulumDisplay } from '../scientific/recordedPendulumDisplay';
import type { PlaybackPlan } from '../scientific/playbackPlan';
import type { SimulationResult, PhysicsProblem, ModelType, Vector2D } from 'physics-core';
import type { PhotogateMeasurement } from '../utils/photogate';

// ========== 场景参数 ==========

export interface SceneParameter {
    name: string;
    label: string;
    unit: string;
    value: number;
    min: number;
    max: number;
    step: number;
    default: number;
    description: string;
    /**
     * 滑块刻度: 默认线性。跨多个数量级的物理常量 (如悬丝扭转常数 1e-10~1e-2)
     * 必须声明 `log`, 否则线性滑块把有效区间压成几个像素, `step` 也只能取
     * 到退化值 (step=0 会让原生 range 退化为整数步进并夹到 min)。
     */
    scale?: 'linear' | 'log';
}

export interface ScenePreset {
    id: string;
    name: string;
    parameters: Record<string, number>;
    description?: string;
}

export interface SceneConfig {
    id: string;
    name: string;
    model: ModelType;
    parameters: SceneParameter[];
    buildProblem: (params: Record<string, number>) => PhysicsProblem;
    presets?: ScenePreset[];
    liveUpdate?: boolean;
    hasTrajectory?: boolean;
}

// ========== 渲染相关 ==========

// 复用 physics-core 规范类型 Vector2D, 消除与 vector2d.ts / gapScenes 的重复定义
export type Vec2 = Vector2D;

export interface RenderBody {
    id: string;
    position: Vec2;
    velocity: Vec2;
    acceleration?: Vec2;
    radius: number;
    color: string;
    label?: string;
}

export interface RenderFrame {
    t: number;
    bodies: RenderBody[];
    forces?: Array<{ name: string; vector: Vec2; origin: Vec2 }>;
}

// ========== 图层可见性 ==========

export interface VisibleLayers {
    axes: boolean;
    grid: boolean;
    trajectory: boolean;
    velocityVector: boolean;
    accelerationVector: boolean;
    forceVector: boolean;
    energyLabels: boolean;
    bodyLabels: boolean;
}

// ========== 曲线图 ==========

export type GraphType =
    'x_t' | 'y_t' | 'vx_t' | 'vy_t' | 'a_t' | 'ke_t' | 'pe_t' | 'total_e_t' | 'p_t' | 'F_t' | 'F_theta' | 'f_N';

export interface GraphSeries {
    label: string;
    data: Array<{ t: number; value: number }>;
    unit: string;
    color: string;
}

// ========== 主题 ==========

export type Theme = 'light' | 'dark';

// ========== 参数对比实验 ==========

export interface CompareConfig {
    paramName: string;
    count: number;
    min: number;
    max: number;
}

export interface CompareEntry {
    paramValue: number;
    /** 求解失败时为 null（参数越界/引擎错误），error 携带原因 */
    result: SimulationResult | null;
    color: string;
    /** 失败原因（如参数越界），成功变体无此字段 */
    error?: string;
}

// ========== 状态 ==========

export interface SimulationState {
    /**
     * 顶层应用模式: 教材实验目录 / 自由组合实验台 / 自由实验台。
     * 三个模式互斥但共享同一套 store 与顶栏（#75 自 App 局部 state 提升, 供 OCR 等全局组件切换;
     * WP07 增量 3 新增 'free-lab', 不改动教材实验目录与既有场景路由）。
     */
    appMode: 'scenes' | 'composition-lab' | 'free-lab';
    currentScene: string;
    parameters: Record<string, number>;
    parametersSceneId: string | null;
    sceneLoadVersion: number;
    /** 已加载的场景配置(懒加载后缓存),未就绪时为空数组 */
    scenes: SceneConfig[];
    simulationResult: SimulationResult | null;
    /** 当前结果的播放计划(时长/采样时刻/A–E 分类), 由 store 在写入结果时解析一次。 */
    playbackPlan: PlaybackPlan | null;
    recordedPendulum: RecordedPendulumDisplay | null;
    currentTime: number;
    currentFrameIndex: number;
    isPlaying: boolean;
    playbackSpeed: number;
    visibleLayers: VisibleLayers;
    selectedGraph: GraphType;
    errorMessage: string | null;
    theme: Theme;
    /** 实验特化数据（气垫导轨场景为光电门测量结果） */
    experimentData: PhotogateMeasurement[] | null;
    /**
     * 3D 器材直接操作（拖拽器材 / 点选部件）产生的参数编辑代号，每次 +1。
     * 与参数面板分开是为了让「谁来触发重解」显式化：面板自己调 schedule，
     * 舞台只发编辑事件，由工作台的仿真副作用统一防抖重解（同一份参数真源）。
     */
    stageEditEpoch: number;

    // 参数对比实验
    compareMode: boolean;
    compareConfig: CompareConfig | null;
    compareResults: CompareEntry[];

    // Actions
    setAppMode: (mode: 'scenes' | 'composition-lab' | 'free-lab') => void;
    setScene: (sceneId: string) => void;
    setSceneWithParameters: (sceneId: string, parameters: Record<string, number>) => void;
    ensureSceneParameters: (sceneId: string, defaults: Record<string, number>) => void;
    ensureScenesLoaded: () => void;
    setParameter: (name: string, value: number) => void;
    /** 3D 器材直接操作：批量写入参数并发起一次真实重解 */
    applyStageEdit: (patch: Record<string, number>) => void;
    applyPreset: (parameters: Record<string, number>) => void;
    setSimulationResult: (result: SimulationResult) => void;
    enterRecordedPendulum: (demo: RecordedPendulumDisplay) => boolean;
    leaveRecordedPendulum: () => void;
    setExperimentData: (data: PhotogateMeasurement[] | null) => void;
    setCurrentTime: (t: number) => void;
    play: () => void;
    pause: () => void;
    reset: () => void;
    stepForward: () => void;
    stepBackward: () => void;
    setPlaybackSpeed: (speed: number) => void;
    toggleLayer: (layer: keyof VisibleLayers) => void;
    setSelectedGraph: (graph: GraphType) => void;
    setErrorMessage: (msg: string | null) => void;
    toggleTheme: () => void;

    // 参数对比实验 actions
    toggleCompareMode: () => void;
    setCompareConfig: (config: CompareConfig | null) => void;
    setCompareResults: (entries: CompareEntry[]) => void;
}
