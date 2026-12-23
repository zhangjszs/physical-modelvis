/**
 * 平抛碰撞 3D 实验 Rig — 斜轨 + 实验台 + 双球碰后平抛 + OP/OM/ON 落点
 *
 * 旧实现误用水平碰撞导轨 collisionRig, 并把引擎 y 丢掉, 画面变成导轨滑行.
 * 现在桌沿为碰撞原点, 两球位置由引擎碰后轨迹经 getVisualPosition 映射.
 */
import * as THREE from 'three';
import { PHYSICS_CONSTANTS, type SimulationResult } from 'physics-core';
import type { SceneFraming, SceneRig } from '../EquipmentStage';
import { makeBox, makeCylinder, makeTextSprite } from '../primitives';
import { num, setLabel } from './params';

const WORLD_SCALE = 1;
const BALL_RADIUS = 0.045;
const TABLE_THICKNESS = 0.04;
const TABLE_DEPTH = 0.36;
/** 运动平面放到桌面前方, 避免反弹球穿进桌体后被挡住. */
const FLIGHT_Z = 0.24;

export interface ProjectileCollisionHandles {
    table: THREE.Mesh;
    leftLeg: THREE.Mesh;
    rightLeg: THREE.Mesh;
    ramp: THREE.Mesh;
    padP: THREE.Group;
    padM: THREE.Group;
    padN: THREE.Group;
    infoLabel: THREE.Sprite;
}

export interface ProjectileCollisionRigReadouts {
    tableHeight: number;
    OP: number;
    OM_signed: number;
    ON_signed: number;
    source: 'engine' | 'fallback';
}

function finiteMax(result: SimulationResult | null | undefined, key: string): number | undefined {
    const raw = result?.diagnostics?.maxValues?.[key];
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined;
}

export function projectileCollisionRigReadouts(
    params: Record<string, number>,
    result?: SimulationResult | null
): ProjectileCollisionRigReadouts {
    const tableHeight = num(params['tableHeight'], 0.8);
    const m1 = num(params['m1'], 0.1);
    const m2 = num(params['m2'], 0.1);
    const v1 = num(params['v1Initial'], 2);
    const e = num(params['restitution'], 1);
    const g = num(params['gravity'], PHYSICS_CONSTANTS.g.value);
    const tFall = Math.sqrt((2 * tableHeight) / Math.max(1e-9, g));
    const engineOP = finiteMax(result, 'OP');
    const engineOM = finiteMax(result, 'OM_signed');
    const engineON = finiteMax(result, 'ON_signed');
    if (engineOP !== undefined && engineOM !== undefined && engineON !== undefined) {
        return { tableHeight, OP: engineOP, OM_signed: engineOM, ON_signed: engineON, source: 'engine' };
    }
    const v1After = ((m1 - e * m2) / Math.max(1e-9, m1 + m2)) * v1;
    const v2After = (((1 + e) * m1) / Math.max(1e-9, m1 + m2)) * v1;
    return {
        tableHeight,
        OP: v1 * tFall,
        OM_signed: v1After * tFall,
        ON_signed: v2After * tFall,
        source: 'fallback'
    };
}

function formatBanner(params: Record<string, number>, result?: SimulationResult | null): string {
    const read = projectileCollisionRigReadouts(params, result);
    const m1 = num(params['m1'], 0.1);
    const v1 = num(params['v1Initial'], 2);
    const pBefore = finiteMax(result, 'pBefore') ?? m1 * v1;
    return `P=${pBefore.toFixed(2)} kg·m/s  OP=${read.OP.toFixed(2)} m  OM=${read.OM_signed.toFixed(2)} m  ON=${read.ON_signed.toFixed(2)} m`;
}

function makeLandingMarker(color: number, label: string, labelColor: string): THREE.Group {
    const group = new THREE.Group();
    const pad = makeBox(0.16, 0.012, 0.16, color, 0.55, 0.05);
    pad.position.set(0, 0.008, 0);
    group.add(pad);
    const sprite = makeTextSprite(label, labelColor, 36, { x: 0.72, y: 0.28 });
    sprite.position.set(0, 0.2, 0.16);
    group.add(sprite);
    return group;
}

