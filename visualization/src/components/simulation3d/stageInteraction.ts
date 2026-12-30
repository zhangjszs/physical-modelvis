/**
 * 3D 器材直接操作（射线拾取拖拽 / 点选）—— WP05 交互层
 *
 * 设计约束（关键）：**拖拽绝不直接改 mesh**。
 * 拖拽只产出「参数补丁」，写回 store → 引擎重解 → rig.updateEquipment 把器材摆到
 * 新参数对应的位置。于是：
 *   - 拖拽松手前后器材位置一致（不会出现 mesh 漂移、物理没变）；
 *   - 读数标牌、2D 板书、图表、轨迹全部自动跟随（同一份参数 / 同一份结果）；
 *   - 越界由场景声明的参数范围 clamp，不可能拖出非法物理量。
 *
 * 本模块只做「屏幕指针 → 参数值」的几何换算与事件编排，不持有 React 状态，
 * 便于单测（JSDOM 下 three 的数学部分可用，无需 WebGL）。
 */
import * as THREE from 'three';

/** 拖拽参考平面：器材所在的三个主平面之一 */
export type DragPlane = 'xy' | 'xz' | 'yz';

/** 参数范围（由场景参数声明提供） */
export interface ParamBounds {
    min: number;
    max: number;
    /** 离散参数的量化步长（如砝码个数 1）；缺省连续 */
    step?: number;
}

/**
 * 可拖拽手柄。由 rig 在 `dragHandles()` 里返回，`object` 是拾取目标（含子节点）。
 */
export interface StageDragHandle {
    /** 稳定 id（调试与测试用；拖动中按 id 重新解析最新闭包） */
    id: string;
    /** 拾取对象 */
    object: THREE.Object3D;
    /** 目标参数名（必须是当前场景声明的参数） */
    param: string;
    /** 拖拽参考平面 */
    plane: DragPlane;
    /** 世界点 → 参数值（rig 提供，内部可读当前参数） */
    toValue(point: THREE.Vector3, params: Record<string, number>): number;
    /** 参考平面过点（缺省用 object 世界坐标；拖动开始时锁定，避免拖拽漂移） */
    origin?(params: Record<string, number>): THREE.Vector3;
    /** 光标样式；缺省 grab */
    cursor?: string;
    /** 拖动 HUD 文案 */
    label?(value: number): string;
    /** 参数范围（缺省由舞台按场景参数声明补齐） */
    bounds?: ParamBounds;
}

/** 可点选手柄（离散动作：如翻转磁场方向） */
export interface StagePickHandle {
    id: string;
    object: THREE.Object3D;
    /** 返回参数补丁；null = 本次点击不改参数 */
    onPick(params: Record<string, number>): Record<string, number> | null;
    cursor?: string;
    label?: string;
}

/** 参数范围 clamp + 量化（纯函数，便于单测） */
export function quantizeParamValue(value: number, bounds: ParamBounds | undefined): number {
    if (!Number.isFinite(value)) return value;
    let next = value;
    const step = bounds?.step;
    if (typeof step === 'number' && Number.isFinite(step) && step > 0) {
        next = Math.round(next / step) * step;
    }
    if (!bounds) return next;
    if (Number.isFinite(bounds.min)) next = Math.max(bounds.min, next);
    if (Number.isFinite(bounds.max)) next = Math.min(bounds.max, next);
    return next;
}

/** 平面法线（纯函数） */
export function dragPlaneNormal(plane: DragPlane): THREE.Vector3 {
    if (plane === 'xy') return new THREE.Vector3(0, 0, 1);
    if (plane === 'xz') return new THREE.Vector3(0, 1, 0);
    return new THREE.Vector3(1, 0, 0);
}

/** 屏幕坐标 → 归一化设备坐标（纯函数） */
export function pointerToNdc(
    clientX: number,
    clientY: number,
    rect: { left: number; top: number; width: number; height: number },
    out = new THREE.Vector2()
): THREE.Vector2 {
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    return out.set(((clientX - rect.left) / width) * 2 - 1, -((clientY - rect.top) / height) * 2 + 1);
}

