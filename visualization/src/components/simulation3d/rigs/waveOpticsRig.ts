/**
 * 波动光学与水波衍射 3D 实验 Rig
 * 覆盖：
 * 1. interference (双缝干涉)：相干光源 + 双缝板 + 接收屏等间距明暗相间条纹 (Δx = L/d · λ)
 * 2. single-slit (单缝衍射)：中央极宽极亮、两侧迅速衰减变窄的衍射条纹
 * 3. diffraction-grating (衍射光栅)：锐利极窄的主极大明线光谱
 * 4. water-diffraction (水波槽衍射与干涉)：浅水水波槽 + 振动驱动头 + 障碍物狭缝 + 扩散圆形水波
 * 5. sound-interference (双声源相干叠加)：双相干扬声器 + 干涉极大极小声场节点
 * 6. thin-film (薄膜干涉)：独立的薄膜反射光路与膜厚扫描
 */
import * as THREE from 'three';
import { chartsOf } from 'physics-core';
import { interpSeries } from '../../../rendering/renderingUtils';
import type { SceneRig } from '../EquipmentStage';
import {
    makeBox,
    makeCylinder,
    makeLabelSprite,
    makeLine,
    makeTextPanelSprite,
    makeTextSprite,
    updateTextSprite
} from '../primitives';
import { num, setLabel, STAGE_CENTER_X } from './params';

const WORLD_SCALE = 0.16;
const INTERFERENCE_SLIT_Y = 0.065;
const INTERFERENCE_HALF_SCREEN = 0.39;
const INTERFERENCE_HALF_WINDOW_ORDERS = 2.5;

/** 波动光学示意光束的波段颜色。 */
function visibleLightColor(wavelength: number): number {
    if (wavelength < 450) return 0x8b5cf6;
    if (wavelength < 490) return 0x3b82f6;
    if (wavelength < 560) return 0x22c55e;
    if (wavelength < 590) return 0xeab308;
    return 0xef4444;
}

interface WaveOpticsHandles {
    rootGroup: THREE.Group;
    bench: THREE.Mesh;
    sourceHousing: THREE.Mesh;
    slitPlate: THREE.Group;
    genericSlit: THREE.Group;
    doubleSlit: THREE.Group;
    incidentRays: THREE.Line[];
    /** 单缝前透明薄片示意 (#181 interference 专用，默认隐藏) */
    filmSlab: THREE.Mesh;
    screenBoard: THREE.Mesh;
    fringeGroup: THREE.Group;
    rayLines: THREE.Line[];
    statusLabel: THREE.Sprite;
    formulaLabel: THREE.Sprite;
    wavelength: number;
    slitWidth: number;
    distance: number;
    sceneType: string;
    /** 双缝单缝加薄片状态快照 (供 2D/3D 同源校验) */
    interferenceState?: {
        deltaYmm: number;
        fringeShiftMm: number;
        filmShiftOrders: number;
        hasFilm: boolean;
        shiftY: number;
    };
    /** 光栅衍射状态快照 (供 #202/#188 同源校验) */
    gratingState?: {
        dUm: number;
        aUm: number;
        lambdaNm: number;
        visibleMaxOrder: number;
        firstOrderAngleDeg: number | null;
        dispersionMradPerNm: number | null;
        hasFirstOrder: boolean;
    };
    /** 单缝衍射状态快照 (供 #202 控件联动校验) */
    singleSlitState?: {
        aMm: number;
        lambdaNm: number;
        screenDistM: number;
        centralWidthMm: number;
        x1mm: number;
    };
}

