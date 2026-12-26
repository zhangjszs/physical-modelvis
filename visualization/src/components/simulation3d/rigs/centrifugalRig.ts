/**
 * 离心现象 3D 实验 Rig
 * 真实可调速旋转圆盘 + 径向刻度滑槽 + 摩擦块 + 离心脱轨与静摩擦力临界判定
 */
import * as THREE from 'three';
import { PHYSICS_CONSTANTS } from 'physics-core';
import { getFrame } from '../../../utils/frameUtils';
import type { SceneRig } from '../EquipmentStage';
import { makeCylinder, makeBox, makeArrow, makeTextSprite, updateTextSprite } from '../primitives';
import { num } from './params';

const BLOCK_Y = 0.52;

interface CentrifugalHandles {
    discGroup: THREE.Group;
    block: THREE.Mesh;
    arrowFriction: THREE.ArrowHelper;
    arrowVelocity: THREE.ArrowHelper;
    statusLabel: THREE.Sprite;
    critLabel: THREE.Sprite;
}

export const centrifugalRig: SceneRig = {
    minFramingAspect: 1.3,
    worldScale: 1,
    ownParticles: true,

    framing(_params, result) {
        const travel =
            result?.diagnostics.maxValues.slipStartT === 0 ? (result.trajectories[0]?.at(-1)?.position.y ?? 0) : 0;
        const targetZ = -travel / 2;
        const span = Math.max(2, travel);
        return { position: [span * 0.8, span, targetZ + span], target: [0, BLOCK_Y, targetZ] };
    },

    buildEquipment(scene, params, result) {
        const group = new THREE.Group();

        // 1. 基座与电机马达壳体
        const base = makeBox(2.2, 0.05, 2.2, 0x1e293b, 0.4, 0.3);
        base.position.set(0, 0.025, 0);
        base.receiveShadow = true;
        group.add(base);

        const motorHousing = makeCylinder(0.24, 0.4, 0x334155, 0.4, 0.6);
        motorHousing.position.set(0, 0.25, 0);
        motorHousing.castShadow = true;
        group.add(motorHousing);

        // 2. 旋转转盘系统 (discGroup 包含转盘、径向滑槽与刻度)
        const discGroup = new THREE.Group();
        discGroup.position.set(0, 0.47, 0);

        // 旋转轴承主轴
        const shaft = makeCylinder(0.06, 0.15, 0xd97706, 0.3, 0.85);
        shaft.position.set(0, 0, 0);
        discGroup.add(shaft);

        // 铝合金大圆盘 (直径 2.0m, 半径 1.0m)
        const disc = makeCylinder(1.0, 0.04, 0x64748b, 0.35, 0.7);
        disc.receiveShadow = true;
        discGroup.add(disc);

        // 径向凹槽滑轨 (从中心引向边缘)
        const groove = makeBox(0.95, 0.015, 0.06, 0x1e293b, 0.5, 0.2);
        groove.position.set(0.48, 0.021, 0);
        discGroup.add(groove);

        // 对称配重凹槽
        const grooveOpposite = makeBox(0.95, 0.015, 0.06, 0x1e293b, 0.5, 0.2);
        grooveOpposite.position.set(-0.48, 0.021, 0);
        discGroup.add(grooveOpposite);

        // 双对称倾斜离心试管套筒 (离心分离机特征器材)
        const tubeArm1 = makeBox(0.04, 0.025, 0.45, 0x334155, 0.4, 0.6);
        tubeArm1.position.set(0, 0.035, 0.42);
        discGroup.add(tubeArm1);
        const tube1 = makeCylinder(0.024, 0.2, 0x38bdf8, 0.2, 0.8);
        tube1.position.set(0, 0.065, 0.62);
        tube1.rotation.x = -Math.PI / 6;
        discGroup.add(tube1);

        const tubeArm2 = makeBox(0.04, 0.025, 0.45, 0x334155, 0.4, 0.6);
        tubeArm2.position.set(0, 0.035, -0.42);
        discGroup.add(tubeArm2);
        const tube2 = makeCylinder(0.024, 0.2, 0x38bdf8, 0.2, 0.8);
        tube2.position.set(0, 0.065, -0.62);
        tube2.rotation.x = Math.PI / 6;
        discGroup.add(tube2);

        // 圆周同心刻度环
        [0.25, 0.5, 0.75, 0.95].forEach(radius => {
            const ringGeo = new THREE.RingGeometry(radius - 0.005, radius + 0.005, 48);
            const ringMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, side: THREE.DoubleSide });
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.rotation.x = -Math.PI / 2;
            ring.position.set(0, 0.022, 0);
            discGroup.add(ring);
        });

        // 3. 摩擦滑块 (放置在转盘槽中)
        const block = makeBox(0.09, 0.06, 0.08, 0xef4444, 0.3, 0.2);
        block.name = 'centrifugal-block';
        block.castShadow = true;
        block.position.set(0.3, BLOCK_Y, 0);
        group.add(block);

        group.add(discGroup);

        // 4. 动态受力与速度矢量
        const arrowFriction = makeArrow(
            new THREE.Vector3(-1, 0, 0),
            new THREE.Vector3(0, 0, 0),
            0.5,
            0x3b82f6,
            0.12,
            0.06
        );
        const arrowVelocity = makeArrow(
            new THREE.Vector3(0, 0, 1),
            new THREE.Vector3(0, 0, 0),
            0.6,
            0x10b981,
            0.12,
            0.06
        );
        group.add(arrowFriction);
        group.add(arrowVelocity);

        // 5. 状态与临界判据标牌
        const statusLabel = makeTextSprite('离心实验转台', '#0f172a', 24, { x: 1.1, y: 0.24 });
        statusLabel.position.set(0, 1.45, 0);
        group.add(statusLabel);

        const critLabel = makeTextSprite('受力平衡', '#059669', 20, { x: 0.95, y: 0.2 });
        critLabel.position.set(0, 1.2, 0);
        group.add(critLabel);

        scene.add(group);

        const handles: CentrifugalHandles = {
            discGroup,
            block,
            arrowFriction,
            arrowVelocity,
            statusLabel,
            critLabel
        };

        this.updateEquipment(handles, params, result);
        return { group, handles };
    },

    updateEquipment(handles, params, result) {
        const h = handles as CentrifugalHandles;
        const radius = num(params['radius'], 0.3);
        const omega = num(params['angularSpeed'], 5);
        const mu = num(params['frictionCoeff'], 0.5);
        const limits = result?.diagnostics.maxValues;
        const omegaCrit = limits?.omegaCrit ?? Math.sqrt((mu * PHYSICS_CONSTANTS.g.value) / Math.max(1e-3, radius));
        const willSlip = limits?.slipStartT === undefined ? omega > omegaCrit : limits.slipStartT >= 0;
        h.block.position.copy(this.getOrigin(params, result));
        updateTextSprite(h.statusLabel, `角速度 ω=${omega} rad/s | 初始半径 r=${radius} m | μ=${mu}`, '#2563eb', 22);
        updateTextSprite(
            h.critLabel,
            willSlip
                ? `沿切线释放（ω > ω临界 ${omegaCrit.toFixed(2)}）`
                : `随盘转动（ω ≤ ω临界 ${omegaCrit.toFixed(2)}）`,
            willSlip ? '#ef4444' : '#059669',
            20
        );
    },

    onAnimate(handles, ctx) {
        const h = handles as CentrifugalHandles;
        const frame = getFrame(ctx.result ?? null, ctx.time);
        if (!frame) return;

        const omega = ctx.result?.diagnostics.maxValues.omega ?? num(ctx.params['angularSpeed'], 5);
        h.discGroup.rotation.y = (omega * ctx.time) % (Math.PI * 2);
        h.block.position.copy(this.getVisualPosition(frame.position, ctx.params, ctx.result));

        const acceleration = new THREE.Vector3(frame.acceleration?.x ?? 0, 0, -(frame.acceleration?.y ?? 0));
        const velocity = new THREE.Vector3(frame.velocity.x, 0, -frame.velocity.y);
        h.arrowFriction.visible = acceleration.lengthSq() > 0;
        h.arrowVelocity.visible = velocity.lengthSq() > 0;
        if (h.arrowFriction.visible) {
            h.arrowFriction.position.copy(h.block.position);
            h.arrowFriction.setLength(Math.min(0.5, acceleration.length() * 0.08), 0.1, 0.05);
            h.arrowFriction.setDirection(acceleration.normalize());
        }
        if (h.arrowVelocity.visible) {
            h.arrowVelocity.position.copy(h.block.position);
            h.arrowVelocity.setLength(Math.min(0.6, velocity.length() * 0.15), 0.12, 0.06);
            h.arrowVelocity.setDirection(velocity.normalize());
        }
    },

    getVisualPosition(pos) {
        return new THREE.Vector3(pos.x, BLOCK_Y, -pos.y);
    },

    getOrigin(params, result) {
        const initial = result?.trajectories[0]?.[0]?.position ?? { x: num(params['radius'], 0.3), y: 0 };
        return this.getVisualPosition(initial, params, result);
    }
};