/** 世界坐标 → 屏幕像素（相对 canvas 左上角；visible=false 表示在相机背后） */
export function worldToScreen(
    point: THREE.Vector3,
    camera: THREE.Camera,
    rect: { width: number; height: number }
): { x: number; y: number; visible: boolean } {
    const ndc = point.clone().project(camera);
    return {
        x: ((ndc.x + 1) * rect.width) / 2,
        y: ((1 - ndc.y) * rect.height) / 2,
        visible: ndc.z > -1 && ndc.z < 1
    };
}

const HANDLE_KEY = '__physvisHandle';

interface HandleTag {
    dragId?: string;
    pickId?: string;
}

function tagOf(object: THREE.Object3D): HandleTag | undefined {
    return object.userData[HANDLE_KEY] as HandleTag | undefined;
}

/** 从命中对象向上找到注册过手柄的祖先 */
function ownerHandleId(object: THREE.Object3D, kind: 'dragId' | 'pickId'): string | null {
    let node: THREE.Object3D | null = object;
    while (node) {
        const tag = tagOf(node);
        const id = tag?.[kind];
        if (id) return id;
        node = node.parent;
    }
    return null;
}

export interface InteractionCallbacks {
    /** 拖拽产出参数值（已 clamp）；由舞台写回 store 并触发真实求解 */
    onEdit(handle: StageDragHandle, value: number, phase: 'start' | 'move' | 'end'): void;
    /** 点选产出参数补丁 */
    onPick(handle: StagePickHandle, patch: Record<string, number>): void;
    /** 悬停提示（null = 离开） */
    onHover(hint: { label: string; cursor: string } | null): void;
}

export interface InteractionOptions {
    canvas: HTMLCanvasElement;
    camera: THREE.PerspectiveCamera;
    /** OrbitControls 实例（拖拽期间禁用，避免相机跟着转） */
    controls: { enabled: boolean; update(): void };
    params(): Record<string, number>;
}

const DRAG_THRESHOLD_PX = 2;

/**
 * 舞台交互控制器。
 *
 * 事件挂载顺序很重要：OrbitControls 在构造时就给 canvas 挂了**冒泡阶段**的
 * pointerdown。我们在**捕获阶段**监听并 stopPropagation，命中器材时 OrbitControls
 * 根本收不到这次按下 —— 否则拖器材会同时转动相机。
 */
export class StageInteractionController {
    private canvas: HTMLCanvasElement;
    private camera: THREE.PerspectiveCamera;
    private controls: InteractionOptions['controls'];
    private params: InteractionOptions['params'];
    private callbacks: InteractionCallbacks;

    private drags = new Map<string, StageDragHandle>();
    private picks = new Map<string, StagePickHandle>();
    private tagged = new Set<THREE.Object3D>();

    private raycaster = new THREE.Raycaster();
    private ndc = new THREE.Vector2();
    private point = new THREE.Vector3();
    private ray = new THREE.Ray();

    private active: {
        handle: StageDragHandle;
        plane: THREE.Plane;
        startX: number;
        startY: number;
        pointerId: number;
        moved: boolean;
    } | null = null;

    private hovered: string | null = null;
    private disposed = false;

    constructor(options: InteractionOptions, callbacks: InteractionCallbacks) {
        this.canvas = options.canvas;
        this.camera = options.camera;
        this.controls = options.controls;
        this.params = options.params;
        this.callbacks = callbacks;

        this.canvas.addEventListener('pointerdown', this.onPointerDown, true);
        // 移动监听挂 window：拖拽时指针可能移出画布（甚至移出窗口边缘），
        // 只挂 canvas 会让拖拽在边界处"卡住"。
        window.addEventListener('pointermove', this.onPointerMove, { capture: true, passive: true });
        this.canvas.addEventListener('pointerleave', this.onPointerLeave, true);
        window.addEventListener('pointerup', this.onPointerUp, true);
        window.addEventListener('pointercancel', this.onPointerUp, true);
    }

