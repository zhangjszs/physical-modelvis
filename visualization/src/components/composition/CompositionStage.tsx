import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { TrajectoryPoint3D, Vector3D } from 'physics-core';
import { SOURCE_DEFAULTS, useCompositionStore, type SourceKind } from '../../store/compositionStore';
import { makeSourceMesh, updateSourceMesh } from './sourceMeshes';
import { createFieldLineLayers, fieldArrowPlacements, fieldKindOf } from './fieldLines';
import type { FieldKind } from './fieldLineSeeds';
import {
    buildPickStack,
    decidePointerDownPick,
    resolvePick,
    movedPastThreshold,
    sourceDisplayName,
    PICK_LINE_THRESHOLD_M,
    type PickCandidate,
    type PickHitInput,
    type PickCycleState
} from './picking';
import { makeArrow, makeLine, disposeObject } from '../simulation3d/primitives';
import { applyShadowQuality } from '../simulation3d/shadowQuality';
import { physicsToWorld, worldToPhysics, snapToStep, snapVector } from '../../utils/compositionCoords';
import { syncStageTrajectoryResult } from './stageTrajectory';
import { alignDrop, sourceAt, sourcePosition, validateDrop } from './placement';

/**
 * CompositionStage — 组合实验台的 3D 交互舞台 (L4) + 场线渲染 (L5)。
 *
 * 沿用 3D 引擎的 build-once / mutate-via-refs / render-in-rAF 模式:
 * - 器材网格随 store 的 sources/selectedId/hoverId 对账 (增/删/原位更新)
 * - 轨迹线随 result 重建, 粒子小球在 rAF 里沿引擎轨迹循环播放
 * - 场线只依赖 sources, 订阅 fieldLineRevision 后按 100ms 节流重建,
 *   拖拽中实时跟手 (E/B 色系区分; 闭环 3 枚 / 开放线 1 枚方向箭头);
 *   密度档位 #93: 被拖动的场封顶 1× 保跟手, 松手恢复配置档 (2× 全量重追踪较贵)
 * - 指针交互 (#166 P0): 点击选中 (候选栈 + 同点循环 + 容器穿透), 按住拖动
 *   (4 px 阈值区分点击/拖拽 — 纯点击不移动不重仿真; 水平面投影 + 0.05m 网格吸附,
 *   拖拽平面高度取器材组原点, 不取命中子网格), 悬停 grab 光标 + 轻量高亮,
 *   选中态 = 自发光 + BoxHelper 包围盒 + DOM 名称徽标 (与器材列表行同步)。
 *   拖拽期间关闭 OrbitControls 并在舞台局部预览，松手一次写入器材位置并重仿真。
 */

/** 电场线 / 磁场线色系 (与轨迹蓝、器材色区分) */
const FIELD_LINE_COLORS: Record<FieldKind, number> = {
    electric: 0xf97316,
    magnetic: 0x7c3aed
};

/** 场线重建节流间隔 — 拖拽中约 10Hz 刷新, 兼顾跟手与算力 */
const FIELD_LINE_THROTTLE_MS = 100;
/** 方向箭头长度与箭头头部尺寸 (世界坐标) */
const FIELD_ARROW_LENGTH = 0.12;
const FIELD_ARROW_HEAD_LENGTH = 0.07;
const FIELD_ARROW_HEAD_WIDTH = 0.045;

/** 选中包围盒颜色 (高对比琥珀, 与场线/器材色区分) */
const SELECTION_BOX_COLOR = 0xf59e0b;

/** 按住的候选拖拽 — 4 px 阈值内视为纯点击 (S-5), 跨过后才真正拖动 */
interface PendingDrag {
    readonly id: string;
    readonly startX: number;
    readonly startY: number;
    readonly pointerId: number;
    readonly origin: Vector3D;
    readonly offset: THREE.Vector3;
    /** 同点重复点击暂不切换, 原地松手再循环到下一候选 (防止想拖动已选器材时先切走) */
    readonly cycleOnClick: boolean;
    /** 是否已跨过阈值进入真实拖拽 (只有真实拖拽松手才 commit) */
    started: boolean;
}

const SPEED_OPTIONS = [0.25, 0.5, 1, 1.5, 2] as const;

export interface CompositionStageControls {
    startPalette: (kind: SourceKind, event: PointerEvent) => void;
    consumePaletteClick: () => boolean;
    focusSource: (id: string) => void;
}

