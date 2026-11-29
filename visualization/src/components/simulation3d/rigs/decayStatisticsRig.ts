/**
 * 衰变统计规律 rig — 引擎直方图柱 + 高斯参数读数 (#159 F-A3 / #161)
 *
 * 单一真源：直方图 (bin, count) 读 charts.x_t；
 * 均值 λ、标准差 σ、峰值 bin 读 maxValues。替代误用 nuclearRig（α 粒子散射）。
 */
import * as THREE from 'three';
import { chartsOf, type SimulationResult } from 'physics-core';
import type { SceneFraming, SceneRig } from '../EquipmentStage';
import { makeBox, makeTextSprite } from '../primitives';
import { num, setLabel, STAGE_CENTER_X } from './params';

const CENTER_Y = 1.2;
const BAR_SPAN = 3.8;
const BAR_H = 1.3;

export interface DecayStatsHandles {
    group: THREE.Group;
    bars: THREE.Mesh[];
    label: THREE.Sprite;
    infoLabel: THREE.Sprite;
}

export function decayStatsReadouts(result: SimulationResult | null | undefined): {
    lambda: number;
    sigma: number;
    maxBin: number;
    bins: number;
    nTrials: number;
} {
    const mv = result?.diagnostics?.maxValues ?? {};
    const c = result ? chartsOf(result, 'decay-statistics') : undefined;
    return {
        lambda: num(mv['lambda'], NaN),
        sigma: num(mv['sigma'], NaN),
        maxBin: num(mv['maxBin'], NaN),
        nTrials: num(mv['nTrials'], NaN),
        bins: c?.x_t?.points.length ?? 0
    };
}

export const decayStatisticsRig: SceneRig = {
    worldScale: 1,
    clampToGround: false,
    ownParticles: true,

    framing(): SceneFraming {
        const target: [number, number, number] = [STAGE_CENTER_X, CENTER_Y + 0.5, 0];
        const distance = 7.8;
        return {
            target,
            position: [target[0] + distance * 0.1, target[1] + distance * 0.18, distance * 0.95],
            distance
        };
    },

    buildEquipment(_scene, _params, result) {
        const group = new THREE.Group();
        const bars: THREE.Mesh[] = [];
        const label = makeTextSprite('', '#0369a1', 22, { x: 1.1, y: 0.4 });
        label.position.set(STAGE_CENTER_X, CENTER_Y + BAR_H + 0.55, 0.2);
        group.add(label);
        const infoLabel = makeTextSprite('', '#1e293b', 22, { x: 1.1, y: 0.4 });
        infoLabel.position.set(STAGE_CENTER_X, CENTER_Y + BAR_H + 0.95, 0.2);
        group.add(infoLabel);

        const handles: DecayStatsHandles = { group, bars, label, infoLabel };
        this.updateEquipment(handles, _params, result);
        return { group, handles };
    },

    updateEquipment(handles, _params, result) {
        const h = handles as DecayStatsHandles;
        const points = result ? (chartsOf(result, 'decay-statistics')?.x_t?.points ?? []) : [];
        const xMin = points[0]?.x ?? 0;
        const xMax = points.at(-1)?.x ?? xMin;
        const span = Math.max(xMax - xMin + 1, 1);
        const peak = Math.max(result?.diagnostics.maxValues.maxBin ?? 0, 1);
        for (let i = h.bars.length; i < points.length; i++) {
            const bar = makeBox(1, 1, 0.3, 0x0ea5e9, 0.4, 0.35);
            h.group.add(bar);
            h.bars.push(bar);
        }
        h.bars.forEach((bar, i) => {
            const point = points[i];
            bar.visible = !!point && point.y > 0;
            if (!point) return;
            const height = (point.y / peak) * BAR_H;
            bar.scale.set((BAR_SPAN / span) * 0.72, height, 1);
            bar.position.set(
                STAGE_CENTER_X + ((point.x - xMin + 0.5) / span - 0.5) * BAR_SPAN,
                CENTER_Y + height / 2,
                0
            );
        });
        applyReadouts(h, result);
    },

    onAnimate() {
        /* 静态直方图 */
    },

    getVisualPosition(pos) {
        return new THREE.Vector3(STAGE_CENTER_X + pos.x, CENTER_Y + pos.y, 0);
    },

    getOrigin() {
        return new THREE.Vector3(STAGE_CENTER_X - BAR_SPAN / 2, CENTER_Y, 0);
    }
};

function applyReadouts(h: DecayStatsHandles, result: SimulationResult | null | undefined): void {
    const r = decayStatsReadouts(result);
    const lam = Number.isFinite(r.lambda) ? `均值 λ = ${r.lambda.toFixed(1)}` : 'λ —';
    const sig = Number.isFinite(r.sigma) ? `σ = ${r.sigma.toFixed(2)}` : 'σ —';
    const peak = Number.isFinite(r.maxBin) ? `峰值频数 = ${r.maxBin.toFixed(0)}` : '';
    const trials = Number.isFinite(r.nTrials) ? ` ｜ ${r.nTrials} 次试验` : '';
    setLabel(h.label, `多次计数统计 | ${lam} | ${sig}${trials}`, '#0369a1');
    setLabel(h.infoLabel, `${peak} | ${r.bins} 个 bin | 直方图源自引擎 charts | √λ 与 σ 对应`, '#1e293b');
}