function placeTable(handles: ProjectileCollisionHandles, tableHeight: number): void {
    const topY = tableHeight * WORLD_SCALE;
    handles.table.position.set(-0.7, topY - TABLE_THICKNESS / 2, 0);
    const legH = Math.max(0.08, topY - TABLE_THICKNESS);
    handles.leftLeg.scale.set(1, legH / 0.8, 1);
    handles.rightLeg.scale.set(1, legH / 0.8, 1);
    handles.leftLeg.position.set(-1.25, legH / 2, -0.08);
    handles.rightLeg.position.set(-0.28, legH / 2, -0.08);
    handles.ramp.position.set(-1.28, topY + 0.16, 0);
}

export const projectileCollisionRig: SceneRig = {
    worldScale: WORLD_SCALE,
    ballRadius: BALL_RADIUS,
    clampToGround: true,

    framing(params, result): SceneFraming {
        const read = projectileCollisionRigReadouts(params, result);
        const minX = Math.min(-1.7, read.OM_signed - 0.25, read.ON_signed - 0.25);
        const maxX = Math.max(1.3, read.OP + 0.35, read.OM_signed + 0.35, read.ON_signed + 0.35);
        const targetX = (minX + maxX) / 2;
        const targetY = Math.max(0.42, read.tableHeight * 0.62);
        const span = Math.max(2.8, maxX - minX + 0.8, read.tableHeight + 1.6);
        const distance = Math.max(4.2, span * 1.45);
        return {
            target: [targetX, targetY, 0],
            position: [targetX + distance * 0.28, targetY + distance * 0.32, distance * 0.9],
            distance
        };
    },

    buildEquipment(scene, params, result) {
        const group = new THREE.Group();
        const tableHeight = num(params['tableHeight'], 0.8);

        const table = makeBox(1.4, TABLE_THICKNESS, TABLE_DEPTH, 0xcbd5e1, 0.55, 0.08);
        group.add(table);

        const leftLeg = makeBox(0.05, 0.8, 0.05, 0x64748b, 0.45, 0.2);
        const rightLeg = makeBox(0.05, 0.8, 0.05, 0x64748b, 0.45, 0.2);
        group.add(leftLeg);
        group.add(rightLeg);

        const ramp = makeCylinder(0.035, 0.7, 0x94a3b8, 0.25, 0.4);
        ramp.rotation.z = Math.PI / 2.6;
        group.add(ramp);

        const padP = makeLandingMarker(0xa855f7, 'P', '#7e22ce');
        const padM = makeLandingMarker(0x2563eb, 'M', '#1d4ed8');
        const padN = makeLandingMarker(0xdc2626, 'N', '#b91c1c');
        group.add(padP);
        group.add(padM);
        group.add(padN);

        const infoLabel = makeTextSprite(formatBanner(params, result), '#059669', 26, { x: 1.85, y: 0.28 });
        infoLabel.position.set(0.1, tableHeight + 0.55, 0.28);
        group.add(infoLabel);

        scene.add(group);

        const handles: ProjectileCollisionHandles = {
            table,
            leftLeg,
            rightLeg,
            ramp,
            padP,
            padM,
            padN,
            infoLabel
        };
        placeTable(handles, tableHeight);
        this.updateEquipment(handles, params, result);
        return { group, handles };
    },

    updateEquipment(handles, params, result) {
        const h = handles as ProjectileCollisionHandles;
        const read = projectileCollisionRigReadouts(params, result);
        placeTable(h, read.tableHeight);
        h.padP.position.set(read.OP * WORLD_SCALE, 0, FLIGHT_Z + 0.28);
        h.padM.position.set(read.OM_signed * WORLD_SCALE, 0, FLIGHT_Z + 0.02);
        h.padN.position.set(read.ON_signed * WORLD_SCALE, 0, FLIGHT_Z - 0.22);
        const bannerX = (Math.min(-1.7, read.OM_signed) + Math.max(1.3, read.OP, read.ON_signed)) / 2;
        h.infoLabel.position.set(bannerX, read.tableHeight + 0.55, 0.28);
        setLabel(h.infoLabel, formatBanner(params, result), '#059669');
    },

    getVisualPosition(pos) {
        return new THREE.Vector3(pos.x * WORLD_SCALE, BALL_RADIUS + Math.max(0, pos.y) * WORLD_SCALE, FLIGHT_Z);
    },

    getOrigin(params) {
        const tableHeight = num(params['tableHeight'], 0.8);
        return new THREE.Vector3(0, BALL_RADIUS + tableHeight * WORLD_SCALE, FLIGHT_Z);
    }
};
