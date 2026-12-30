/**
 * 3D 器材库 — 基础几何 / 材质 / 文字精灵助手
 * 从 Projectile3DStage 提取并扩展，供所有 3D 实验场景复用。
 */
import * as THREE from 'three';
import { applyShadowQuality, exposeShadowQualityProbe, type ShadowQualityTier } from './shadowQuality';
import { supportsExpensiveMaterial, type RenderPerfTier } from './webglCapability';

// ---------------------------------------------------------------------------
// 基础几何体
// ---------------------------------------------------------------------------

export function makeBox(
    width: number,
    height: number,
    depth: number,
    color: number,
    roughness = 0.52,
    metalness = 0.08
): THREE.Mesh {
    const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, depth),
        new THREE.MeshStandardMaterial({ color, roughness, metalness })
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
}

export function makeCylinder(
    radius: number,
    height: number,
    color: number,
    metalness = 0.18,
    roughness = 0.34
): THREE.Mesh {
    const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, height, 48),
        new THREE.MeshStandardMaterial({ color, roughness, metalness })
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
}

export function makeSphere(
    radius: number,
    color: number,
    opts: { roughness?: number; metalness?: number; emissive?: number; emissiveIntensity?: number } = {}
): THREE.Mesh {
    const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 48, 48),
        new THREE.MeshStandardMaterial({
            color,
            roughness: opts.roughness ?? 0.22,
            metalness: opts.metalness ?? 0.18,
            emissive: opts.emissive ?? 0x000000,
            emissiveIntensity: opts.emissiveIntensity ?? 0
        })
    );
    mesh.castShadow = true;
    return mesh;
}

// ---------------------------------------------------------------------------
// 文字精灵（中文标注）
// ---------------------------------------------------------------------------

const TEXT_CANVAS_HEIGHT = 128;
const TEXT_CANVAS_MIN_WIDTH = 384;
const TEXT_FONT_FAMILY = '"Microsoft YaHei", "PingFang SC", sans-serif';
const TEXT_PADDING_X = 24;

function textFont(fontSize: number): string {
    return `600 ${fontSize}px ${TEXT_FONT_FAMILY}`;
}

function measureTextWidth(ctx: CanvasRenderingContext2D, text: string, fontSize: number): number {
    ctx.font = textFont(fontSize);
    return ctx.measureText(text).width;
}

function drawCenteredText(
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    text: string,
    color: string,
    fontSize: number,
    y: number
): void {
    ctx.font = textFont(fontSize);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, y);
}

export function makeTextSprite(
    text: string,
    color = '#334155',
    fontSize = 40,
    scale = { x: 1.65, y: 0.55 }
): THREE.Sprite {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const textWidth = measureTextWidth(ctx, text, fontSize);
    const needed = Math.ceil(textWidth + TEXT_PADDING_X * 2);
    // 1.5 倍余量吸收数值位数变化；宽度一旦确定不再修改（见 updateTextSprite 注释）
    const width = Math.max(TEXT_CANVAS_MIN_WIDTH, Math.ceil((needed * 1.5) / 64) * 64);
    canvas.width = width;
    canvas.height = TEXT_CANVAS_HEIGHT;

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
    const sprite = new THREE.Sprite(material);
    // 保持调用方传入的横向像素比例：画布越宽，sprite 越宽，字形大小不变
    sprite.scale.set(scale.x * (width / TEXT_CANVAS_MIN_WIDTH), scale.y, 1);
    sprite.userData.textFontSize = fontSize;
    sprite.userData.textWidth = textWidth;
    // 保留当前文字原文 —— 契约测试要断言「标牌读数 == 引擎输出」,
    // 过去只能靠肉眼读贴图, 现在可在测试里直接读 userData.text。
    sprite.userData.text = text;
    drawCenteredText(canvas, ctx, text, color, fontSize, canvas.height / 2);
    texture.needsUpdate = true;
    return sprite;
}