    /** 注册本轮手柄（每次参数/结果变化都会重注册，闭包读到的是最新参数） */
    setHandles(drags: readonly StageDragHandle[], picks: readonly StagePickHandle[]): void {
        // 先摘掉上一轮的标记，避免旧对象继续可拾取
        for (const object of this.tagged) {
            delete object.userData[HANDLE_KEY];
        }
        this.tagged.clear();

        this.drags = new Map(drags.map(drag => [drag.id, drag]));
        this.picks = new Map(picks.map(pick => [pick.id, pick]));

        for (const drag of drags) {
            const tag = tagOf(drag.object) ?? {};
            drag.object.userData[HANDLE_KEY] = { ...tag, dragId: drag.id };
            this.tagged.add(drag.object);
        }
        for (const pick of picks) {
            const tag = tagOf(pick.object) ?? {};
            pick.object.userData[HANDLE_KEY] = { ...tag, pickId: pick.id };
            this.tagged.add(pick.object);
        }
        if (this.hovered && !this.drags.has(this.hovered)) {
            this.hovered = null;
            this.callbacks.onHover(null);
            this.applyCursor(null);
        }
    }

    /** 是否正处于拖拽中（舞台据此暂停按需渲染的「空闲不重绘」判断） */
    isDragging(): boolean {
        return this.active !== null;
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.canvas.removeEventListener('pointerdown', this.onPointerDown, true);
        window.removeEventListener('pointermove', this.onPointerMove, true);
        this.canvas.removeEventListener('pointerleave', this.onPointerLeave, true);
        window.removeEventListener('pointerup', this.onPointerUp, true);
        window.removeEventListener('pointercancel', this.onPointerUp, true);
        for (const object of this.tagged) delete object.userData[HANDLE_KEY];
        this.tagged.clear();
        this.drags.clear();
        this.picks.clear();
        this.active = null;
        this.controls.enabled = true;
    }

    private applyCursor(cursor: string | null): void {
        this.canvas.style.cursor = cursor ?? '';
    }

    private pickAt(clientX: number, clientY: number): { drag?: StageDragHandle; pick?: StagePickHandle } | null {
        const rect = this.canvas.getBoundingClientRect();
        pointerToNdc(clientX, clientY, rect, this.ndc);
        this.raycaster.setFromCamera(this.ndc, this.camera);
        const targets: THREE.Object3D[] = [];
        for (const drag of this.drags.values()) targets.push(drag.object);
        for (const pick of this.picks.values()) targets.push(pick.object);
        if (targets.length === 0) return null;
        const hits = this.raycaster.intersectObjects(targets, true);
        for (const hit of hits) {
            const dragId = ownerHandleId(hit.object, 'dragId');
            if (dragId) {
                const drag = this.drags.get(dragId);
                if (drag) return { drag };
            }
            const pickId = ownerHandleId(hit.object, 'pickId');
            if (pickId) {
                const pick = this.picks.get(pickId);
                if (pick) return { pick };
            }
        }
        return null;
    }

