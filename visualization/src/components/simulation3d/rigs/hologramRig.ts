import * as THREE from 'three';
import type { SceneRig } from '../EquipmentStage';
import { disposeObject, makeBox, makeCylinder, makeLine, makeTextSprite, updateTextSprite } from '../primitives';
import { num } from './params';

const PLATE_CENTER = new THREE.Vector3(0.7, 1.15, 0);
const DETAIL_WIDTH_UM = 6;
const DETAIL_WIDTH = 2.1;

interface HologramHandles {
    plate: THREE.Mesh;
    optics: THREE.Group;
    fringes: THREE.Group;
    label: THREE.Sprite;
}

export const hologramRig: SceneRig = {
    ownParticles: true,
    minFramingAspect: 1.25,

    framing() {
        return { position: [4, 3.7, 5.3], target: [0, 0.9, 0] };
    },

    buildEquipment(_scene, params, result) {
        const group = new THREE.Group();
        const table = makeBox(4.6, 0.14, 3.8, 0x334155, 0.75);
        table.position.y = 0.08;
        group.add(table);

        const plate = makeBox(0.07, 1.0, 1.55, 0x669ab4, 0.35);
        plate.position.copy(PLATE_CENTER);
        group.add(plate);
        const stand = makeCylinder(0.1, 0.62, 0x64748b);
        stand.position.set(PLATE_CENTER.x, 0.4, 0);
        group.add(stand);

        const detail = makeBox(0.06, 0.66, DETAIL_WIDTH, 0x17344f, 0.8);
        detail.position.set(1.5, 1.92, 0);
        group.add(detail);
        const label = makeTextSprite('干板条纹放大', '#1e293b', 22, { x: 2.9, y: 0.52 });
        label.position.set(0.6, 2.6, 0);
        const optics = new THREE.Group();
        const fringes = new THREE.Group();
        fringes.name = 'hologram-fringes';
        group.add(label, optics, fringes);
        const handles: HologramHandles = { plate, optics, fringes, label };
        this.updateEquipment(handles, params, result);
        return { group, handles };
    },

    updateEquipment(handles, params, result) {
        const { plate, optics, fringes, label } = handles as HologramHandles;
        disposeObject(optics);
        optics.clear();
        disposeObject(fringes);
        fringes.clear();

        plate.scale.z = 0.55 + num(params['recordWidth'], 20) / 80;
        const referenceAngle = num(params['refAngle'], 30) * (Math.PI / 180);
        const objectAngle = num(params['objAngle'], -10) * (Math.PI / 180);
        for (const [index, angle] of [referenceAngle, objectAngle].entries()) {
            const source = PLATE_CENTER.clone().add(
                new THREE.Vector3(-2.3 * Math.cos(angle), 0, 2.3 * Math.sin(angle))
            );
            const equipment = index === 0 ? makeCylinder(0.15, 0.3, 0x9f1239) : makeBox(0.28, 0.42, 0.28, 0x168a9e);
            equipment.position.copy(source);
            optics.add(equipment, makeLine([source, PLATE_CENTER], index === 0 ? 0xf472b6 : 0xfbbf24));
            const mount = makeCylinder(0.07, 0.95, 0x64748b);
            mount.position.set(source.x, 0.63, source.z);
            optics.add(mount);
        }

        const output = result?.diagnostics?.maxValues;
        const spacing = output?.fringeSpacing_um;
        const visibleSpacing = spacing && (output?.deltaSin ?? 0) >= 1e-6 ? spacing : undefined;
        if (visibleSpacing) {
            const referenceAmplitude = output?.Ar ?? 1;
            const objectAmplitude = output?.Ao ?? 0;
            const contrast =
                (2 * referenceAmplitude * objectAmplitude) / (referenceAmplitude ** 2 + objectAmplitude ** 2);
            const increment = (visibleSpacing / DETAIL_WIDTH_UM) * DETAIL_WIDTH;
            const last = Math.floor(DETAIL_WIDTH / (2 * increment));
            for (let index = -last; index <= last; index++) {
                const z = index * increment;
                const stripe = makeLine(
                    [new THREE.Vector3(1.54, 1.65, z), new THREE.Vector3(1.54, 2.19, z)],
                    0xfda4af,
                    contrast
                );
                fringes.add(stripe);
            }
        }
        const readout = visibleSpacing ? `间距 ${visibleSpacing.toFixed(3)} μm` : '无可见条纹';
        updateTextSprite(label, `干板局部放大（宽 ${DETAIL_WIDTH_UM} μm） | ${readout}`, '#1e293b', 20);
    },

    getVisualPosition() {
        return PLATE_CENTER.clone();
    },

    getOrigin() {
        return PLATE_CENTER.clone();
    }
};