/** 复用已有 sprite 的 canvas，更新文字（避免重复创建纹理；长文本首次超宽时重建纹理） */
export function updateTextSprite(sprite: THREE.Sprite, text: string, color = '#334155', fontSize = 40): void {
    const material = sprite.material as THREE.SpriteMaterial;
    const canvas = material.map?.image as HTMLCanvasElement | undefined;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    sprite.userData.textFontSize = fontSize;

    // CanvasTexture 创建后再修改 canvas.width 会使后续 needsUpdate 不再上传（数值永远停在
    // 第一次扩容那一刻）。因此扩容时必须重建纹理并释放旧纹理，而不是只改画布尺寸。
    const textWidth = measureTextWidth(ctx, text, fontSize);
    const needed = Math.ceil(textWidth + TEXT_PADDING_X * 2);
    sprite.userData.textWidth = textWidth;
    // 保留当前文字原文 (契约测试读标牌数值用, 见 makeTextSprite 同处注释)
    sprite.userData.text = text;
    if (needed > canvas.width) {
        const factor = needed / canvas.width;
        canvas.width = needed;
        sprite.scale.x *= factor;
        const oldTexture = material.map;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        material.map = texture;
        material.needsUpdate = true;
        oldTexture?.dispose();
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawCenteredText(canvas, ctx, text, color, fontSize, canvas.height / 2);
    material.map!.needsUpdate = true;
}

/** 按创建时记录的字号重绘单行标牌（供 rigs/params.ts 的 setLabel 复用扩宽能力） */
export function redrawTextSprite(sprite: THREE.Sprite, text: string, color = '#334155'): void {
    const fontSize = typeof sprite.userData.textFontSize === 'number' ? sprite.userData.textFontSize : 24;
    updateTextSprite(sprite, text, color, fontSize);
}

/**
 * 按目标**字高** (世界单位) 重设文字精灵尺寸。
 *
 * `makeTextSprite` 的 scale.x 随文本长度放大 (长文本 → 画布变宽 → sprite 变宽)，
 * 一条 60 字的读数会撑成横贯画面的巨幅字带 (旧电场/磁场 rig 的读数条就是这样
 * 出框的)。本函数固定字高, 文字变长时标牌等比变宽 —— 版面宽度仍由文本长度
 * 决定, 但字不会被压扁, 也不会因数字位数变化而忽大忽小。
 *
 * 必须在每次 `setLabel` / `updateTextSprite` 之后调用 (换文本会重建贴图)。
 */
export function setSpriteGlyphHeight(sprite: THREE.Sprite, glyphHeight: number): void {
    const material = sprite.material as THREE.SpriteMaterial;
    const canvas = material.map?.image as HTMLCanvasElement | undefined;
    if (!canvas || canvas.width === 0 || canvas.height === 0) return;
    const fontSize = typeof sprite.userData.textFontSize === 'number' ? sprite.userData.textFontSize : 24;
    // 画布像素 → 世界单位的比例: 世界高 = 画布高 × scale.y
    const scaleY = (glyphHeight * canvas.height) / fontSize;
    // 保持像素不变形: 世界宽/画布宽 = 世界高/画布高
    sprite.scale.set((scaleY * canvas.width) / canvas.height, scaleY, 1);
}

/**
 * 创建**字高已锁定**的文字精灵 (读数标牌专用)。
 *
 * 背景 (#159 逐节审计 · 批次 E' 电磁复合场):
 *   `setSpriteGlyphHeight` 只在「文本发生变化后」才会被调用, 而 rig 里常见的
 *   `setLabelOnce` 写法是「文本未变就直接 return」—— 于是**用最终文本创建**的
 *   标牌永远拿不到字高修正, 保持 `makeTextSprite` 的初始 scale.y = 0.1,
 *   字高只剩 22/128 × 0.1 ≈ 0.017 世界单位 (屏幕约 2~3 px), 文字被压成一条线。
 *
 *   本函数把「创建 + 锁定字高」合成一步, 消除这条依赖调用顺序的隐式契约;
 *   后续换文本时仍需再调一次 `setSpriteGlyphHeight` (换文本会重建贴图)。
 *
 * @param glyphHeight 目标字高 (世界单位)
 */
export function makeLabelSprite(text: string, color: string, fontSize: number, glyphHeight: number): THREE.Sprite {
    const sprite = makeTextSprite(text, color, fontSize, { x: 3, y: 0.1 });
    setSpriteGlyphHeight(sprite, glyphHeight);
    return sprite;
}

/**
 * 读取精灵当前的实际字高 (世界单位) —— 供契约测试断言「标牌没有被压扁」。
 */
export function spriteGlyphHeight(sprite: THREE.Sprite): number {
    const material = sprite.material as THREE.SpriteMaterial;
    const canvas = material.map?.image as HTMLCanvasElement | undefined;
    if (!canvas || canvas.height === 0) return 0;
    const fontSize = typeof sprite.userData.textFontSize === 'number' ? sprite.userData.textFontSize : 24;
    return (sprite.scale.y * fontSize) / canvas.height;
}

export interface TextPanelOptions {
    /** 面板标题（加粗、主题色） */
    title?: string;
    color?: string;
    titleColor?: string;
    fontSize?: number;
    lineHeight?: number;
    /** 面板世界高度；缺省按 24px 字号约 0.0055 world/px 换算，保证可读 */
    worldHeight?: number;
    background?: string;
    borderColor?: string;
    padding?: number;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
}

/**
 * 多行说明/图例面板（半透明底板 + 自动换行宽度）。
 * 用于光电效应等需要成段解释的关键要素标注，避免多个单行标牌相互遮挡。
 */
export function makeTextPanelSprite(lines: string[], opts: TextPanelOptions = {}): THREE.Sprite {
    const color = opts.color ?? '#334155';
    const titleColor = opts.titleColor ?? '#1d4ed8';
    const fontSize = opts.fontSize ?? 22;
    const lineHeight = opts.lineHeight ?? Math.round(fontSize * 1.45);
    const padding = opts.padding ?? 18;
    const background = opts.background ?? 'rgba(248,250,252,0.94)';
    const borderColor = opts.borderColor ?? 'rgba(148,163,184,0.7)';

    const allLines = opts.title ? [opts.title, ...lines] : lines;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    ctx.font = textFont(fontSize);
    const maxWidth = allLines.reduce((max, line) => Math.max(max, ctx.measureText(line).width), 0);
    canvas.width = Math.max(160, Math.ceil(maxWidth + padding * 2));
    canvas.height = Math.ceil(allLines.length * lineHeight + padding * 2);

    roundRectPath(ctx, 0.5, 0.5, canvas.width - 1, canvas.height - 1, 10);
    ctx.fillStyle = background;
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    allLines.forEach((line, i) => {
        const isTitle = Boolean(opts.title) && i === 0;
        ctx.font = textFont(fontSize);
        ctx.fillStyle = isTitle ? titleColor : color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(line, canvas.width / 2, padding + lineHeight * (i + 0.5));
    });

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
    const worldHeight = opts.worldHeight ?? canvas.height * 0.0055;
    sprite.scale.set((worldHeight * canvas.width) / canvas.height, worldHeight, 1);
    sprite.userData.textFontSize = fontSize;
    return sprite;
}

// ---------------------------------------------------------------------------
// 线段 / 箭头
// ---------------------------------------------------------------------------

export function makeLine(points: THREE.Vector3[], color: number, opacity = 0.8): THREE.Line {
    return new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color, transparent: true, opacity })
    );
}