export const waveOpticsRig: SceneRig = {
    worldScale: WORLD_SCALE,
    clampToGround: true,

    buildEquipment(scene, params, result) {
        const group = new THREE.Group();

        // 1. 精密铸铁光学导轨滑床 (长 3.6m, 宽 0.4m)
        const bench = makeBox(3.6, 0.08, 0.45, 0x1e293b, 0.4, 0.5);
        bench.position.set(0, 0.04, 0);
        bench.receiveShadow = true;
        group.add(bench);

        // 导轨中央滑轨
        const trackSlot = makeBox(3.5, 0.015, 0.08, 0x0f172a, 0.6, 0.2);
        trackSlot.position.set(0, 0.082, 0);
        group.add(trackSlot);

        // 2. 光源/激振源滑座 (左侧 x = -1.4)
        const sourceCarrier = makeBox(0.3, 0.06, 0.25, 0x334155, 0.4, 0.6);
        sourceCarrier.position.set(-1.4, 0.11, 0);
        group.add(sourceCarrier);

        const sourceHousing = makeCylinder(0.06, 0.3, 0xd97706, 0.3, 0.85);
        sourceHousing.rotation.z = Math.PI / 2;
        sourceHousing.position.set(-1.4, 0.55, 0);
        sourceHousing.castShadow = true;
        group.add(sourceHousing);

        const sourceStand = makeCylinder(0.018, 0.42, 0xd1d5db, 0.2, 0.8);
        sourceStand.position.set(-1.4, 0.32, 0);
        group.add(sourceStand);

        // 3. 缝板/光栅/水波障碍物滑座 (中间 x = -0.3)
        const slitCarrier = makeBox(0.25, 0.06, 0.25, 0x334155, 0.4, 0.6);
        slitCarrier.position.set(-0.3, 0.11, 0);
        group.add(slitCarrier);

        const slitStand = makeCylinder(0.018, 0.42, 0xd1d5db, 0.2, 0.8);
        slitStand.position.set(-0.3, 0.32, 0);
        group.add(slitStand);

        const slitPlate = new THREE.Group();
        slitPlate.position.set(-0.3, 0.55, 0);

        const genericSlit = new THREE.Group();
        const plateFrame = makeBox(0.02, 0.32, 0.32, 0x0f172a, 0.5, 0.2);
        genericSlit.add(plateFrame);
        for (const z of [-0.06, 0.06]) {
            const slitEdge = makeBox(0.022, 0.22, 0.1, 0x1e293b, 0.3, 0.1);
            slitEdge.position.z = z;
            genericSlit.add(slitEdge);
        }
        slitPlate.add(genericSlit);

        // 两个沿 y 轴分隔的实际透光开口，与屏上的条纹位移轴一致。
        const doubleSlit = new THREE.Group();
        const apertureHalfHeight = 0.012;
        const innerEdge = INTERFERENCE_SLIT_Y - apertureHalfHeight;
        const outerEdge = INTERFERENCE_SLIT_Y + apertureHalfHeight;
        for (const [minY, maxY] of [
            [-0.16, -outerEdge],
            [-innerEdge, innerEdge],
            [outerEdge, 0.16]
        ] as const) {
            const strip = makeBox(0.02, maxY - minY, 0.32, 0x0f172a, 0.5, 0.2);
            strip.position.y = (minY + maxY) / 2;
            doubleSlit.add(strip);
        }
        doubleSlit.visible = false;
        slitPlate.add(doubleSlit);

        const source = new THREE.Vector3(-1.25, 0.55, 0);
        const incidentRays = [-1, 1].map(sign => {
            const target = new THREE.Vector3(-0.31, 0.55 + sign * INTERFERENCE_SLIT_Y, 0);
            const ray = makeLine([source, target], 0xef4444, 0.65);
            ray.visible = false;
            group.add(ray);
            return ray;
        });

        // 只在上缝入射一侧插入薄片。
        const filmSlab = new THREE.Mesh(
            new THREE.BoxGeometry(0.014, 0.036, 0.24),
            new THREE.MeshPhysicalMaterial({
                color: 0x38bdf8,
                transparent: true,
                opacity: 0.55,
                roughness: 0.1
            })
        );
        const filmX = -0.032;
        const filmWorldX = slitPlate.position.x + filmX;
        const rayFraction = (filmWorldX - source.x) / (-0.31 - source.x);
        filmSlab.position.set(filmX, INTERFERENCE_SLIT_Y * rayFraction, 0);
        filmSlab.visible = false;
        slitPlate.add(filmSlab);

        group.add(slitPlate);

        // 4. 接收光屏 / 水波槽投影底板 (右侧 x = 1.2)
        const screenCarrier = makeBox(0.3, 0.06, 0.25, 0x334155, 0.4, 0.6);
        screenCarrier.position.set(1.2, 0.11, 0);
        group.add(screenCarrier);

        const screenStand = makeCylinder(0.018, 0.42, 0xd1d5db, 0.2, 0.8);
        screenStand.position.set(1.2, 0.32, 0);
        group.add(screenStand);

        const screenBoard = makeBox(0.03, 0.85, 0.75, 0xf8fafc, 0.85, 0.05);
        screenBoard.position.set(1.2, 0.65, 0);
        screenBoard.receiveShadow = true;
        group.add(screenBoard);

        // 5. 动态光束扇面 (从狭缝发散投向接收屏)
        const rayLines: THREE.Line[] = [];
        [-0.2, -0.1, 0, 0.1, 0.2].forEach(angle => {
            const pts = [new THREE.Vector3(-0.29, 0.55, 0), new THREE.Vector3(1.18, 0.65 + angle * 1.4, angle * 1.1)];
            const rLine = makeLine(pts, 0xef4444, 0.4);
            group.add(rLine);
            rayLines.push(rLine);
        });

        // 6. 光屏上的明暗相间条纹组 (由一组不同透明度与宽度的条纹片组成)
        const fringeGroup = new THREE.Group();
        fringeGroup.position.set(1.216, 0.65, 0);

        const mv = result?.diagnostics?.maxValues;
        const halfStripCount = 'gratingConst' in params || (mv && 'dUm' in mv && 'aUm' in mv) ? 10 : 7;
        for (let i = -halfStripCount; i <= halfStripCount; i++) {
            const fringeGeo = new THREE.BoxGeometry(0.005, 0.03, 0.65);
            const fringeMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.8 });
            const fringe = new THREE.Mesh(fringeGeo, fringeMat);
            fringe.position.set(0, i * 0.05, 0);
            fringeGroup.add(fringe);
        }
        group.add(fringeGroup);

        // 7. 原理与数据 HUD
        const statusLabel = makeTextSprite('波动光学干涉与衍射', '#0f172a', 24, { x: 1.5, y: 0.28 });
        statusLabel.position.set(0, 1.45, 0);
        group.add(statusLabel);

        const formulaLabel = makeTextSprite('条纹间距：Δx = (L/d) · λ', '#2563eb', 20, { x: 1.8, y: 0.24 });
        formulaLabel.position.set(0, 1.25, 0);
        group.add(formulaLabel);

        scene.add(group);

        const handles: WaveOpticsHandles = {
            rootGroup: group,
            bench,
            sourceHousing,
            slitPlate,
            genericSlit,
            doubleSlit,
            incidentRays,
            filmSlab,
            screenBoard,
            fringeGroup,
            rayLines,
            statusLabel,
            formulaLabel,
            wavelength: 632.8,
            slitWidth: 0.1,
            distance: 1.5,
            sceneType: 'interference'
        };

        this.updateEquipment(handles, params, result);
        return { group, handles };
    },

    updateEquipment(handles, params, result) {
        const h = handles as WaveOpticsHandles;
        const mv = result?.diagnostics?.maxValues as Record<string, number> | undefined;
        const wavelength = num(params['wavelength'] ?? params['lambda'], 632.8); // nm

        const lightColor = visibleLightColor(wavelength);

        h.rayLines.forEach(line => {
            (line.material as THREE.LineBasicMaterial).color.setHex(lightColor);
        });

        // #181 interference 双缝干涉 (含单缝插透明薄片相移) 专用消费引擎分支
        const isInterference =
            'filmThickness' in params || (mv !== undefined && 'fringeShiftMm' in mv && 'deltaYmm' in mv);
        h.genericSlit.visible = !isInterference;
        h.doubleSlit.visible = isInterference;
        for (const line of h.incidentRays) {
            line.visible = isInterference;
            (line.material as THREE.LineBasicMaterial).color.setHex(lightColor);
        }
        for (const line of h.rayLines) line.visible = !isInterference;
        if (!isInterference) h.interferenceState = undefined;
        if (isInterference) {
            h.gratingState = undefined;
            h.singleSlitState = undefined;
            const slitSepMm = num(params['slitSep'] ?? mv?.slitSeparationMm, 0.5);
            const screenDistM = num(params['screenDist'] ?? mv?.screenDistanceM, 2.0);
            const filmThicknessUm = num(params['filmThickness'], 0);
            const filmN = num(params['filmN'], 1.38);
            const hasFilm = filmThicknessUm > 0 && filmN > 1;
            const deltaYmm = mv?.deltaYmm ?? (screenDistM / Math.max(0.01, slitSepMm)) * wavelength * 1e-3;
            const fallbackOptUm = hasFilm ? (filmN - 1) * filmThicknessUm : 0;
            const fringeShiftMm =
                mv?.fringeShiftMm ?? (hasFilm ? ((fallbackOptUm * 1e-6 * screenDistM) / (slitSepMm * 1e-3)) * 1e3 : 0);
            const filmShiftOrders = mv?.filmShiftOrders ?? (deltaYmm > 0 ? fringeShiftMm / deltaYmm : 0);

            h.wavelength = wavelength;
            h.slitWidth = slitSepMm;
            h.distance = screenDistM;
            h.sceneType = 'interference';
            h.filmSlab.visible = filmThicknessUm > 0;

            // 光屏固定显示引擎的 ±2.5Δy 区间。整数级次移出屏幕时保留周期相位。
            const visualSpacing = INTERFERENCE_HALF_SCREEN / INTERFERENCE_HALF_WINDOW_ORDERS;
            const phaseOrders = filmShiftOrders - Math.round(filmShiftOrders);
            const shiftY = phaseOrders * visualSpacing;
            h.interferenceState = { deltaYmm, fringeShiftMm, filmShiftOrders, hasFilm, shiftY };

            h.fringeGroup.children.forEach((child, idx) => {
                const orderFromNearest = idx - 7 + phaseOrders;
                const mesh = child as THREE.Mesh;
                mesh.scale.y = 1;
                mesh.position.y = orderFromNearest * visualSpacing;
                mesh.visible = Math.abs(orderFromNearest) <= INTERFERENCE_HALF_WINDOW_ORDERS;
                const mat = mesh.material as THREE.MeshBasicMaterial;
                mat.color.setHex(lightColor);
                mat.opacity = 0.85;
            });

            if (h.statusLabel) {
                const filmText = hasFilm ? ` | 单缝薄片 t=${filmThicknessUm.toFixed(2)}μm, n=${filmN.toFixed(2)}` : '';
                updateTextSprite(
                    h.statusLabel,
                    `双缝干涉 λ=${wavelength.toFixed(0)}nm | d=${slitSepMm.toFixed(2)}mm | L=${screenDistM.toFixed(1)}m${filmText}`,
                    '#0f172a',
                    20
                );
            }
            if (h.formulaLabel) {
                const text = hasFilm
                    ? `Δy=${deltaYmm.toFixed(2)}mm (不变) | 单缝薄片平移 Δx=+${fringeShiftMm.toFixed(2)}mm (${filmShiftOrders.toFixed(2)}Δy)`
                    : `条纹间距 Δy = (L/d)·λ = ${deltaYmm.toFixed(2)}mm`;
                updateTextSprite(h.formulaLabel, text, '#2563eb', 19);
            }
            return;
        }

        h.filmSlab.visible = false;
        h.interferenceState = undefined;

        // #202/#188 diffraction-grating 光栅衍射分支：参数单位为 μm（非 mm）且读取 gratingConst
        const flags = result?.diagnostics?.flags;
        const isGrating = 'gratingConst' in params || (mv !== undefined && 'dUm' in mv && 'aUm' in mv);
        if (isGrating) {
            const dUm = Math.max(0.1, num(mv?.dUm ?? params['gratingConst'], 2));
            const aUm = Math.max(0.05, num(mv?.aUm ?? params['slitWidth'], 1));
            const lambdaNm = Math.max(1, num(mv?.lambdaNm ?? params['wavelength'], 550));
            const sinTheta1 = lambdaNm / (dUm * 1000);
            const centerIndex = Math.floor(h.fringeGroup.children.length / 2);
            // The forward-facing receiver cannot intercept a grazing (90°) order.
            const forwardLimit = Math.ceil((dUm * 1000) / lambdaNm) - 1;
            const requestedMaxOrder = Math.round(num(mv?.orderMax ?? params['orderMax'], 5));
            const visibleMaxOrder = Math.max(0, Math.min(centerIndex, requestedMaxOrder, forwardLimit));
            const hasFirstOrder =
                visibleMaxOrder > 0 && (flags?.hasFirstOrder === undefined || Boolean(flags.hasFirstOrder));
            const firstOrderAngleDeg =
                mv?.firstOrderAngleDeg !== undefined
                    ? mv.firstOrderAngleDeg
                    : hasFirstOrder
                      ? (Math.asin(Math.min(1, sinTheta1)) * 180) / Math.PI
                      : null;
            const dispersionMradPerNm =
                mv?.dispersionMradPerNm !== undefined
                    ? mv.dispersionMradPerNm
                    : hasFirstOrder && firstOrderAngleDeg !== null
                      ? 1e-6 / (dUm * 1e-6 * Math.cos((firstOrderAngleDeg * Math.PI) / 180))
                      : null;

            h.wavelength = lambdaNm;
            h.slitWidth = dUm * 1e-3; // 统一记录 mm 量纲 (μm → mm)
            h.distance = num(params['screenDist'] ?? params['distance'], 1.5);
            h.sceneType = 'diffraction-grating';
            h.singleSlitState = undefined;
            h.gratingState = {
                dUm,
                aUm,
                lambdaNm,
                visibleMaxOrder,
                firstOrderAngleDeg,
                dispersionMradPerNm,
                hasFirstOrder
            };

            h.fringeGroup.children.forEach((child, idx) => {
                const k = idx - centerIndex;
                const absK = Math.abs(k);
                const sinThetaK = (k * lambdaNm) / (dUm * 1000);
                const envelopeOrder = (absK * aUm) / dUm;
                const nearestEnvelopeOrder = Math.round(envelopeOrder);
                const isMissing = flags
                    ? Boolean(flags[`missingOrder${absK}`])
                    : nearestEnvelopeOrder >= 1 && Math.abs(envelopeOrder - nearestEnvelopeOrder) < 1e-6;
                const mesh = child as THREE.Mesh;
                mesh.scale.y = 0.42;
                const show = absK <= visibleMaxOrder && Math.abs(sinThetaK) < 1 && !isMissing;
                mesh.visible = show;
                mesh.position.y = show ? sinThetaK * INTERFERENCE_HALF_SCREEN : 0;
                const mat = mesh.material as THREE.MeshBasicMaterial;
                mat.color.setHex(lightColor);
                mat.opacity = k === 0 ? 0.98 : Math.max(0.45, 0.9 - absK * 0.1);
            });

            if (h.statusLabel) {
                updateTextSprite(
                    h.statusLabel,
                    `衍射光栅 λ=${lambdaNm.toFixed(0)}nm | d=${dUm.toFixed(2)}μm | a=${aUm.toFixed(2)}μm | 可见级次 0..${visibleMaxOrder}`,
                    '#0f172a',
                    20
                );
            }
            if (h.formulaLabel) {
                const info =
                    hasFirstOrder && firstOrderAngleDeg !== null && dispersionMradPerNm !== null
                        ? `d·sinθ=kλ | θ₁=${firstOrderAngleDeg.toFixed(2)}° | 角色散 D=${dispersionMradPerNm.toFixed(3)} mrad/nm`
                        : `d·sinθ=kλ | λ≥d，无一级主极大 (仅见 0 级中央明纹)`;
                updateTextSprite(h.formulaLabel, info, '#2563eb', 19);
            }
            return;
        }

        h.gratingState = undefined;
        const slitWidth = Math.max(
            0.005,
            num(
                mv?.aMm ??
                    params['slitWidth'] ??
                    params['slitSep'] ??
                    params['slitDist'] ??
                    params['spacing'] ??
                    params['d'],
                0.15
            )
        ); // mm
        const distance = Math.max(0.1, num(mv?.L ?? params['screenDist'] ?? params['distance'] ?? params['L'], 1.5)); // m

        h.wavelength = wavelength;
        h.slitWidth = slitWidth;
        h.distance = distance;
        h.sceneType = 'single-slit';

        // 单缝衍射第一极小半宽 x1 ≈ (L / a) * λ，中央主极大宽度 Δx = 2 * x1
        const x1mm = mv?.x1mm ?? (distance / slitWidth) * wavelength * 1e-3;
        const centralWidthMm = mv?.centralWidthMm ?? 2 * x1mm;
        h.singleSlitState = { aMm: slitWidth, lambdaNm: wavelength, screenDistM: distance, centralWidthMm, x1mm };

        // 动态排布光屏条纹：中央主极大 2 倍宽，两侧次极大按 x1mm 动态缩放
        const visualSpacing = THREE.MathUtils.clamp(x1mm * 0.006, 0.018, 0.085);
        h.fringeGroup.children.forEach((child, idx) => {
            const i = idx - 7;
            const mesh = child as THREE.Mesh;
            mesh.scale.y = i === 0 ? 1.8 : 0.85;
            mesh.position.y = i === 0 ? 0 : Math.sign(i) * (Math.abs(i) + 0.35) * visualSpacing;
            mesh.visible = Math.abs(mesh.position.y) <= INTERFERENCE_HALF_SCREEN + 0.04;
            const mat = mesh.material as THREE.MeshBasicMaterial;
            mat.color.setHex(lightColor);
            mat.opacity = i === 0 ? 0.96 : Math.max(0.16, 0.72 / (Math.abs(i) + 0.5));
        });

        if (h.statusLabel) {
            updateTextSprite(
                h.statusLabel,
                `单缝衍射 λ=${wavelength.toFixed(0)}nm | 缝宽 a=${slitWidth.toFixed(3)}mm | 屏距 L=${distance.toFixed(2)}m`,
                '#0f172a',
                21
            );
        }

        if (h.formulaLabel) {
            updateTextSprite(
                h.formulaLabel,
                `中央主极大宽度 Δx = 2(L/a)·λ = ${centralWidthMm.toFixed(2)}mm (x₁=${x1mm.toFixed(2)}mm)`,
                '#2563eb',
                19
            );
        }
    },

    onAnimate(handles, ctx) {
        const h = handles as WaveOpticsHandles;
        if (!h.fringeGroup || h.interferenceState || h.gratingState) return;

        const { time } = ctx;
        // 光强微抖动与干涉斑动态微波动
        const flicker = 1.0 + Math.sin(time * 6) * 0.04;
        h.fringeGroup.children.forEach((child, idx) => {
            const mesh = child as THREE.Mesh;
            const mat = mesh.material as THREE.MeshBasicMaterial;
            const baseOp = 0.85 - Math.abs(idx - 7) * 0.06;
            mat.opacity = THREE.MathUtils.clamp(baseOp * flicker, 0.1, 1.0);
        });
    },

    getVisualPosition(pos, _params) {
        return new THREE.Vector3(pos.x * WORLD_SCALE, 0.65 + pos.y * WORLD_SCALE, 0);
    },

    getOrigin(_params) {
        return new THREE.Vector3(0, 0.65, 0);
    }
};

