/** 月地检验：比较三个引擎加速度结果，而不是把参数扫描当作人造卫星轨道。 */
import * as THREE from 'three';
import type { SimulationResult } from 'physics-core';
import type { SceneRig } from '../EquipmentStage';
import { makeArrow, makeLabelSprite, makeLine, makeSphere, setSpriteGlyphHeight } from '../primitives';
import { STAGE_CENTER_X, setLabel } from './params';

interface MoonEarthHandles {
    ratioLabel: THREE.Sprite;
    moonLabel: THREE.Sprite;
    referenceLabel: THREE.Sprite;
}

const Y = 1.3;
const EARTH_X = STAGE_CENTER_X - 1.4;
const MOON_X = STAGE_CENTER_X + 1.4;
const GLYPH = 0.19;

function updateReadouts(handles: MoonEarthHandles, result: SimulationResult | null | undefined): void {
    const mv = result?.diagnostics.maxValues;
    const text = (value: number | undefined) =>
        value !== undefined && Number.isFinite(value) ? value.toExponential(3) : '—';
    const ratio = mv?.ratioRr;
    setLabel(
        handles.ratioLabel,
        `r/R = ${ratio && Number.isFinite(ratio) ? (1 / ratio).toFixed(2) : '—'}（示意未按比例）`
    );
    setLabel(handles.moonLabel, `a 月 = ${text(mv?.aMoon)} m/s²`, '#1d4ed8');
    setLabel(handles.referenceLabel, `g(R/r)² = ${text(mv?.aFromSquareInv)} m/s²`, '#15803d');
    for (const sprite of Object.values(handles)) setSpriteGlyphHeight(sprite, GLYPH);
}

export const moonEarthRig: SceneRig = {
    ownParticles: true,
    clampToGround: false,

    framing() {
        const target: [number, number, number] = [STAGE_CENTER_X, Y + 0.35, 0];
        const distance = 6.2;
        return { target, position: [target[0], target[1] + 0.35, distance], distance };
    },
    minFramingAspect: 1.4,

    buildEquipment(_scene, _params, result) {
        const group = new THREE.Group();
        const earth = makeSphere(0.48, 0x2563eb);
        const moon = makeSphere(0.17, 0x94a3b8);
        earth.position.set(EARTH_X, Y, 0);
        moon.position.set(MOON_X, Y, 0);
        group.add(earth, moon);
        group.add(makeLine([earth.position.clone(), moon.position.clone()], 0x64748b, 0.6));
        // 指向地心的加速度方向；箭头长仅为示意，不作为加速度数值。
        group.add(makeArrow(new THREE.Vector3(-1, 0, 0), moon.position.clone(), 0.85, 0x2563eb));
        for (const [text, x] of [
            ['地球', EARTH_X],
            ['月球', MOON_X]
        ] as const) {
            const label = makeLabelSprite(text, '#334155', 28, GLYPH);
            label.position.set(x, Y - 0.6, 0.1);
            group.add(label);
        }
        const ratioLabel = makeLabelSprite('', '#334155', 28, GLYPH);
        const moonLabel = makeLabelSprite('', '#1d4ed8', 28, GLYPH);
        const referenceLabel = makeLabelSprite('', '#15803d', 28, GLYPH);
        ratioLabel.position.set(STAGE_CENTER_X, Y + 1.08, 0.1);
        moonLabel.position.set(STAGE_CENTER_X, Y + 0.76, 0.1);
        referenceLabel.position.set(STAGE_CENTER_X, Y - 0.91, 0.1);
        group.add(ratioLabel, moonLabel, referenceLabel);
        const handles = { ratioLabel, moonLabel, referenceLabel };
        updateReadouts(handles, result);
        return { group, handles };
    },

    updateEquipment(handles, _params, result) {
        updateReadouts(handles as MoonEarthHandles, result);
    },

    getVisualPosition() {
        return new THREE.Vector3(MOON_X, Y, 0);
    },
    getOrigin() {
        return new THREE.Vector3(MOON_X, Y, 0);
    }
};