export function makeArrow(
    dir: THREE.Vector3,
    origin: THREE.Vector3,
    length: number,
    color: number,
    headLength = 0.24,
    headWidth = 0.13
): THREE.ArrowHelper {
    const arrow = new THREE.ArrowHelper(dir.clone().normalize(), origin.clone(), length, color, headLength, headWidth);
    return arrow;
}

// ---------------------------------------------------------------------------
// 运动证据（残影球、轨迹线、投影线、地面阴影）
// ---------------------------------------------------------------------------

export function makeTrajectoryLine(color = 0x2563eb, opacity = 0.82): THREE.Line {
    return makeLine([], color, opacity);
}

export function makeGhostBalls(count: number, radius: number, color = 0x60a5fa): THREE.Mesh[] {
    return Array.from({ length: count }, (_, i) => {
        const ghost = new THREE.Mesh(
            new THREE.SphereGeometry(radius * 0.52, 24, 24),
            new THREE.MeshStandardMaterial({
                color,
                transparent: true,
                opacity: 0.12 + i * 0.018,
                roughness: 0.35
            })
        );
        ghost.castShadow = false;
        return ghost;
    });
}

export function makeShadowPlate(radius: number): THREE.Mesh {
    // 接地阴影用径向渐变贴图：纯色矩形在俯视/斜视下会露出硬边直角，
    // 读起来像"贴了一张纸"而不是物体挡住光。渐变 blob 才像真实软阴影。
    const size = 128;
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (canvas) {
        canvas.width = size;
        canvas.height = size;
    }
    const ctx = canvas?.getContext('2d') ?? null;
    let material: THREE.Material | null = null;
    // jsdom / 无 2D 上下文的环境里 createRadialGradient 可能返回 undefined，回落纯色板
    if (ctx && typeof ctx.createRadialGradient === 'function') {
        try {
            const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
            gradient.addColorStop(0, 'rgba(15,23,42,0.34)');
            gradient.addColorStop(0.55, 'rgba(15,23,42,0.16)');
            gradient.addColorStop(1, 'rgba(15,23,42,0)');
            ctx.fillStyle = gradient;
            ctx.fillRect(0, 0, size, size);
            const texture = new THREE.CanvasTexture(canvas);
            texture.colorSpace = THREE.SRGBColorSpace;
            material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
        } catch {
            material = null;
        }
    }
    if (!material) {
        material = new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.16 });
    }
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(radius * 3.2, radius * 2.4), material);
    plate.rotation.x = -Math.PI / 2;
    plate.renderOrder = 1;
    return plate;
}

