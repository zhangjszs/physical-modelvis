import { solveProblem, type SimulationResult, type Vector2D } from 'physics-core';
import { projectileScene } from '../../../scenes/scenes/mechanics/projectile';
import { getFrame } from '../../../utils/frameUtils';

type PropertyMap = {
    ball: { massKg: number; radiusM: number; speedMps: number };
    launcher: { xM: number; yM: number; angleDeg: number };
    ground: { yM: number };
    gravity: { gMps2: number };
    ruler: { xM: number; yM: number };
};
export type EquipmentKind = keyof PropertyMap;
export type EquipmentDefinition<K extends EquipmentKind> = {
    readonly kind: K;
    readonly label: string;
    readonly defaults: Readonly<PropertyMap[K]>;
    readonly anchors: readonly ('launch-point' | 'horizontal-surface' | 'visual-scale')[];
};
export type PlacedEquipment = {
    [K in EquipmentKind]: { readonly id: string; readonly kind: K; readonly properties: Readonly<PropertyMap[K]> };
}[EquipmentKind];
export interface ExperimentPreset {
    readonly id: 'horizontal-launch';
    readonly equipment: readonly PlacedEquipment[];
    readonly relationships: {
        readonly launchedBy: string;
        readonly contactSurface: string;
        readonly gravitySource: string;
    };
    readonly capability: 'uniform-gravity-and-horizontal-contact';
}

export const EQUIPMENT: { readonly [K in EquipmentKind]: EquipmentDefinition<K> } = {
    ball: { kind: 'ball', label: '小球', defaults: { massKg: 1, radiusM: 0.15, speedMps: 10 }, anchors: [] },
    launcher: { kind: 'launcher', label: '发射器', defaults: { xM: 0, yM: 5, angleDeg: 0 }, anchors: ['launch-point'] },
    ground: { kind: 'ground', label: '水平地面', defaults: { yM: 0 }, anchors: ['horizontal-surface'] },
    gravity: { kind: 'gravity', label: '重力场', defaults: { gMps2: 10 }, anchors: [] },
    ruler: { kind: 'ruler', label: '测距标尺', defaults: { xM: 0, yM: 0 }, anchors: ['visual-scale'] }
};

export function horizontalPreset(): ExperimentPreset {
    return {
        id: 'horizontal-launch',
        equipment: [
            { id: 'ball-1', kind: 'ball', properties: { ...EQUIPMENT.ball.defaults } },
            { id: 'launcher-1', kind: 'launcher', properties: { ...EQUIPMENT.launcher.defaults } },
            { id: 'ground-1', kind: 'ground', properties: { ...EQUIPMENT.ground.defaults } },
            { id: 'gravity-1', kind: 'gravity', properties: { ...EQUIPMENT.gravity.defaults } },
            { id: 'ruler-1', kind: 'ruler', properties: { ...EQUIPMENT.ruler.defaults } }
        ],
        relationships: { launchedBy: 'launcher-1', contactSurface: 'ground-1', gravitySource: 'gravity-1' },
        capability: 'uniform-gravity-and-horizontal-contact'
    };
}

export function patchEquipment(item: PlacedEquipment, key: string, value: number): PlacedEquipment {
    if (!Number.isFinite(value)) return item;
    switch (item.kind) {
        case 'ball':
            return key === 'massKg' || key === 'radiusM' || key === 'speedMps'
                ? { ...item, properties: { ...item.properties, [key]: value } }
                : item;
        case 'launcher':
            return key === 'xM' || key === 'yM' || key === 'angleDeg'
                ? { ...item, properties: { ...item.properties, [key]: value } }
                : item;
        case 'ground':
            return key === 'yM' ? { ...item, properties: { yM: value } } : item;
        case 'gravity':
            return key === 'gMps2' ? { ...item, properties: { gMps2: value } } : item;
        case 'ruler':
            return item;
    }
}

export type ProjectileReading =
    | { readonly kind: 'invalid'; readonly message: string }
    | {
          readonly kind: 'solved';
          readonly result: SimulationResult;
          readonly origin: Vector2D;
          readonly displayRadius: number;
      };

const bounded = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;

export function runProjectilePreset(preset: ExperimentPreset): ProjectileReading {
    const { equipment, relationships } = preset;
    const ball = equipment.find(item => item.kind === 'ball');
    const launcher = equipment.find(item => item.kind === 'launcher');
    const ground = equipment.find(item => item.kind === 'ground');
    const gravity = equipment.find(item => item.kind === 'gravity');
    if (
        !ball ||
        !launcher ||
        !ground ||
        !gravity ||
        launcher.id !== relationships.launchedBy ||
        ground.id !== relationships.contactSurface ||
        gravity.id !== relationships.gravitySource
    )
        return { kind: 'invalid', message: '需要小球、发射器、水平地面和重力场。' };
    const { speedMps, massKg, radiusM } = ball.properties;
    const { xM, yM, angleDeg } = launcher.properties;
    const { gMps2 } = gravity.properties;
    const groundY = ground.properties.yM;
    if (
        !bounded(xM, -20, 20) ||
        !bounded(yM, -10, 30) ||
        !bounded(groundY, -10, 25) ||
        !bounded(speedMps, 0.1, 30) ||
        !bounded(angleDeg, 0, 45) ||
        !bounded(gMps2, 0.5, 20) ||
        !bounded(massKg, 0.01, 20) ||
        !bounded(radiusM, 0.03, 0.4)
    ) {
        return { kind: 'invalid', message: '器材参数超出此预设支持的范围。' };
    }
    const h0 = yM - groundY;
    if (h0 < 0.01 - 1e-9) return { kind: 'invalid', message: '发射点必须比水平地面至少高 0.01 m。' };
    try {
        // Core projectile equations assume ground at y=0. Set relative launch height in the
        // existing builder, and translate the read-only output once at the presentation boundary.
        const base = projectileScene.buildProblem({ h0, v0: speedMps, angle: angleDeg, g: gMps2 });
        const result = solveProblem({
            ...base,
            bodies: base.bodies.map(item => ({ ...item, mass: { value: massKg, unit: 'kg' } }))
        });
        return { kind: 'solved', result, origin: { x: xM, y: groundY }, displayRadius: radiusM };
    } catch {
        return { kind: 'invalid', message: '这组参数无法求解，请检查器材设置。' };
    }
}

export function sandboxFrame(run: Extract<ProjectileReading, { kind: 'solved' }>, time: number) {
    const frame = getFrame(run.result, time);
    if (!frame) return null;
    return {
        ...frame,
        position: { x: frame.position.x + run.origin.x, y: frame.position.y + run.origin.y }
    };
}