export function CompositionStage({
    controlsRef: externalControls
}: {
    controlsRef?: MutableRefObject<CompositionStageControls | null>;
}) {
    const localControls = useRef<CompositionStageControls | null>(null);
    const controlsRef = externalControls ?? localControls;
    const containerRef = useRef<HTMLDivElement | null>(null);

    const [isPlaying, setIsPlaying] = useState(true);
    const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
    const [currentTime, setCurrentTime] = useState(0);
    const [trajectoryDuration, setTrajectoryDuration] = useState(1);
    const [hasTrajectory, setHasTrajectory] = useState(false);

    const isPlayingRef = useRef(true);
    const playbackSpeedRef = useRef(1);
    const playheadRef = useRef(0);
    const dirtyRef = useRef(true);
    const jumpToTimeRef = useRef<(t: number) => void>(() => {});
    const onTimeUpdateRef = useRef<(t: number) => void>(setCurrentTime);
    onTimeUpdateRef.current = setCurrentTime;
    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        // --- 场景基座 ---
        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        container.appendChild(renderer.domElement);
        renderer.domElement.style.touchAction = 'none';

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0xf1f5f9);

        const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 100);
        camera.position.set(2.4, 1.7, 2.6);

        const controls = new OrbitControls(camera, renderer.domElement);
        controls.target.set(0, 0.3, 0);
        controls.enableDamping = true;
        controls.maxPolarAngle = Math.PI / 2 - 0.05;
        controls.addEventListener('change', () => {
            dirtyRef.current = true;
        });

        // 桌面环境: 8m×8m 台面 + 0.25m 网格 + 双灯
        const ground = new THREE.Mesh(
            new THREE.PlaneGeometry(8, 8),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.9, metalness: 0 })
        );
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        scene.add(ground);
        const grid = new THREE.GridHelper(8, 32, 0x94a3b8, 0xcbd5e1);
        grid.position.y = 0.002;
        (grid.material as THREE.Material).transparent = true;
        (grid.material as THREE.Material).opacity = 0.35;
        scene.add(grid);
        scene.add(new THREE.HemisphereLight(0xffffff, 0xdbeafe, 1.9));
        const key = new THREE.DirectionalLight(0xffffff, 2.4);
        key.position.set(-3, 6, 4);
        key.castShadow = true;
        // 阴影贴图自适应 (#95): 与 3D 舞台 (createEnvironment) 同策略 —— 设备能力分档,
        // 缺省 medium = M2.6 基线 1024² + radius=2
        applyShadowQuality(key);
        key.shadow.bias = -0.0005;
        scene.add(key);

        const sourcesGroup = new THREE.Group();
        scene.add(sourcesGroup);

        // 场线组 (L5)：电场、磁场图层独立替换和释放。
        const fieldLinesGroup = new THREE.Group();
        fieldLinesGroup.name = 'composition-field-lines';
        scene.add(fieldLinesGroup);

        // 拖拽状态提前声明 — rebuildFieldLines 需要它判断拖拽期密度封顶 (#93),
        // 初始重建发生在下方赋值之前, 不可放到拖拽段再声明 (TDZ)
        let pendingDrag: PendingDrag | null = null;
        let dragPreview: { position: Vector3D; valid: boolean } | null = null;

        const fieldGroups = { electric: new THREE.Group(), magnetic: new THREE.Group() };
        fieldGroups.electric.name = 'composition-electric-field-lines';
        fieldGroups.magnetic.name = 'composition-magnetic-field-lines';
        fieldLinesGroup.add(fieldGroups.electric, fieldGroups.magnetic);
        const updateFieldLines = createFieldLineLayers((kind, lines) => {
            const group = fieldGroups[kind];
            for (const child of [...group.children]) {
                group.remove(child);
                if (child instanceof THREE.ArrowHelper) {
                    // Three 的箭头共享几何；局部更新只释放该箭头的私有材质。
                    for (const material of [child.line.material, child.cone.material].flat()) material.dispose();
                } else {
                    disposeObject(child);
                }
            }
            const color = FIELD_LINE_COLORS[kind];
            for (const points of lines) {
                group.add(
                    makeLine(
                        points.map(p => new THREE.Vector3(p.x, p.y, p.z)),
                        color,
                        0.8
                    )
                );
                for (const placement of fieldArrowPlacements(points)) {
                    group.add(
                        makeArrow(
                            new THREE.Vector3(placement.direction.x, placement.direction.y, placement.direction.z),
                            new THREE.Vector3(placement.position.x, placement.position.y, placement.position.z),
                            FIELD_ARROW_LENGTH,
                            color,
                            FIELD_ARROW_HEAD_LENGTH,
                            FIELD_ARROW_HEAD_WIDTH
                        )
                    );
                }
            }
        });
        const rebuildFieldLines = () => {
            const { sources, showElectricFieldLines, showMagneticFieldLines, fieldLineDensity } =
                useCompositionStore.getState();
            const dragId = pendingDrag?.started ? pendingDrag.id : undefined;
            const dragged = sources.find(source => source.id === dragId);
            const sourceList = sources.map(p =>
                p === dragged && dragPreview ? sourceAt(p.source, dragPreview.position) : p.source
            );
            // #93：封顶只影响正在被拖动的场，松手后恢复原密度。
            if (
                updateFieldLines(
                    sourceList,
                    { electric: showElectricFieldLines, magnetic: showMagneticFieldLines },
                    fieldLineDensity,
                    dragged ? fieldKindOf(dragged.source) : undefined
                )
            )
                dirtyRef.current = true;
        };

        // 轨迹线 + 粒子小球 (有引擎结果时可见)
        const trajectoryLine = new THREE.Line(
            new THREE.BufferGeometry(),
            new THREE.LineBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.85 })
        );
        trajectoryLine.name = 'composition-particle-trajectory';
        trajectoryLine.visible = false;
        scene.add(trajectoryLine);
        const particleBall = new THREE.Mesh(
            new THREE.SphereGeometry(0.032, 24, 24),
            new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0ea5e9, emissiveIntensity: 0.55 })
        );
        particleBall.visible = false;
        scene.add(particleBall);

        // --- 对账: store sources/selectedId/hoverId → 网格增删改 + 选中包围盒 ---
        const meshes = new Map<string, THREE.Group>();

        // 选中包围盒 (S-7): BoxHelper 跟随器材, 深度测试关闭 → 被遮挡器材选中时轮廓仍可见 (A-3)
        let selectionBox: THREE.BoxHelper | null = null;
        let selectionBoxTarget: THREE.Object3D | null = null;
        const updateSelectionBox = () => {
            const { selectedId } = useCompositionStore.getState();
            const target = selectedId !== null ? (meshes.get(selectedId) ?? null) : null;
            if (target !== selectionBoxTarget) {
                if (selectionBox !== null) {
                    scene.remove(selectionBox);
                    selectionBox.geometry.dispose();
                    (selectionBox.material as THREE.Material).dispose();
                    selectionBox = null;
                }
                selectionBoxTarget = target;
                if (target !== null) {
                    selectionBox = new THREE.BoxHelper(target, SELECTION_BOX_COLOR);
                    const lineMat = selectionBox.material as THREE.LineBasicMaterial;
                    lineMat.depthTest = false;
                    selectionBox.renderOrder = 999;
                    scene.add(selectionBox);
                }
            }
            if (selectionBox !== null) selectionBox.update();
        };

        // 名称徽标 (S-7/S-8): DOM overlay, 每帧把选中器材原点投影到屏幕坐标 (build-once)
        const badge = document.createElement('div');
        badge.className = 'composition-selection-badge';
        badge.style.display = 'none';
        container.appendChild(badge);
        /** 最近一次点击循环的候选计数 (n/m), 供徽标显示「点电荷 #3 · 2/3」 */
        let lastPickCount: { id: string; index: number; total: number } | null = null;
        let pickCycle: PickCycleState | null = null;
        let prevSourceIdsKey = '';
        const badgeWorld = new THREE.Vector3();
        const updateSelectionBadge = () => {
            const { selectedId, sources } = useCompositionStore.getState();
            const mesh = selectedId !== null ? meshes.get(selectedId) : undefined;
            const placed = selectedId !== null ? (sources.find(p => p.id === selectedId) ?? null) : null;
            if (!mesh || !placed) {
                if (badge.style.display !== 'none') {
                    badge.style.display = 'none';
                    badge.textContent = '';
                }
                return;
            }
            mesh.getWorldPosition(badgeWorld);
            const projected = badgeWorld.clone().project(camera);
            if (projected.z < -1 || projected.z > 1) {
                badge.style.display = 'none';
                return;
            }
            const rect = renderer.domElement.getBoundingClientRect();
            const x = (projected.x * 0.5 + 0.5) * rect.width;
            const y = (-projected.y * 0.5 + 0.5) * rect.height;
            const cycleTag =
                lastPickCount !== null && lastPickCount.id === selectedId && lastPickCount.total > 1
                    ? ` · ${lastPickCount.index + 1}/${lastPickCount.total}`
                    : '';
            const text = `${sourceDisplayName(placed)}${cycleTag}`;
            if (badge.textContent !== text) badge.textContent = text;
            badge.style.display = 'block';
            badge.style.left = `${x}px`;
            badge.style.top = `${y}px`;
        };

        const reconcile = () => {
            const { sources, selectedId, hoverId } = useCompositionStore.getState();
            const sourceIdsKey = sources.map(p => p.id).join('\0');
            if (sourceIdsKey !== prevSourceIdsKey) {
                prevSourceIdsKey = sourceIdsKey;
                pickCycle = null;
                lastPickCount = null;
            }
            const alive = new Set<string>();
            for (const placed of sources) {
                alive.add(placed.id);
                const existing = meshes.get(placed.id);
                if (existing) {
                    updateSourceMesh(existing, placed, placed.id === selectedId, placed.id === hoverId);
                } else {
                    const mesh = makeSourceMesh(placed);
                    meshes.set(placed.id, mesh);
                    sourcesGroup.add(mesh);
                }
            }
            for (const [id, mesh] of meshes) {
                if (!alive.has(id)) {
                    sourcesGroup.remove(mesh);
                    mesh.traverse(child => {
                        const m = child as THREE.Mesh;
                        if ('geometry' in m && m.geometry) m.geometry.dispose();
                    });
                    meshes.delete(id);
                }
            }
            updateSelectionBox();
            dirtyRef.current = true;
        };
        reconcile();
        const unsubscribeStore = useCompositionStore.subscribe((state, prev) => {
            reconcile();
            if (
                state.sources.length === prev.sources.length + 1 &&
                state.selectedId &&
                !prev.sources.some(p => p.id === state.selectedId) &&
                typeof badge.animate === 'function' &&
                !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
            ) {
                badge.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 220 });
            }
        });

        // --- 轨迹重建 ---
        let trajectory: TrajectoryPoint3D[] = [];
        let trajectoryDurationLocal = 1;

        const updateParticleBall = (t: number) => {
            if (trajectory.length <= 1) return;
            const step = trajectoryDurationLocal / (trajectory.length - 1);
            const idx = Math.min(Math.floor(t / step), trajectory.length - 2);
            const frac = t / step - idx;
            const p0 = trajectory[idx]!;
            const p1 = trajectory[idx + 1]!;
            const w = physicsToWorld({
                x: p0.position.x + (p1.position.x - p0.position.x) * frac,
                y: p0.position.y + (p1.position.y - p0.position.y) * frac,
                z: p0.position.z + (p1.position.z - p0.position.z) * frac
            });
            particleBall.position.set(w.x, w.y, w.z);
        };

        jumpToTimeRef.current = (t: number) => {
            playheadRef.current = t;
            updateParticleBall(t);
            dirtyRef.current = true;
        };

        const rebuildTrajectory = () => {
            const { result } = useCompositionStore.getState();
            const synced = syncStageTrajectoryResult(result, {
                trajectoryLine,
                particleBall,
                isPlayingRef,
                playheadRef,
                dirtyRef,
                setTrajectoryDuration,
                setHasTrajectory,
                setIsPlaying,
                setCurrentTime
            });
            trajectory = synced.trajectory;
            trajectoryDurationLocal = synced.duration;
        };
        rebuildTrajectory();
        const unsubscribeResult = useCompositionStore.subscribe((state, prev) => {
            if (state.result !== prev.result) rebuildTrajectory();
        });

        // --- 场线重建 (订阅 fieldLineRevision + E/B 开关, 100ms 节流) ---
        let fieldLineTimer: number | null = null;
        let lastFieldLineBuild = 0;
        const scheduleFieldLines = () => {
            if (fieldLineTimer !== null) return; // 已有待执行, 不重复排
            const elapsed = performance.now() - lastFieldLineBuild;
            if (elapsed >= FIELD_LINE_THROTTLE_MS) {
                rebuildFieldLines();
                lastFieldLineBuild = performance.now();
            } else {
                fieldLineTimer = window.setTimeout(() => {
                    fieldLineTimer = null;
                    rebuildFieldLines();
                    lastFieldLineBuild = performance.now();
                }, FIELD_LINE_THROTTLE_MS - elapsed);
            }
        };
        rebuildFieldLines();
        const unsubscribeFieldLines = useCompositionStore.subscribe((state, prev) => {
            const toggled =
                state.showElectricFieldLines !== prev.showElectricFieldLines ||
                state.showMagneticFieldLines !== prev.showMagneticFieldLines ||
                state.fieldLineDensity !== prev.fieldLineDensity;
            const sourcesChanged = state.fieldLineRevision !== prev.fieldLineRevision;
            if (toggled) {
                // 开关是用户显式操作 — 立即重画 (取消在途节流)
                if (fieldLineTimer !== null) {
                    window.clearTimeout(fieldLineTimer);
                    fieldLineTimer = null;
                }
                rebuildFieldLines();
                lastFieldLineBuild = performance.now();
            } else if (sourcesChanged) {
                scheduleFieldLines();
            }
        });

        // --- 指针交互 (#166 P0): 点击选中(候选栈/同点循环/容器穿透) + 4 px 阈值拖拽 + hover ---
        const raycaster = new THREE.Raycaster();
        raycaster.params.Line.threshold = PICK_LINE_THRESHOLD_M;
        const pointer = new THREE.Vector2();
        const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        // (pendingDrag 与 pickCycle 声明已提前, 避免 TDZ)

        const setPointerNdcFromClient = (clientX: number, clientY: number) => {
            const rect = renderer.domElement.getBoundingClientRect();
            pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
            pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        };
        const setPointerNdc = (event: PointerEvent) => setPointerNdcFromClient(event.clientX, event.clientY);

        const findSourceId = (hit: THREE.Object3D): string | null => {
            let node: THREE.Object3D | null = hit;
            while (node) {
                if (typeof node.userData.sourceId === 'string') return node.userData.sourceId;
                node = node.parent;
            }
            return null;
        };

        /** 命中对象沿父链解析拾取角色: zone-volume = 匀强磁场区盒面 (容器, 候选栈降权) */
        const findPickRole = (hit: THREE.Object3D): 'source' | 'zone-volume' => {
            let node: THREE.Object3D | null = hit;
            while (node) {
                if (node.userData.pickRole === 'zone-volume') return 'zone-volume';
                node = node.parent;
            }
            return 'source';
        };

        const toPickHits = (hits: THREE.Intersection[]): PickHitInput[] =>
            hits.map(h => ({
                sourceId: findSourceId(h.object),
                pickRole: findPickRole(h.object),
                distance: h.distance
            }));

        const raycastPickStack = (): PickCandidate[] => {
            const hits = raycaster.intersectObjects(sourcesGroup.children, true);
            return buildPickStack(toPickHits(hits), useCompositionStore.getState().sources);
        };

        const sourceAtScreenPoint = (event: PointerEvent): PickCandidate[] => {
            const stack = raycastPickStack();
            if (stack.length) return stack;
            const tolerance = event.pointerType === 'touch' ? 24 : 12;
            const rect = renderer.domElement.getBoundingClientRect();
            const sources = useCompositionStore.getState().sources;
            let nearest: PickCandidate | undefined;
            sources.forEach((placed, insertionIndex) => {
                const mesh = meshes.get(placed.id);
                if (!mesh) return;
                const p = mesh.position.clone().project(camera);
                const distance = Math.hypot(
                    rect.left + ((p.x + 1) * rect.width) / 2 - event.clientX,
                    rect.top + ((1 - p.y) * rect.height) / 2 - event.clientY
                );
                if (p.z >= -1 && p.z <= 1 && distance <= tolerance && (!nearest || distance < nearest.distance)) {
                    nearest = { id: placed.id, kind: placed.source.kind, insertionIndex, isContainer: false, distance };
                }
            });
            return nearest ? [nearest] : [];
        };
        const placementHint = document.createElement('div');
        placementHint.className = 'composition-placement-hint';
        placementHint.setAttribute('role', 'status');
        placementHint.hidden = true;
        container.append(placementHint);
        const showPlacementHint = (text: string, level: string) => {
            if (placementHint.textContent !== text) placementHint.textContent = text;
            placementHint.dataset.level = level;
            placementHint.hidden = false;
        };
        const pickMenu = document.createElement('div');
        pickMenu.className = 'composition-pick-menu';
        pickMenu.setAttribute('role', 'group');
        pickMenu.setAttribute('aria-label', '重叠器材');
        pickMenu.hidden = true;
        container.append(pickMenu);
        const closeMenu = () => {
            pickMenu.hidden = true;
            pickMenu.replaceChildren();
        };
        const openMenu = (event: PointerEvent, stack: PickCandidate[]) => {
            if (stack.length < 2) return;
            const rect = container.getBoundingClientRect();
            pickMenu.style.left = `${Math.max(0, Math.min(event.clientX - rect.left, rect.width - 160))}px`;
            pickMenu.style.top = `${Math.max(0, Math.min(event.clientY - rect.top, rect.height - 120))}px`;
            const sources = useCompositionStore.getState().sources;
            pickMenu.replaceChildren();
            for (const item of stack) {
                const source = sources.find(p => p.id === item.id);
                if (!source) continue;
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'btn btn-sm';
                button.textContent = sourceDisplayName(source);
                button.addEventListener('click', () => {
                    useCompositionStore.getState().select(item.id);
                    closeMenu();
                });
                pickMenu.append(button);
            }
            pickMenu.hidden = false;
            pickMenu.querySelector('button')?.focus();
        };

        let longPress: number | undefined;
        const clearHold = () => {
            if (longPress !== undefined) window.clearTimeout(longPress);
            longPress = undefined;
        };
        const onPointerDown = (event: PointerEvent) => {
            // 只响应主键/触摸: 右键平移、滚轮缩放留给 OrbitControls (提示文案 §4.3.6)
            if (event.button !== 0 || pendingDrag) return;
            closeMenu();
            setPointerNdc(event);
            raycaster.setFromCamera(pointer, camera);
            const stack = sourceAtScreenPoint(event);
            if (event.altKey && stack.length > 1) {
                openMenu(event, stack);
                return;
            }
            const decision = decidePointerDownPick(
                stack,
                { x: event.clientX, y: event.clientY },
                pickCycle,
                useCompositionStore.getState().selectedId
            );
            if (decision.action === 'clear') {
                useCompositionStore.getState().select(null);
                pickCycle = null;
                lastPickCount = null;
                return;
            }
            let activeId: string;
            let cycleOnClick = false;
            if (decision.action === 'defer-cycle') {
                activeId = decision.activeId;
                cycleOnClick = true;
            } else {
                activeId = decision.picked.id;
                useCompositionStore.getState().select(activeId);
                pickCycle = decision.cycle;
                lastPickCount = { id: activeId, index: decision.cycle.index, total: stack.length };
            }
            // 拖拽平面高度取器材组原点 (A-5): 命中子网格 (磁铁半段/盒箭头) 带局部偏移, 会造成首帧高度跳变
            const mesh = meshes.get(activeId);
            const placed = useCompositionStore.getState().sources.find(p => p.id === activeId);
            if (!mesh || !placed) return;
            const planeY = mesh.position.y;
            dragPlane.constant = -planeY;
            const start = raycaster.ray.intersectPlane(dragPlane, new THREE.Vector3());
            pendingDrag = {
                id: activeId,
                startX: event.clientX,
                startY: event.clientY,
                pointerId: event.pointerId,
                origin: sourcePosition(placed.source),
                offset: start ? mesh.position.clone().sub(start) : new THREE.Vector3(),
                cycleOnClick,
                started: false
            };
            // 命中器材即抢占本轮指针 (纯点击也短暂禁 OrbitControls, 松手恢复);
            // 空白处不抢占 → 左键旋转视角
            controls.enabled = false;
            renderer.domElement.setPointerCapture(event.pointerId);
            if (event.pointerType === 'touch' && stack.length > 1) {
                longPress = window.setTimeout(() => {
                    pendingDrag = null;
                    controls.enabled = true;
                    if (renderer.domElement.hasPointerCapture(event.pointerId))
                        renderer.domElement.releasePointerCapture(event.pointerId);
                    openMenu(event, stack);
                }, 500);
            }
        };

        // hover 反馈 (S-6): rAF 合并每帧最多一次射线检测; 不与拖拽同时跑 (§6.3)
        let hoverRaf = 0;
        let hoverPointerEvent: PointerEvent | null = null;
        const scheduleHover = (event: PointerEvent) => {
            hoverPointerEvent = event;
            if (hoverRaf !== 0) return;
            hoverRaf = requestAnimationFrame(() => {
                hoverRaf = 0;
                const ev = hoverPointerEvent;
                if (ev === null || pendingDrag !== null) return;
                setPointerNdc(ev);
                raycaster.setFromCamera(pointer, camera);
                const stack = raycastPickStack();
                const topId = stack.length > 0 ? stack[0]!.id : null;
                if (topId !== useCompositionStore.getState().hoverId) {
                    useCompositionStore.getState().setHover(topId);
                    renderer.domElement.style.cursor = topId !== null ? 'grab' : '';
                }
            });
        };

        const onPointerLeave = () => {
            hoverPointerEvent = null;
            if (useCompositionStore.getState().hoverId !== null) {
                useCompositionStore.getState().setHover(null);
                renderer.domElement.style.cursor = '';
            }
        };

        const inCanvas = (event: PointerEvent) => {
            const rect = renderer.domElement.getBoundingClientRect();
            return (
                event.clientX >= rect.left &&
                event.clientX < rect.right &&
                event.clientY >= rect.top &&
                event.clientY < rect.bottom
            );
        };
        const guides = (['x', 'y'] as const).map(axis => ({
            axis,
            line: makeLine([new THREE.Vector3(), new THREE.Vector3()], 0x0284c7, 0.8)
        }));
        for (const { line } of guides) {
            line.visible = false;
            scene.add(line);
        }
        const updateGuides = (position: Vector3D, references: ReturnType<typeof alignDrop>['guides']) => {
            for (const { axis, line } of guides) {
                const guide = references.find(ref => ref.axis === axis);
                line.visible = Boolean(guide);
                if (!guide) continue;
                const p1 =
                    axis === 'x'
                        ? { ...position, x: guide.coordinate, y: position.y - 0.45 }
                        : { ...position, x: position.x - 0.45, y: guide.coordinate };
                const p2 = axis === 'x' ? { ...p1, y: position.y + 0.45 } : { ...p1, x: position.x + 0.45 };
                const a = physicsToWorld(p1),
                    b = physicsToWorld(p2);
                const attribute = line.geometry.getAttribute('position');
                attribute.setXYZ(0, a.x, a.y, a.z);
                attribute.setXYZ(1, b.x, b.y, b.z);
                attribute.needsUpdate = true;
                line.geometry.computeBoundingSphere();
            }
        };
        const hideGuides = () =>
            guides.forEach(({ line }) => {
                line.visible = false;
            });
        const onPointerMove = (event: PointerEvent) => {
            if (pendingDrag !== null) {
                if (pendingDrag.pointerId !== event.pointerId) return;
                if (!pendingDrag.started) {
                    // 4 px 阈值内视为纯点击: 不移动、不重仿真 (S-5 / A-4)
                    if (
                        !movedPastThreshold(
                            { x: pendingDrag.startX, y: pendingDrag.startY },
                            { x: event.clientX, y: event.clientY }
                        )
                    ) {
                        return;
                    }
                    pendingDrag.started = true;
                    clearHold();
                }
                if (!inCanvas(event)) {
                    dragPreview = null;
                    hideGuides();
                    const original = physicsToWorld(pendingDrag.origin);
                    meshes.get(pendingDrag.id)?.position.set(original.x, original.y, original.z);
                    showPlacementHint('松手取消：已离开舞台', 'invalid');
                    scheduleFieldLines();
                    dirtyRef.current = true;
                    return;
                }
                const placed = useCompositionStore.getState().sources.find(p => p.id === pendingDrag?.id);
                if (!placed) return;
                setPointerNdc(event);
                raycaster.setFromCamera(pointer, camera);
                const hitPoint = new THREE.Vector3();
                if (!raycaster.ray.intersectPlane(dragPlane, hitPoint)) {
                    dragPreview = null;
                    return;
                }
                const planar = worldToPhysics(hitPoint.add(pendingDrag.offset));
                const origin = physicsToWorld(pendingDrag.origin);
                const cameraDistance = camera.position.distanceTo(new THREE.Vector3(origin.x, origin.y, origin.z));
                const metersPerPixel =
                    (2 * cameraDistance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) /
                    Math.max(1, renderer.domElement.clientHeight);
                const physics = event.shiftKey
                    ? {
                          ...pendingDrag.origin,
                          z: Math.max(0, pendingDrag.origin.z + (pendingDrag.startY - event.clientY) * metersPerPixel)
                      }
                    : planar;
                const otherSources = useCompositionStore
                    .getState()
                    .sources.filter(p => p.id !== placed.id)
                    .map(p => p.source);
                const plan = event.shiftKey
                    ? {
                          drop: validateDrop(
                              sourceAt(placed.source, { ...physics, z: snapToStep(physics.z) }),
                              otherSources
                          ),
                          guides: []
                      }
                    : alignDrop(sourceAt(placed.source, snapVector(physics)), otherSources);
                const candidate = plan.drop;
                updateGuides(candidate.position, plan.guides);
                const previous = dragPreview?.position;
                dragPreview = { position: candidate.position, valid: candidate.level !== 'invalid' };
                const mesh = meshes.get(placed.id);
                const point = physicsToWorld(candidate.position);
                mesh?.position.set(point.x, point.y, point.z);
                showPlacementHint(candidate.reason, candidate.level);
                if (
                    !previous ||
                    previous.x !== candidate.position.x ||
                    previous.y !== candidate.position.y ||
                    previous.z !== candidate.position.z
                )
                    scheduleFieldLines();
                dirtyRef.current = true;
            } else {
                scheduleHover(event);
            }
        };

        const onPointerUp = (event: PointerEvent) => {
            if (pendingDrag?.pointerId !== event.pointerId) return;
            clearHold();
            const pending = pendingDrag;
            // Raycast on release too: pointer capture can deliver the final event outside the stage.
            if (pending.started) onPointerMove(event);
            const preview = dragPreview;
            dragPreview = null;
            hideGuides();
            placementHint.hidden = true;
            const wasDrag = pending?.started ?? false;
            pendingDrag = null;
            controls.enabled = true;
            // 只有跨过阈值的真实拖拽才 commit 重仿真; 纯点击不触发 (A-4)
            if (wasDrag) {
                pickCycle = null;
                lastPickCount = null;
                const before = physicsToWorld(pending.origin);
                meshes.get(pending.id)?.position.set(before.x, before.y, before.z);
                if (preview?.valid) useCompositionStore.getState().placeSource(pending.id, preview.position);
                scheduleFieldLines();
                // 拖拽期间密度封顶 1× 时, 松手立即全量重建恢复配置档位 (#93)
                if (useCompositionStore.getState().fieldLineDensity > 1) {
                    if (fieldLineTimer !== null) {
                        window.clearTimeout(fieldLineTimer);
                        fieldLineTimer = null;
                    }
                    rebuildFieldLines();
                    lastFieldLineBuild = performance.now();
                }
            } else if (pending?.cycleOnClick) {
                setPointerNdcFromClient(pending.startX, pending.startY);
                raycaster.setFromCamera(pointer, camera);
                const stack = raycastPickStack();
                const resolution = resolvePick(
                    stack,
                    { x: pending.startX, y: pending.startY },
                    pickCycle,
                    useCompositionStore.getState().selectedId
                );
                if (resolution.picked !== null) {
                    useCompositionStore.getState().select(resolution.picked.id);
                    pickCycle = resolution.cycle;
                    lastPickCount = resolution.cycle
                        ? { id: resolution.picked.id, index: resolution.cycle.index, total: stack.length }
                        : null;
                } else {
                    pickCycle = null;
                    lastPickCount = null;
                }
            }
            if (renderer.domElement.hasPointerCapture(event.pointerId)) {
                renderer.domElement.releasePointerCapture(event.pointerId);
            }
            dirtyRef.current = true;
        };

        let palette: { kind: SourceKind; event: PointerEvent; started: boolean } | null = null;
        let cancelPaletteClick = false;
        let ghost: THREE.Group | null = null;
        const palettePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0));
        const tint = (color: number) => {
            ghost?.traverse(child => {
                if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial)
                    child.material.color.setHex(color);
            });
        };
        const clearGhost = () => {
            if (ghost) {
                scene.remove(ghost);
                disposeObject(ghost);
                ghost = null;
            }
            hideGuides();
            placementHint.hidden = true;
            dirtyRef.current = true;
        };
        const finishPalette = () => {
            if (!palette) return;
            cancelPaletteClick = palette.started;
            palette = null;
            controls.enabled = true;
            clearGhost();
        };
        const palettePreview = (event: PointerEvent) => {
            if (!palette) return null;
            if (!inCanvas(event)) {
                if (ghost) ghost.visible = false;
                hideGuides();
                placementHint.hidden = true;
                return null;
            }
            const { source, height } = SOURCE_DEFAULTS[palette.kind];
            palettePlane.constant = -height;
            setPointerNdc(event);
            raycaster.setFromCamera(pointer, camera);
            const hit = raycaster.ray.intersectPlane(palettePlane, new THREE.Vector3());
            if (!hit) return null;
            const p = snapVector(worldToPhysics(hit));
            const { drop, guides: references } = alignDrop(
                sourceAt(source, p),
                useCompositionStore.getState().sources.map(item => item.source)
            );
            updateGuides(drop.position, references);
            if (!ghost) {
                ghost = makeSourceMesh({ id: 'placement-ghost', source });
                ghost.traverse(child => {
                    if (!(child instanceof THREE.Mesh)) return;
                    const materials = Array.isArray(child.material) ? child.material : [child.material];
                    materials.forEach(m => m.dispose());
                    child.material = new THREE.MeshBasicMaterial({
                        transparent: true,
                        opacity: 0.55,
                        depthWrite: false
                    });
                    child.castShadow = false;
                    child.receiveShadow = false;
                });
                scene.add(ghost);
            }
            ghost.visible = true;
            const w = physicsToWorld(drop.position);
            ghost.position.set(w.x, w.y, w.z);
            tint(drop.level === 'valid' ? 0x16a34a : drop.level === 'warning' ? 0xeab308 : 0xdc2626);
            showPlacementHint(drop.reason, drop.level);
            dirtyRef.current = true;
            return drop;
        };
        const paletteMove = (event: PointerEvent) => {
            if (!palette || event.pointerId !== palette.event.pointerId) return;
            if (!palette.started) {
                if (
                    !movedPastThreshold(
                        { x: palette.event.clientX, y: palette.event.clientY },
                        { x: event.clientX, y: event.clientY }
                    )
                )
                    return;
                palette.started = true;
                controls.enabled = false;
            }
            palettePreview(event);
        };
        const paletteUp = (event: PointerEvent) => {
            if (!palette || event.pointerId !== palette.event.pointerId) return;
            const kind = palette.kind;
            const drop = palette.started ? palettePreview(event) : null;
            finishPalette();
            if (drop && drop.level !== 'invalid') useCompositionStore.getState().addSource(kind, drop.position);
        };
        const cancelDrag = () => {
            const pending = pendingDrag;
            if (!pending) return;
            pendingDrag = null;
            dragPreview = null;
            hideGuides();
            clearHold();
            controls.enabled = true;
            placementHint.hidden = true;
            const p = physicsToWorld(pending.origin);
            meshes.get(pending.id)?.position.set(p.x, p.y, p.z);
            if (renderer.domElement.hasPointerCapture(pending.pointerId))
                renderer.domElement.releasePointerCapture(pending.pointerId);
            scheduleFieldLines();
            dirtyRef.current = true;
        };
        const cancelInteraction = () => {
            finishPalette();
            cancelDrag();
            closeMenu();
        };
        const cancelWithEsc = (event: KeyboardEvent) => {
            if (event.key === 'Escape') cancelInteraction();
        };
        const contextCancel = (event: MouseEvent) => {
            if (palette?.started) {
                event.preventDefault();
                finishPalette();
            }
        };
        const focusTarget = new THREE.Vector3();
        let focusing = false;
        const loseDragCapture = (event: PointerEvent) => {
            if (pendingDrag?.pointerId === event.pointerId) cancelDrag();
        };
        controlsRef.current = {
            startPalette(kind, event) {
                if (event.button !== 0 || !event.isPrimary || pendingDrag) return;
                cancelPaletteClick = false;
                palette = { kind, event, started: false };
            },
            consumePaletteClick() {
                const value = cancelPaletteClick;
                cancelPaletteClick = false;
                return value;
            },
            focusSource(id) {
                const mesh = meshes.get(id);
                if (!mesh) return;
                focusTarget.copy(mesh.position);
                focusing = true;
                dirtyRef.current = true;
            }
        };
        window.addEventListener('pointermove', paletteMove);
        window.addEventListener('pointerup', paletteUp);
        window.addEventListener('pointercancel', cancelInteraction);
        window.addEventListener('blur', cancelInteraction);
        window.addEventListener('keydown', cancelWithEsc);
        renderer.domElement.addEventListener('contextmenu', contextCancel);
        renderer.domElement.addEventListener('lostpointercapture', loseDragCapture);
        renderer.domElement.addEventListener('pointerdown', onPointerDown);
        renderer.domElement.addEventListener('pointermove', onPointerMove);
        renderer.domElement.addEventListener('pointerup', onPointerUp);
        renderer.domElement.addEventListener('pointerleave', onPointerLeave);

        // --- 尺寸自适应 ---
        const resize = () => {
            const w = container.clientWidth;
            const h = container.clientHeight;
            if (w === 0 || h === 0) return;
            renderer.setSize(w, h);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            dirtyRef.current = true;
        };
        resize();
        const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
        if (observer) observer.observe(container);

        // --- 渲染循环: 轨迹回放 (支持暂停/倍速/跳帧 + 按需渲染 #79/#100) ---
        let lastTs = performance.now();
        let lastUiUpdateTs = 0;
        let raf = 0;
        const tick = (ts: number) => {
            const dt = Math.min((ts - lastTs) / 1000, 0.05);
            lastTs = ts;
            if (focusing) {
                const delta = focusTarget.clone().sub(controls.target);
                if (delta.lengthSq() < 1e-6) {
                    focusing = false;
                } else {
                    delta.multiplyScalar(1 - Math.exp(-dt * 12));
                    camera.position.add(delta);
                    controls.target.add(delta);
                    dirtyRef.current = true;
                }
            }
            controls.update();

            // 选中反馈跟随 (相机转动/拖拽移动时): 包围盒 + 名称徽标 (成本一次 AABB + 一次投影)
            updateSelectionBox();
            updateSelectionBadge();

            const playing = isPlayingRef.current;
            const hasTraj = trajectory.length > 1;

            if (playing && hasTraj) {
                playheadRef.current = (playheadRef.current + dt * playbackSpeedRef.current) % trajectoryDurationLocal;
                updateParticleBall(playheadRef.current);
                renderer.render(scene, camera);

                // 节流更新 UI 滑块与时间（~16Hz），避免 60fps 频繁触发 React 重渲染
                if (ts - lastUiUpdateTs > 60) {
                    lastUiUpdateTs = ts;
                    onTimeUpdateRef.current(playheadRef.current);
                }
            } else if (dirtyRef.current) {
                dirtyRef.current = false;
                if (hasTraj) {
                    updateParticleBall(playheadRef.current);
                }
                renderer.render(scene, camera);
            }

            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        // --- 清理 ---
        return () => {
            cancelAnimationFrame(raf);
            if (hoverRaf !== 0) cancelAnimationFrame(hoverRaf);
            if (fieldLineTimer !== null) window.clearTimeout(fieldLineTimer);
            if (observer) observer.disconnect();
            unsubscribeStore();
            unsubscribeResult();
            unsubscribeFieldLines();
            window.removeEventListener('pointermove', paletteMove);
            window.removeEventListener('pointerup', paletteUp);
            window.removeEventListener('pointercancel', cancelInteraction);
            window.removeEventListener('blur', cancelInteraction);
            window.removeEventListener('keydown', cancelWithEsc);
            renderer.domElement.removeEventListener('contextmenu', contextCancel);
            renderer.domElement.removeEventListener('lostpointercapture', loseDragCapture);
            clearHold();
            clearGhost();
            for (const { line } of guides) {
                scene.remove(line);
                disposeObject(line);
            }
            placementHint.remove();
            pickMenu.remove();
            controlsRef.current = null;
            renderer.domElement.removeEventListener('pointerdown', onPointerDown);
            renderer.domElement.removeEventListener('pointermove', onPointerMove);
            renderer.domElement.removeEventListener('pointerup', onPointerUp);
            renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
            badge.remove();
            if (selectionBox !== null) {
                scene.remove(selectionBox);
                selectionBox.geometry.dispose();
                (selectionBox.material as THREE.Material).dispose();
            }
            controls.dispose();
            scene.traverse(child => {
                const m = child as THREE.Mesh;
                if ('geometry' in m && m.geometry) m.geometry.dispose();
            });
            renderer.dispose();
            renderer.domElement.remove();
        };
    }, [controlsRef]);

    const togglePlay = () => {
        setIsPlaying(prev => {
            const next = !prev;
            isPlayingRef.current = next;
            dirtyRef.current = true;
            return next;
        });
    };

    const handleSpeedChange = (speed: number) => {
        setPlaybackSpeed(speed);
        playbackSpeedRef.current = speed;
    };

    const handleScrub = (t: number) => {
        playheadRef.current = t;
        setCurrentTime(t);
        jumpToTimeRef.current(t);
    };

    const handleRewind = () => {
        playheadRef.current = 0;
        setCurrentTime(0);
        jumpToTimeRef.current(0);
    };

    // 键盘快捷键（空格 = 播放/暂停，Delete = 删除选中；不吞输入框焦点）
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            if (target && typeof target.tagName === 'string') {
                const tag = target.tagName.toLowerCase();
                if (target.isContentEditable || tag === 'input' || tag === 'textarea' || tag === 'select') {
                    return;
                }
            }

            if (e.defaultPrevented) return;
            if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                if (e.shiftKey) useCompositionStore.getState().redo();
                else useCompositionStore.getState().undo();
            } else if (!e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'f') {
                const { selectedId } = useCompositionStore.getState();
                if (selectedId) controlsRef.current?.focusSource(selectedId);
            } else if (e.code === 'Space' || e.key === ' ') {
                e.preventDefault();
                if ((useCompositionStore.getState().result?.trajectory.length ?? 0) > 1) {
                    togglePlay();
                }
            } else if (e.code === 'Delete' || e.key === 'Delete') {
                const { selectedId, removeSource } = useCompositionStore.getState();
                if (selectedId) {
                    e.preventDefault();
                    removeSource(selectedId);
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [controlsRef]);

    return (
        <div className="composition-stage" style={{ width: '100%', height: '100%', position: 'relative' }}>
            <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
            <div className="composition-playback-overlay" onPointerDown={e => e.stopPropagation()}>
                <div className="playback-controls">
                    <div className="playback-buttons">
                        <button
                            type="button"
                            onClick={handleRewind}
                            className="btn btn-icon"
                            title="重置到起点"
                            disabled={!hasTrajectory}
                            aria-label="重置到起点"
                        >
                            ⏮
                        </button>
                        <button
                            type="button"
                            onClick={togglePlay}
                            className={`btn btn-icon btn-primary${isPlaying ? ' active' : ''}`}
                            title={isPlaying ? '暂停 (空格)' : '播放 (空格)'}
                            disabled={!hasTrajectory}
                            aria-label={isPlaying ? '暂停 (空格)' : '播放 (空格)'}
                        >
                            {isPlaying ? '⏸' : '▶'}
                        </button>
                    </div>

                    <div className="playback-timeline">
                        <span className="time-label">{currentTime.toFixed(2)}s</span>
                        <input
                            type="range"
                            min={0}
                            max={trajectoryDuration || 1}
                            step={0.001}
                            value={currentTime}
                            onChange={e => handleScrub(parseFloat(e.target.value))}
                            className="timeline-slider"
                            disabled={!hasTrajectory}
                            aria-label="轨迹回放进度"
                        />
                        <span className="time-label">{trajectoryDuration.toFixed(2)}s</span>
                    </div>

                    <div className="playback-speed">
                        <span className="speed-label">回放倍速</span>
                        {SPEED_OPTIONS.map(s => (
                            <button
                                key={s}
                                type="button"
                                className={`btn btn-sm${playbackSpeed === s ? ' active' : ''}`}
                                onClick={() => handleSpeedChange(s)}
                                title={`${s}倍速`}
                            >
                                {s}x
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