export function makeProjectionLine(color = 0x0f766e, opacity = 0.56): THREE.Line {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(6);
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
}

// ---------------------------------------------------------------------------
// 材质助手 (WP05 真实感) — 玻璃透射 / 金属反射
// ---------------------------------------------------------------------------

export interface GlassOptions {
    color?: number;
    /** 低端档/无透射时的假玻璃不透明度 */
    opacity?: number;
    thickness?: number;
    ior?: number;
    roughness?: number;
    /** 覆盖性能档（缺省 medium = 走物理玻璃） */
    tier?: RenderPerfTier;
    side?: THREE.Side;
}

/**
 * 实验玻璃件材质（玻璃砖 / 真空管 / 气缸 / 磁腔）。
 *
 * 高端档用 `MeshPhysicalMaterial` 的透射（transmission）通道：透射材质会额外
 * 渲染一遍屏幕空间折射 pass，观感是「真的能透过去看见后面的器材」；
 * 低端档回落旧的半透明标准材质（不透明 + `depthWrite:false`），
 * 只损失观感，不损失可读性。
 */
export function makeGlassMaterial(options: GlassOptions = {}): THREE.Material {
    const color = options.color ?? 0xe0f2fe;
    const side = options.side ?? THREE.FrontSide;
    const richness = supportsExpensiveMaterial(options.tier ?? 'medium');
    if (!richness) {
        return new THREE.MeshStandardMaterial({
            color,
            metalness: 0,
            roughness: 0.12,
            transparent: true,
            opacity: options.opacity ?? 0.22,
            depthWrite: false,
            side
        });
    }
    return new THREE.MeshPhysicalMaterial({
        color,
        metalness: 0,
        roughness: options.roughness ?? 0.06,
        transparent: true,
        opacity: options.opacity ?? 1,
        depthWrite: false,
        side,
        ior: options.ior ?? 1.5,
        transmission: 0.86,
        thickness: options.thickness ?? 0.35,
        clearcoat: 0.35,
        clearcoatRoughness: 0.08,
        // 玻璃靠环境反射才"有厚度"：没有 env 时提高自发光对比度会发灰，故取 1
        envMapIntensity: 1
    });
}

export interface MetalOptions {
    metalness?: number;
    roughness?: number;
    envMapIntensity?: number;
}

/**
 * 金属器材材质。金属的"贵气"几乎全部来自环境反射（`envMapIntensity`），
 * 因此在 `createStudioEnvironment` 提供环境贴图后才有可见收益。
 */
export function makeMetalMaterial(color: number, options: MetalOptions = {}): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
        color,
        metalness: options.metalness ?? 0.92,
        roughness: options.roughness ?? 0.24,
        envMapIntensity: options.envMapIntensity ?? 1.15
    });
}

