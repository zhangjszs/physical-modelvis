import * as THREE from 'three';
import type { SceneRig } from '../EquipmentStage';
import { makeBox, makeTextSprite, updateTextSprite } from '../primitives';

interface AlarmHandles {
    sash: THREE.Group;
    contact: THREE.Mesh;
    indicator: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>;
    label: THREE.Sprite;
}

export const securityAlarmRig: SceneRig = {
    ownParticles: true,

    framing() {
        return { position: [3.8, 2.5, 5.3], target: [0.25, 1, 0] };
    },

    buildEquipment(_scene, params, result) {
        const group = new THREE.Group();
        const support = makeBox(3.9, 0.12, 1.45, 0x334155, 0.7);
        group.add(support);
        for (const x of [-1.5, 1.5]) {
            const jamb = makeBox(0.12, 1.8, 0.18, 0x64748b);
            jamb.position.set(x, 0.96, 0);
            group.add(jamb);
        }
        for (const y of [0.16, 1.84]) {
            const rail = makeBox(3.1, 0.12, 0.18, 0x64748b);
            rail.position.set(0, y, 0);
            group.add(rail);
        }

        const sash = new THREE.Group();
        sash.name = 'alarm-sash';
        const glass = makeBox(1.27, 1.47, 0.08, 0x7dd3fc, 0.4);
        glass.position.set(-0.68, 1, 0.12);
        sash.add(glass);
        const magnet = makeBox(0.22, 0.12, 0.12, 0xc24160);
        magnet.name = 'alarm-magnet';
        magnet.position.set(0, 1.56, 0.23);
        sash.add(magnet);
        group.add(sash);

        const reed = makeBox(0.43, 0.13, 0.12, 0x2c745b);
        reed.position.set(0, 1.75, 0.27);
        group.add(reed);
        const contact = makeBox(0.18, 0.032, 0.032, 0xd4d4d8);
        contact.name = 'alarm-contact';
        contact.position.set(0, 1.75, 0.351);
        group.add(contact);

        const indicator = new THREE.Mesh(
            new THREE.CylinderGeometry(0.13, 0.13, 0.14, 24),
            new THREE.MeshStandardMaterial({ color: 0x475569 })
        );
        indicator.name = 'alarm-indicator';
        indicator.position.set(-1.34, 2.04, 0);
        group.add(indicator);
        const label = makeTextSprite('磁控报警', '#1e293b', 23, { x: 2.7, y: 0.45 });
        label.position.set(0.2, 2.32, 0);
        group.add(label);

        const handles: AlarmHandles = { sash, contact, indicator, label };
        this.updateEquipment(handles, params, result);
        return { group, handles };
    },

    updateEquipment(handles, _params, result) {
        const { sash, contact, indicator, label } = handles as AlarmHandles;
        const reading = result?.diagnostics?.maxValues;
        if (reading?.magnetDistance === undefined) return;
        sash.position.x = reading.magnetDistance * 0.004;
        const closed = reading.reedStateFlag === 1;
        const alarm = reading.alarmFlag === 1;
        contact.rotation.z = closed ? 0 : Math.PI / 5;
        indicator.material.color.setHex(alarm ? 0xf43f5e : 0x475569);
        indicator.material.emissive.setHex(alarm ? 0xfb385a : 0x000000);
        updateTextSprite(
            label,
            `${reading.magnetDistance} mm | 干簧管${closed ? '闭合' : '释放'} | ${alarm ? '报警' : '正常'}`,
            alarm ? '#be123c' : '#047857',
            22
        );
    },

    getVisualPosition() {
        return new THREE.Vector3(0, 1.75, 0);
    },

    getOrigin() {
        return new THREE.Vector3(0, 1.75, 0);
    }
};