const FILM_SURFACE_Y = 0.55;
const FILM_RAY_Z = 0.36;
const FILM_BEAM_LENGTH = 0.88;
const FILM_SCAN_HALF_SPAN_NM = 150;
const FILM_SCAN_HALF_STRIPS = 7;

interface ThinFilmHandles {
    incident: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
    reflected: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
    strips: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[];
    setupLabel: THREE.Sprite;
    reflectionLabel: THREE.Sprite;
}

/** 复用光线顶点缓冲。箭尖指向光传播方向，正入射时也能辨别往返。 */
function aimFilmRay(ray: ThinFilmHandles['incident'], start: THREE.Vector3, end: THREE.Vector3): void {
    const tip = end.clone().lerp(start, 0.09);
    const side = new THREE.Vector3(start.y - end.y, end.x - start.x, 0).normalize().multiplyScalar(0.035);
    const points = [start, end, tip.clone().add(side), end, tip.sub(side)];
    const positions = ray.geometry.getAttribute('position');
    points.forEach(({ x, y, z }, i) => positions.setXYZ(i, x, y, z));
    positions.needsUpdate = true;
    ray.geometry.computeBoundingSphere();
}

/** 薄膜是静态光学实验，膜厚扫描与合成反射光共用同一份引擎结果。 */
export const thinFilmRig: SceneRig = {
    ownParticles: true,
    framing: () => ({
        position: [STAGE_CENTER_X + 2, 1.9, 4.1],
        target: [STAGE_CENTER_X, 0.82, 0],
        distance: 4.7
    }),

    buildEquipment(scene, params, result) {
        const group = new THREE.Group();
        group.position.x = STAGE_CENTER_X;

        // 示意厚度放大，入射角以膜上表面法线为准。
        const substrate = makeBox(2, 0.41, 0.7, 0x334155, 0.8, 0.1);
        substrate.position.y = 0.205;
        const film = makeBox(2, 0.14, 0.7, 0x155e75, 0.4, 0.2);
        film.position.y = FILM_SURFACE_Y - 0.07;
        const hit = new THREE.Vector3(0, FILM_SURFACE_Y, FILM_RAY_Z);
        const normal = makeLine([hit, hit.clone().add(new THREE.Vector3(0, 0.94, 0))], 0x64748b, 0.6);
        const incident = new THREE.Line(
            new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(15), 3)),
            new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, depthWrite: false })
        );
        incident.name = '入射光';
        const reflected = new THREE.Line(incident.geometry.clone(), incident.material.clone());
        reflected.name = '合成反射光';
        reflected.renderOrder = 1;

        const scan = new THREE.Group();
        scan.name = '膜厚扫描';
        scan.position.set(0, 0.22, FILM_RAY_Z);
        const background = new THREE.Mesh(
            new THREE.PlaneGeometry(1.76, 0.18),
            new THREE.MeshBasicMaterial({ color: 0x080c12 })
        );
        background.position.z = -0.004;
        const strips = Array.from({ length: FILM_SCAN_HALF_STRIPS * 2 + 1 }, (_, i) => {
            const strip = new THREE.Mesh(
                new THREE.PlaneGeometry(0.115, 0.16),
                new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })
            );
            strip.position.x = (i - FILM_SCAN_HALF_STRIPS) * 0.115;
            return strip;
        });
        scan.add(...strips, background);
        const scanLabel = makeTextPanelSprite(['膜厚扫描 · 中心为当前膜厚'], {
            fontSize: 20,
            worldHeight: 0.17,
            padding: 6
        });
        scanLabel.position.set(0, 0.085, 0.5);
        scanLabel.material.depthTest = false;

        const setupLabel = makeLabelSprite('薄膜干涉', '#0f172a', 22, 0.11);
        setupLabel.position.set(0, 1.8, FILM_RAY_Z);
        const reflectionLabel = makeLabelSprite('等待仿真结果', '#2563eb', 22, 0.11);
        reflectionLabel.name = '薄膜反射读数';
        reflectionLabel.position.set(0, 1.58, FILM_RAY_Z);
        group.add(substrate, film, normal, incident, reflected, scan, scanLabel, setupLabel, reflectionLabel);
        scene.add(group);

        const handles: ThinFilmHandles = { incident, reflected, strips, setupLabel, reflectionLabel };
        this.updateEquipment(handles, params, result);
        return { group, handles };
    },

    updateEquipment(handles, params, result) {
        const { incident, reflected, strips, setupLabel, reflectionLabel } = handles as ThinFilmHandles;
        const mv = result?.diagnostics.maxValues;
        const flags = result?.diagnostics.flags;
        const thetaDeg = num(mv?.thetaDeg ?? params.incAngle, 0);
        const theta = THREE.MathUtils.degToRad(thetaDeg);
        const thickness = num(mv?.d ?? params.thickness, 300);
        const wavelength = num(mv?.lambda ?? params.wavelength, 550);
        const hit = new THREE.Vector3(0, FILM_SURFACE_Y, FILM_RAY_Z);
        const dx = FILM_BEAM_LENGTH * Math.sin(theta);
        const dy = FILM_BEAM_LENGTH * Math.cos(theta);
        aimFilmRay(incident, hit.clone().add(new THREE.Vector3(-dx, dy, 0)), hit);
        aimFilmRay(reflected, hit, hit.clone().add(new THREE.Vector3(dx, dy, 0)));

        const R = mv?.Rnorm;
        const lightColor = visibleLightColor(wavelength);
        reflected.visible = R !== undefined && R > 0;
        reflected.material.color.setHex(lightColor);
        reflected.material.opacity = R ?? 0;
        const scan = result ? chartsOf(result, 'thin-film')?.thickness_scan : undefined;
        strips.forEach((strip, i) => {
            const offset = ((i - FILM_SCAN_HALF_STRIPS) / FILM_SCAN_HALF_STRIPS) * FILM_SCAN_HALF_SPAN_NM;
            const sample = offset === 0 ? R : scan && interpSeries(scan, Math.max(0, thickness + offset));
            strip.visible = sample !== undefined;
            strip.material.color.setHex(lightColor);
            strip.material.opacity = sample ?? 0;
        });

        const phase = flags?.isSingleInterface
            ? '单界面反射'
            : flags?.polarizationPhaseDiffers
              ? `s 相位 ${flags.sHalfWave ? 'π' : '0'} · p 相位 ${flags.pHalfWave ? 'π' : '0'}`
              : flags?.hasRelativeHalfWave
                ? '有相对半波损失'
                : '无相对半波损失';
        const extremum = flags?.isConstructive ? ' · 相长' : flags?.isDestructive ? ' · 相消' : '';
        setLabel(setupLabel, `薄膜干涉 · θ=${thetaDeg}° · d=${thickness} nm`);
        setLabel(
            reflectionLabel,
            R === undefined ? '等待仿真结果' : `R=${(R * 100).toFixed(2)}% · ${phase}${extremum}`,
            '#2563eb'
        );
    },

    getVisualPosition: () => new THREE.Vector3(STAGE_CENTER_X, FILM_SURFACE_Y, FILM_RAY_Z),
    getOrigin: () => new THREE.Vector3(STAGE_CENTER_X, FILM_SURFACE_Y, FILM_RAY_Z)
};