/**
 * 摄影棚环境贴图（PMREM）。为金属/玻璃提供可反射的"房间"，
 * 否则金属在高光之外是一片死灰，玻璃没有环境层次。
 *
 * 贴图由**程序化竖向渐变**生成（32×16 = 2 kB，无外部资源、无网络请求），
 * 经 PMREM 预滤波后得到粗糙度分级的环境反射。每个 renderer 只生成一次
 * （WeakMap 缓存），上下文恢复时由 `invalidateStudioEnvironment` 失效重建。
 */
const studioEnvCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture | null>();

function gradientSkyTexture(): THREE.DataTexture {
    const width = 32;
    const height = 16;
    const data = new Uint8Array(width * height * 4);
    // 顶部天光 → 地平线亮 → 地面反射；三段线性插值，避免出现明显色带
    const stops = [
        { at: 0, rgb: [214, 231, 255] },
        { at: 0.45, rgb: [248, 250, 252] },
        { at: 0.55, rgb: [226, 236, 248] },
        { at: 1, rgb: [176, 192, 212] }
    ];
    for (let y = 0; y < height; y++) {
        const t = y / (height - 1);
        let lo = stops[0]!;
        let hi = stops[stops.length - 1]!;
        for (let i = 0; i < stops.length - 1; i++) {
            if (t >= stops[i]!.at && t <= stops[i + 1]!.at) {
                lo = stops[i]!;
                hi = stops[i + 1]!;
                break;
            }
        }
        const span = hi.at - lo.at || 1;
        const k = (t - lo.at) / span;
        const rgb = lo.rgb.map((v, i) => Math.round(v + (hi.rgb[i]! - v) * k));
        for (let x = 0; x < width; x++) {
            // 左上角加一块柔光箱高光，让金属高光有方向感
            const key = Math.max(0, 1 - Math.hypot((x - 6) / 10, (y - 3) / 5));
            const offset = (y * width + x) * 4;
            data[offset] = Math.min(255, rgb[0]! + key * 40);
            data[offset + 1] = Math.min(255, rgb[1]! + key * 40);
            data[offset + 2] = Math.min(255, rgb[2]! + key * 36);
            data[offset + 3] = 255;
        }
    }
    const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
}

/** 取（或首次生成）该 renderer 的摄影棚环境贴图；低端档不生成。 */
export function createStudioEnvironment(
    renderer: THREE.WebGLRenderer,
    tier: RenderPerfTier = 'medium'
): THREE.Texture | null {
    if (!richnessForTier(tier)) return null;
    if (studioEnvCache.has(renderer)) return studioEnvCache.get(renderer) ?? null;
    let texture = null;
    try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const source = gradientSkyTexture();
        texture = pmrem.fromEquirectangular(source).texture;
        source.dispose();
        pmrem.dispose();
    } catch (error) {
        // 软件渲染器/受限环境可能不支持 PMREM：退化为无环境反射，不阻断舞台
        console.warn('[primitives] 环境贴图生成失败，已退化为无反射材质:', error);
    }
    studioEnvCache.set(renderer, texture);
    return texture;
}

/** 上下文恢复后环境贴图已失效，需要重建。 */
export function invalidateStudioEnvironment(renderer: THREE.WebGLRenderer): void {
    const texture = studioEnvCache.get(renderer);
    texture?.dispose();
    studioEnvCache.delete(renderer);
}

function richnessForTier(tier: RenderPerfTier): boolean {
    return supportsExpensiveMaterial(tier);
}

// ---------------------------------------------------------------------------
// 环境（地面、网格、光照）
// ---------------------------------------------------------------------------

export interface Environment {
    ground: THREE.Mesh;
    grid: THREE.GridHelper;
    wall: THREE.Mesh;
    lights: THREE.Light[];
}

export interface EnvironmentOptions {
    /** 摄影棚环境贴图（金属/玻璃反射来源）；null = 不启用反射 */
    environment?: THREE.Texture | null;
    /** 性能档：低端档减少一盏补光并关掉环境反射 */
    perfTier?: RenderPerfTier;
}

