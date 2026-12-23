import * as THREE from 'three';
import type { SceneRig } from '../EquipmentStage';
import { readMagFieldExtra } from '../../../rendering/engineExtraAccess';
import {
    disposeObject,
    makeArrow,
    makeBox,
    makeCylinder,
    makeLine,
    makeTextSprite,
    updateTextSprite
} from '../primitives';
import { num } from './params';

const FIELD_HEIGHT = 1.05;

interface CurrentMagneticHandles {
    conductor: THREE.Group;
    field: THREE.Group;
    label: THREE.Sprite;
}

export const currentMagneticRig: SceneRig = {
    ownParticles: true,

    framing() {
        return { position: [3.1, 3.9, 4.2], target: [0, 0.9, 0] };
    },

    buildEquipment(_scene, params, result) {
        const group = new THREE.Group();
        group.add(makeBox(3.1, 0.12, 3.0, 0x334155, 0.8));
        const conductor = new THREE.Group();
        conductor.name = 'current-conductor';
        const field = new THREE.Group();
        field.name = 'current-field';
        const label = makeTextSprite('电流的磁场', '#1e293b', 22, { x: 2.55, y: 0.44 });
        label.position.set(0, 2.3, 0);
        group.add(conductor, field, label);
        const handles: CurrentMagneticHandles = { conductor, field, label };
        this.updateEquipment(handles, params, result);
        return { group, handles };
    },

    updateEquipment(handles, params, result) {
        const { conductor, field, label } = handles as CurrentMagneticHandles;
        disposeObject(conductor);
        conductor.clear();
        disposeObject(field);
        field.clear();

        const mode = Math.round(num(params['mode'], 0));
        const current = num(params['current'], 5);
        const extra = readMagFieldExtra(result?.extra);
        if (mode === 0) {
            const wire = makeCylinder(0.045, 1.95, 0xd9904c);
            wire.name = 'straight-wire';
            wire.position.set(extra?.wire?.x ?? 0, FIELD_HEIGHT, -(extra?.wire?.y ?? 0));
            conductor.add(wire);
            if (current !== 0) {
                const direction = Math.sign(current);
                const origin = wire.position.clone().add(new THREE.Vector3(0.13, -direction * 0.36, 0));
                conductor.add(makeArrow(new THREE.Vector3(0, direction, 0), origin, 0.72, 0xfbbf24));
            }
        } else {
            const radius = num(params['radius'], 0.6);
            const turns = Math.max(1, Math.min(50, Math.round(num(params['turns'], 10))));
            const pitch = mode === 2 ? 1.8 / turns : 0.16 / turns;
            const points = Array.from({ length: turns * 20 + 1 }, (_, index) => {
                const turn = index / 20;
                const angle = turn * 2 * Math.PI;
                return new THREE.Vector3(
                    radius * Math.cos(angle),
                    FIELD_HEIGHT + radius * Math.sin(angle),
                    pitch * (turn - turns / 2)
                );
            });
            const coil = new THREE.Mesh(
                new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), turns * 20, 0.018, 6, false),
                new THREE.MeshStandardMaterial({ color: 0xd9904c })
            );
            coil.name = mode === 2 ? 'solenoid' : 'circular-coil';
            conductor.add(coil);
        }

        if (current !== 0 && extra) {
            for (const line of extra.fieldLines) {
                field.add(
                    makeLine(
                        line.points.map(p => new THREE.Vector3(p.x, FIELD_HEIGHT, -p.y)),
                        0x38bdf8
                    )
                );
            }
            for (const sample of extra.samples) {
                if (sample.magnitude === 0 || Math.hypot(sample.x, sample.y) > 1.2) continue;
                const direction = new THREE.Vector3(sample.bx, 0, -sample.by).normalize();
                const origin = new THREE.Vector3(sample.x, FIELD_HEIGHT, -sample.y);
                const arrow = makeArrow(direction, origin, 0.18, 0x0891b2, 0.06, 0.045);
                arrow.name = 'magnetic-field-direction';
                field.add(arrow);
            }
        }

        const name = mode === 2 ? '螺线管' : mode === 1 ? '圆线圈' : '直导线';
        updateTextSprite(label, `${name} | I = ${current} A | 磁场截面`, '#1e293b', 22);
    },

    getVisualPosition() {
        return new THREE.Vector3(0, FIELD_HEIGHT, 0);
    },

    getOrigin() {
        return new THREE.Vector3(0, FIELD_HEIGHT, 0);
    }
};