    private planeFor(handle: StageDragHandle): THREE.Plane {
        const normal = dragPlaneNormal(handle.plane);
        const origin = handle.origin?.(this.params()) ?? handle.object.getWorldPosition(new THREE.Vector3());
        return new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin);
    }

    private pointOnPlane(clientX: number, clientY: number, plane: THREE.Plane): THREE.Vector3 | null {
        const rect = this.canvas.getBoundingClientRect();
        pointerToNdc(clientX, clientY, rect, this.ndc);
        this.raycaster.setFromCamera(this.ndc, this.camera);
        this.ray.copy(this.raycaster.ray);
        const hit = this.ray.intersectPlane(plane, this.point);
        return hit ? this.point.clone() : null;
    }

    private onPointerDown = (event: PointerEvent): void => {
        if (this.disposed || this.active) return;
        if (event.button !== 0) return;
        const hit = this.pickAt(event.clientX, event.clientY);
        if (!hit) return;

        // 命中器材 —— 拦住事件，OrbitControls(冒泡阶段) 收不到这次按下
        event.stopPropagation();
        event.preventDefault();

        if (hit.pick) {
            const patch = hit.pick.onPick(this.params());
            if (patch && Object.keys(patch).length > 0) this.callbacks.onPick(hit.pick, patch);
            return;
        }
        const handle = hit.drag!;
        const plane = this.planeFor(handle);
        this.active = {
            handle,
            plane,
            startX: event.clientX,
            startY: event.clientY,
            pointerId: event.pointerId,
            moved: false
        };
        this.controls.enabled = false;
        this.controls.update();
        this.applyCursor(handle.cursor ?? 'grabbing');
        const startValue = this.valueAt(event.clientX, event.clientY, plane, handle);
        if (startValue !== null) this.callbacks.onEdit(handle, startValue, 'start');
    };

    private valueAt(clientX: number, clientY: number, plane: THREE.Plane, handle: StageDragHandle): number | null {
        const point = this.pointOnPlane(clientX, clientY, plane);
        if (!point) return null;
        const value = handle.toValue(point, this.params());
        if (!Number.isFinite(value)) return null;
        return quantizeParamValue(value, handle.bounds);
    }

    private onPointerMove = (event: PointerEvent): void => {
        if (this.disposed) return;
        const active = this.active;
        if (!active) {
            // 悬停只探测画布内的指针；不拖拽时不参与任何物理
            if (event.target !== this.canvas) return;
            const hit = this.pickAt(event.clientX, event.clientY);
            const handle = hit?.drag;
            const next = handle?.id ?? null;
            if (next !== this.hovered) {
                this.hovered = next;
                if (handle) {
                    const value = this.valueAt(event.clientX, event.clientY, this.planeFor(handle), handle);
                    this.callbacks.onHover({
                        label: handle.label?.(value ?? NaN) ?? `${handle.param}`,
                        cursor: handle.cursor ?? 'grab'
                    });
                    this.applyCursor(handle.cursor ?? 'grab');
                } else {
                    this.callbacks.onHover(null);
                    this.applyCursor(hit?.pick ? (hit.pick.cursor ?? 'pointer') : null);
                }
            }
            return;
        }
        if (event.pointerId !== active.pointerId) return;
        if (
            !active.moved &&
            Math.abs(event.clientX - active.startX) < DRAG_THRESHOLD_PX &&
            Math.abs(event.clientY - active.startY) < DRAG_THRESHOLD_PX
        ) {
            return;
        }
        active.moved = true;
        event.stopPropagation();
        // 拖动中按 id 重新解析手柄：参数变化后 rig 会给出新的闭包与平面
        const latest = this.drags.get(active.handle.id) ?? active.handle;
        const value = this.valueAt(event.clientX, event.clientY, active.plane, latest);
        if (value === null) return;
        this.callbacks.onEdit(latest, value, 'move');
    };

    private onPointerUp = (event: PointerEvent): void => {
        const active = this.active;
        if (!active) return;
        if (event.pointerId !== active.pointerId) return;
        this.active = null;
        this.controls.enabled = true;
        const latest = this.drags.get(active.handle.id) ?? active.handle;
        const value = this.valueAt(event.clientX, event.clientY, active.plane, latest);
        if (value !== null) this.callbacks.onEdit(latest, value, 'end');
        this.applyCursor(null);
        this.hovered = null;
        this.callbacks.onHover(null);
        this.controls.update();
    };

    private onPointerLeave = (): void => {
        if (this.active) return;
        if (this.hovered) {
            this.hovered = null;
            this.callbacks.onHover(null);
        }
        this.applyCursor(null);
    };
}