export function createEnvironment(
    scene: THREE.Scene,
    bgColor = 0xf8fafc,
    shadowTier?: ShadowQualityTier,
    options: EnvironmentOptions = {}
): Environment {
    const perfTier = options.perfTier ?? 'medium';
    const environment = richnessForTier(perfTier) ? (options.environment ?? null) : null;
    if (environment) {
        scene.environment = environment;
        // 环境只提供反射细节，不参与整体照明强度（否则浅色地面会被洗白）
        scene.environmentIntensity = 0.45;
    }

    // 工作台主体可贴近原点或随轨迹取景，有限背景会露出暗色直角。
    // 大型摄影棚平面覆盖常用相机视野；实际刻度网格仍保持原 20 单位。
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(240, 240),
        new THREE.MeshStandardMaterial({ color: 0xe8f1fb, roughness: 0.78, metalness: 0.06, envMapIntensity: 0.5 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(3.6, 0, 0);
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(20, 20, 0xb6c6da, 0xdfe9f5);
    grid.position.set(3.6, 0.014, 0);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.22;
    scene.add(grid);

    // 背板后移：原 z=-3.05 离器材太近，浅色墙把器材压成"贴墙贴纸"，
    // 也让雾效完全不起作用。后移到雾的中段，远景自然消隐。
    const wall = new THREE.Mesh(
        new THREE.PlaneGeometry(240, 120),
        new THREE.MeshStandardMaterial({ color: bgColor, roughness: 0.95, metalness: 0 })
    );
    wall.position.set(3.6, 60, -14);
    wall.receiveShadow = true;
    scene.add(wall);

    // 三点布光：半球环境光打底 → 主光（唯一投影光源）定方向 → 冷色轮廓光勾边
    const hemi = new THREE.HemisphereLight(0xffffff, 0xc7d9ef, 1.35);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff6e8, 3.0);
    key.position.set(-3, 7, 5);
    key.castShadow = true;
    // 阴影贴图自适应 (#95): 档位由设备能力驱动 (shadowQuality.ts), 缺省 medium =
    // M2.6 基线 1024² + radius=2 —— 保持阴影柔和无明显硬锯齿, 显存 4MB 量级,
    // 避免快速切换多场景时 GPU 上下文卡死; 低端设备降 512²(1MB), 高分设备升 2048²(16MB)
    const quality = applyShadowQuality(key, shadowTier);
    exposeShadowQualityProbe(quality);
    key.shadow.bias = -0.0005;
    // 法线偏移消除斜面上的阴影痤疮（细长器材如导轨/摆线最容易出现）
    key.shadow.normalBias = 0.02;
    key.shadow.camera.left = -8;
    key.shadow.camera.right = 8;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    key.shadow.camera.near = 0.1;
    key.shadow.camera.far = 30;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xbfdbfe, 1.15);
    rim.position.set(6, 3.2, -7);
    scene.add(rim);

    const fill = new THREE.PointLight(0x93c5fd, perfTier === 'low' ? 12 : 22, 18);
    fill.position.set(6, 4, -5);
    scene.add(fill);

    return { ground, grid, wall, lights: [hemi, key, rim, fill] };
}

// ---------------------------------------------------------------------------
// 释放资源
// ---------------------------------------------------------------------------

/**
 * 释放单个材质及其全部纹理属性。
 * 纹理必须显式 dispose：makeTextSprite 每次新建 CanvasTexture，仅靠 renderer
 * forceContextLoss 兜底时 GPU 端不会真正回收；上下文复用 (#81) 后更是直接泄漏。
 */
function disposeMaterial(material: THREE.Material): void {
    for (const key of Object.keys(material)) {
        const value = (material as unknown as Record<string, unknown>)[key];
        if (value instanceof THREE.Texture) value.dispose();
    }
    material.dispose();
}

/**
 * 释放光源持有的 GPU 资源。
 *
 * `DirectionalLight.castShadow` 的阴影贴图是一个独立的 GPU 渲染目标
 * （medium 档 1024² ≈ 4 MB）。它挂在 `light.shadow.map` 上，**不在**场景图里，
 * 所以 `disposeObject` 遍历不到 —— 不显式 dispose 的话，每切一个场景就漏一张
 * 阴影贴图（WP05 实测：20 轮切换后纹理计数从 58 涨到 108，线性增长）。
 */
function disposeLight(light: THREE.Light): void {
    const disposable = light as unknown as { dispose?: () => void; shadow?: ShadowLike };
    // `Light.prototype.dispose()` 是空实现，但 DirectionalLight / SpotLight / PointLight 都覆写了
    // 它并转到 `this.shadow.dispose()`（内部对 map / mapPass 各调一次 `.dispose()`），所以这里
    // 依赖虚调用即可，不再自己重复 dispose 一次阴影贴图。
    disposable.dispose?.();
    // 释放后再置空引用：迟到的 rAF / 收尾帧若还用旧 scene 渲染，会走「新建 RT」而不是复用
    // 已释放对象（对已释放对象调用 setRenderTarget 会让 three 重新上传一份新的 GL 资源）。
    const shadow = disposable.shadow;
    if (shadow) {
        shadow.map = null;
        shadow.mapPass = null;
    }
}

interface ShadowLike {
    map?: THREE.WebGLRenderTarget | null;
    mapPass?: THREE.WebGLRenderTarget | null;
}
export function disposeObject(obj: THREE.Object3D): void {
    obj.traverse(child => {
        if ((child as THREE.Light).isLight) disposeLight(child as THREE.Light);
        const drawable = child as THREE.Mesh | THREE.Line | THREE.Sprite;
        // ArrowHelper 的线身和锥头复用 Three.js 的共享几何，只有材质归各实例所有。
        if (!(child.parent instanceof THREE.ArrowHelper) && 'geometry' in drawable && drawable.geometry) {
            drawable.geometry.dispose();
        }
        const material = drawable.material;
        if (Array.isArray(material)) {
            material.forEach(disposeMaterial);
        } else if (material) {
            disposeMaterial(material);
        }
    });
}

export function clearGroup(group: THREE.Group): void {
    [...group.children].forEach(child => {
        group.remove(child);
        disposeObject(child);
    });
}

// ---------------------------------------------------------------------------
// 舞台池：Scene / Camera 按 renderer 复用
// ---------------------------------------------------------------------------

/**
 * three 把「透射渲染目标」（`MeshPhysicalMaterial.transmission > 0` 的玻璃/液体用到的
 * 全屏 RGBA8 渲染目标）存在 **每个场景的 RenderState** 上，按 `camera.id` 再分一份：
 *
 *   `currentRenderState.state.transmissionRenderTarget[camera.id]`
 *
 * 而 `WebGLRenderStates` 是以 Scene 为键的 WeakMap —— 每挂载一个场景就新建一个 Scene 与
 * 一个 Camera，等于每次都给这张「视口大小」的渲染目标新建一份 GPU 纹理 + 帧缓冲；场景卸载时
 * 没有人对它调用 `.dispose()`（`renderer.dispose()` 也只是把 WeakMap 换新，不删 GL 对象），
 * 于是每切一次带玻璃/液体的场景就漏 ≈2 MB 显存（WP08 R3 实测：300 次切场 texture +67）。
 *
 * 复用同一个 Scene + Camera（几何、材质、灯光仍在卸载时逐个 dispose）就能让 three 复用同一份
 * RenderState 与同一个 `transmissionRenderTarget`，把这条泄漏从根上去掉，而不是靠阈值兜住。
 */
interface StagePoolEntry {
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
}

const stagePool = new WeakMap<THREE.WebGLRenderer, StagePoolEntry>();

/** 取该 renderer 的舞台 Scene / Camera（首次创建，之后复用并复位到已知状态）。 */
export function acquireStage(renderer: THREE.WebGLRenderer): StagePoolEntry {
    let entry = stagePool.get(renderer);
    if (!entry) {
        entry = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(45, 1, 0.1, 150) };
        stagePool.set(renderer, entry);
    }
    const { camera } = entry;
    // 复位到与新建时一致的初始状态：上个场景可能改过 fov/far/aspect
    camera.fov = 45;
    camera.aspect = 1;
    camera.near = 0.1;
    camera.far = 150;
    camera.position.set(0, 0, 0);
    camera.updateProjectionMatrix();
    return entry;
}

/** 卸载一个场景：清空并释放全部子对象与环境引用，但保留 Scene 本体供下次复用。 */
export function releaseStage(scene: THREE.Scene): void {
    for (const child of [...scene.children]) {
        scene.remove(child);
        disposeObject(child);
    }
    scene.background = null;
    scene.environment = null;
    scene.fog = null;
    scene.overrideMaterial = null;
}
