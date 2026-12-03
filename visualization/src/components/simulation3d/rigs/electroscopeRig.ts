/**
 * 验电器与静电实验 3D Rig
 * 覆盖：
 * 1. electroscope: 验电器工作原理（带电量越大，金属箔片张角越大）
 * 2. electrostatic-induction: 静电感应（近端感应异种电荷，远端感应同种电荷）
 * 3. electrostatic-shielding: 静电屏蔽（法拉第金属网罩屏蔽外电场，箔片闭合）
 * 4. coulomb-force-explore: 库仑力与电荷作用
 */
import * as THREE from 'three';
import { SceneRig } from '../EquipmentStage';
import { makeBox, makeCylinder, makeSphere, makeTextSprite, updateTextSprite } from '../primitives';
import { num } from './params';

const WORLD_SCALE = 0.16;

interface ElectroscopeHandles {
    rootGroup: THREE.Group;
    metalBall: THREE.Mesh;
    foilL: THREE.Mesh;
    foilR: THREE.Mesh;
    chargedRod: THREE.Group;
    rodGlow: THREE.Mesh;
    faradayCage: THREE.Mesh;
    groundWireGroup: THREE.Group;
    cavityChargeOrb: THREE.Mesh;
    extFieldGroup: THREE.Group;
    statusLabel: THREE.Sprite;
    dataLabel: THREE.Sprite;
    charge: number;
    shielded: boolean;
    targetAngle: number;
    /** 静电感应模式下的只读快照 (供 2D/3D 同源校验) */
    inductionState?: {
        qNear_uC: number;
        qFar_uC: number;
        thetaDeg: number;
    };
    /** 静电屏蔽模式下的只读快照 (供单测与 2D/3D 同源校验) */
    shieldingState?: {
        externalField: number;
        cavityCharge: number;
        isGrounded: boolean;
        thetaDeg: number;
        qInnerMuC: number;
        qOuterMuC: number;
    };
}

export const electroscopeRig: SceneRig = {
    worldScale: WORLD_SCALE,
    clampToGround: true,

    buildEquipment(scene, params, result) {
        const group = new THREE.Group();

        // 1. 绝缘实木实验底座 (长 1.8m, 宽 1.0m, 高 0.08m)
        const base = makeBox(1.8, 0.08, 1.0, 0x334155, 0.5, 0.3);
        base.position.set(0, 0.04, 0);
        base.receiveShadow = true;
        group.add(base);

        // 2. 经典圆筒金属外壳 (带透明前后观测玻璃窗)
        const shellFrame = new THREE.Mesh(
            new THREE.CylinderGeometry(0.55, 0.55, 0.85, 32, 1, true),
            new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.7, side: THREE.DoubleSide })
        );
        shellFrame.position.set(0, 0.85, 0);
        group.add(shellFrame);

        // 前后两面圆形透明观测视窗
        const glassMat = new THREE.MeshPhysicalMaterial({
            color: 0x93c5fd,
            transparent: true,
            opacity: 0.25,
            roughness: 0.05,
            transmission: 0.9,
            side: THREE.DoubleSide
        });
        const glassFront = new THREE.Mesh(new THREE.CircleGeometry(0.53, 32), glassMat);
        glassFront.position.set(0, 0.85, 0.01);
        group.add(glassFront);

        // 外壳金属支撑脚
        const shellFoot = makeCylinder(0.18, 0.35, 0x1e293b, 0.4, 0.4);
        shellFoot.position.set(0, 0.25, 0);
        group.add(shellFoot);

        // 3. 顶部绝缘塞与金属导电总成
        const insulatorPlug = makeCylinder(0.08, 0.16, 0xf8fafc, 0.2, 0.1);
        insulatorPlug.position.set(0, 1.34, 0);
        group.add(insulatorPlug);

        // 顶部导电金属球 (高反光铬黄铜，半径 0.12m)
        const metalBall = makeSphere(0.12, 0xd97706, { roughness: 0.2, metalness: 0.85 });
        metalBall.position.set(0, 1.55, 0);
        metalBall.castShadow = true;
        group.add(metalBall);

        // 贯穿绝缘套管的中央黄铜导体杆
        const centralRod = makeCylinder(0.016, 0.75, 0xd97706, 0.2, 0.85);
        centralRod.position.set(0, 0.98, 0);
        group.add(centralRod);

        // 4. 双片极轻金箔/铝箔片 (绕底端铰链点张开)
        // 左箔片
        const foilGeo = new THREE.BoxGeometry(0.003, 0.32, 0.08);
        const foilMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3, metalness: 0.7 });
        const foilL = new THREE.Mesh(foilGeo, foilMat);
        foilL.position.set(-0.02, 0.65, 0);
        foilL.castShadow = true;
        group.add(foilL);

        // 右箔片
        const foilR = new THREE.Mesh(foilGeo, foilMat);
        foilR.position.set(0.02, 0.65, 0);
        foilR.castShadow = true;
        group.add(foilR);

        // 5. 侧方带电摩擦棒 (橡胶棒/毛皮摩擦起电)
        const chargedRod = new THREE.Group();
        chargedRod.position.set(-0.75, 1.55, 0);

        const rodBody = makeCylinder(0.025, 0.65, 0x0f172a, 0.6, 0.1);
        rodBody.rotation.z = Math.PI / 3;
        chargedRod.add(rodBody);

        // 棒端发光带电光晕
        const rodGlow = makeSphere(0.06, 0x3b82f6, { emissive: 0x3b82f6, emissiveIntensity: 0.8 });
        rodGlow.position.set(0.24, 0.14, 0);
        chargedRod.add(rodGlow);

        group.add(chargedRod);

        // 6. 可拆卸金属网罩 (法拉第笼屏蔽罩)
        const cageGeo = new THREE.CylinderGeometry(0.65, 0.65, 1.4, 32, 1, true);
        const cageMat = new THREE.MeshStandardMaterial({
            color: 0x94a3b8,
            wireframe: true,
            transparent: true,
            opacity: 0.6,
            roughness: 0.3
        });
        const faradayCage = new THREE.Mesh(cageGeo, cageMat);
        faradayCage.position.set(0, 1.05, 0);
        faradayCage.visible = false;
        group.add(faradayCage);

        // 6b. 接地导线与接地符号 (仅静电屏蔽接地态显示)
        const groundWireGroup = new THREE.Group();
        const wireVert = makeCylinder(0.014, 0.72, 0x10b981, 0.3, 0.5);
        wireVert.position.set(0.75, 0.44, 0);
        groundWireGroup.add(wireVert);
        const wireHoriz = makeCylinder(0.014, 0.14, 0x10b981, 0.3, 0.5);
        wireHoriz.rotation.z = Math.PI / 2;
        wireHoriz.position.set(0.69, 0.8, 0);
        groundWireGroup.add(wireHoriz);
        for (let i = 0; i < 3; i++) {
            const bar = makeBox(0.24 - i * 0.07, 0.02, 0.04, 0x10b981, 0.3, 0.4);
            bar.position.set(0.75, 0.11 - i * 0.035, 0);
            groundWireGroup.add(bar);
        }
        groundWireGroup.visible = false;
        group.add(groundWireGroup);

        // 6c. 空腔内部带电小球 (仅静电屏蔽且 cavityCharge > 0 时显示)
        const cavityChargeOrb = makeSphere(0.075, 0xef4444, {
            emissive: 0xef4444,
            emissiveIntensity: 0.7,
            roughness: 0.25
        });
        cavityChargeOrb.position.set(0, 0.95, 0.22);
        cavityChargeOrb.visible = false;
        group.add(cavityChargeOrb);

        // 6d. 外部均匀电场示意箭头组 (位于金属网罩外侧左右两端)
        const extFieldGroup = new THREE.Group();
        const fieldMat = new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0284c7,
            emissiveIntensity: 0.45,
            roughness: 0.3
        });
        const ys = [0.65, 1.05, 1.45];
        for (const y of ys) {
            for (const xBase of [-1.02, 1.02]) {
                const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 12), fieldMat);
                shaft.rotation.z = -Math.PI / 2;
                shaft.position.set(xBase, y, 0);
                extFieldGroup.add(shaft);

                const head = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.09, 12), fieldMat);
                head.rotation.z = -Math.PI / 2;
                head.position.set(xBase + 0.19, y, 0);
                extFieldGroup.add(head);
            }
        }
        extFieldGroup.visible = false;
        group.add(extFieldGroup);

        // 7. 原理与数据 HUD
        const statusLabel = makeTextSprite('验电器静电实验', '#0f172a', 24, { x: 1.5, y: 0.28 });
        statusLabel.position.set(0, 2.05, 0);
        group.add(statusLabel);

        const dataLabel = makeTextSprite('同种电荷相互排斥，箔片张角 θ ∝ |q|', '#2563eb', 20, { x: 1.8, y: 0.24 });
        dataLabel.position.set(0, 1.85, 0);
        group.add(dataLabel);

        scene.add(group);

        const handles: ElectroscopeHandles = {
            rootGroup: group,
            metalBall,
            foilL,
            foilR,
            chargedRod,
            rodGlow,
            faradayCage,
            groundWireGroup,
            cavityChargeOrb,
            extFieldGroup,
            statusLabel,
            dataLabel,
            charge: 5,
            shielded: false,
            targetAngle: 0.3
        };

        this.updateEquipment(handles, params, result);
        return { group, handles };
    },

    updateEquipment(handles, params, result) {
        const h = handles as ElectroscopeHandles;
        const mv = result?.diagnostics?.maxValues as Record<string, number> | undefined;
        const isInduction =
            'distanceAC' in params || (mv !== undefined && 'qNear_uC' in mv && 'qFar_uC' in mv && 'theta_deg' in mv);
        const isShielding =
            !isInduction &&
            ('externalField' in params ||
                'cavityCharge' in params ||
                'isGrounded' in params ||
                result?.meta?.model === 'electrostatic-shielding');

        if (isShielding) {
            h.inductionState = undefined;
            const externalField = num(params['externalField'] ?? mv?.E, 500);
            const cavityCharge = num(params['cavityCharge'] ?? mv?.cavityChargeMuC, 0);
            const isGrounded =
                mv?.isGrounded !== undefined ? mv.isGrounded >= 0.5 : num(params['isGrounded'], 1) >= 0.5;

            const thetaUngrounded = mv?.thetaUngrounded ?? Math.min(80, externalField * 0.08 + cavityCharge * 6);
            const thetaDeg = mv?.thetaEffective ?? (isGrounded ? 0 : thetaUngrounded);
            const qInnerMuC = mv?.qInnerMuC ?? (cavityCharge === 0 ? 0 : -cavityCharge);
            const qOuterMuC = mv?.qOuterMuC ?? (isGrounded ? 0 : cavityCharge);
            const halfAngleRad = (thetaDeg * Math.PI) / 360;

            h.charge = qOuterMuC;
            h.shielded = isGrounded;
            h.faradayCage.visible = true;
            const cageMat = h.faradayCage.material as THREE.MeshStandardMaterial;
            cageMat.color.setHex(isGrounded ? 0x10b981 : 0x94a3b8);

            h.chargedRod.visible = false;
            h.groundWireGroup.visible = isGrounded;
            h.cavityChargeOrb.visible = cavityCharge > 0;
            if (cavityCharge > 0) {
                const orbScale = THREE.MathUtils.clamp(0.75 + cavityCharge * 0.08, 0.75, 1.55);
                h.cavityChargeOrb.scale.setScalar(orbScale);
            }

            // 外电场在接地与未接地时均存在于金属壳外侧，仅随 externalField 大小缩放/显隐
            h.extFieldGroup.visible = externalField > 0;
            if (externalField > 0) {
                const fieldScale = THREE.MathUtils.clamp(0.55 + (externalField / 1000) * 0.75, 0.55, 1.3);
                h.extFieldGroup.scale.set(fieldScale, 1, 1);
            }

            h.targetAngle = halfAngleRad;
            h.foilL.rotation.z = halfAngleRad;
            h.foilR.rotation.z = -halfAngleRad;
            h.shieldingState = {
                externalField,
                cavityCharge,
                isGrounded,
                thetaDeg,
                qInnerMuC,
                qOuterMuC
            };

            if (h.statusLabel) {
                const statusText = isGrounded
                    ? `🛡️ 接地法拉第笼：金属壁 E=0 | 腔内${cavityCharge > 0 ? '有电荷场(对外屏蔽)' : 'E=0'} | 腔电荷对 q_外 贡献为零`
                    : `⚡ 未接地金属壳：金属壁 E=0 | 腔电荷引起的外壁净电荷=${qOuterMuC > 0 ? '+' : ''}${qOuterMuC.toFixed(1)}μC`;
                updateTextSprite(h.statusLabel, statusText, isGrounded ? '#059669' : '#0f172a', 20);
            }
            if (h.dataLabel) {
                updateTextSprite(
                    h.dataLabel,
                    `E_外=${externalField.toFixed(0)}V/m | q_腔=${cavityCharge.toFixed(1)}μC | 接地=${isGrounded ? '是' : '否'} | θ=${thetaDeg.toFixed(1)}°`,
                    '#2563eb',
                    19
                );
            }
            return;
        }

        h.shieldingState = undefined;
        h.groundWireGroup.visible = false;
        h.cavityChargeOrb.visible = false;
        h.extFieldGroup.visible = false;
        h.chargedRod.visible = true;
        (h.faradayCage.material as THREE.MeshStandardMaterial).color.setHex(0x94a3b8);

        if (isInduction) {
            const chargeC = num(params['chargeC'] ?? mv?.chargeC, 1);
            const distanceAC = num(params['distanceAC'] ?? mv?.distanceAC_cm, 10);
            const separation = num(params['separation'] ?? mv?.separation_cm, 2);
            const dEffFallback = Math.max(0, distanceAC) + 0.5 * Math.max(0, separation);
            const etaFallback = 100 / (100 + dEffFallback * dEffFallback);
            const qSign = chargeC === 0 ? 0 : Math.sign(chargeC);
            const qNearFallback = qSign === 0 ? 0 : -qSign * Math.abs(chargeC) * etaFallback;
            const qFarFallback = qNearFallback === 0 ? 0 : -qNearFallback;

            const qNearUc = mv?.qNear_uC ?? mv?.qNear ?? qNearFallback;
            const qFarUc = mv?.qFar_uC ?? mv?.qFar ?? qFarFallback;
            const thetaDeg = mv?.theta_deg ?? (180 / Math.PI) * Math.atan(1.2 * Math.abs(qNearUc));
            const halfAngleRad = (thetaDeg * Math.PI) / 360;

            h.charge = chargeC;
            h.shielded = false;
            h.faradayCage.visible = false;
            h.rodGlow.visible = chargeC !== 0;
            h.targetAngle = halfAngleRad;
            h.foilL.rotation.z = halfAngleRad;
            h.foilR.rotation.z = -halfAngleRad;
            h.inductionState = { qNear_uC: qNearUc, qFar_uC: qFarUc, thetaDeg };

            // 带电棒随 d_AC 远近移动
            const rodX = -0.45 - THREE.MathUtils.clamp((distanceAC / 100) * 0.65, 0, 0.65);
            h.chargedRod.position.x = rodX;

            const fmtSigned = (v: number) => `${v > 1e-9 ? '+' : ''}${v.toFixed(3)}μC`;
            if (h.statusLabel) {
                updateTextSprite(
                    h.statusLabel,
                    `⚡ 静电感应 (孤立中性导体): q_near=${fmtSigned(qNearUc)} | q_far=${fmtSigned(qFarUc)} (净电荷=0)`,
                    '#0f172a',
                    20
                );
            }
            if (h.dataLabel) {
                updateTextSprite(
                    h.dataLabel,
                    `Q_C=${chargeC.toFixed(1)}μC | d_AC=${distanceAC.toFixed(1)}cm | 箔片张角 θ=${thetaDeg.toFixed(1)}°`,
                    '#2563eb',
                    19
                );
            }
            return;
        }

        h.inductionState = undefined;
        h.rodGlow.visible = true;
        const charge = num(params['charge'] ?? params['chargeC'] ?? params['q'], 5); // μC 或相对电荷
        const shielded = (params['shielded'] ?? params['shield'] ?? 0) === 1;

        h.charge = charge;
        h.shielded = shielded;

        // 法拉第笼屏蔽罩显隐
        h.faradayCage.visible = shielded;

        // 静电平衡箔片张角计算：
        // 若屏蔽罩开启，外电场被完全屏蔽，箔片闭合 (张角 = 0)
        // 否则张角 ∝ |charge| (小角度近似，物理范围 0 ~ 45°)
        const absQ = Math.abs(charge);
        const maxAngleRad = Math.PI / 4; // 45度
        const angleRad = shielded ? 0 : THREE.MathUtils.clamp((absQ / 15) * maxAngleRad, 0.05, maxAngleRad);
        h.targetAngle = angleRad;

        // 静态更新箔片旋转
        h.foilL.rotation.z = angleRad;
        h.foilR.rotation.z = -angleRad;

        if (h.statusLabel) {
            const shieldText = shielded
                ? '🛡️ 法拉第笼屏蔽生效：内部场强 E=0，箔片完全闭合'
                : '⚡ 静电排斥/感应起电进行中';
            updateTextSprite(h.statusLabel, shieldText, shielded ? '#059669' : '#0f172a', 22);
        }

        if (h.dataLabel) {
            const angleDeg = ((angleRad * 180) / Math.PI).toFixed(1);
            updateTextSprite(
                h.dataLabel,
                `带电量 Q=${charge.toFixed(1)}μC | 箔片张角 θ=${angleDeg}° (同种电荷库仑斥力排斥)`,
                '#2563eb',
                19
            );
        }
    },

    onAnimate(handles, ctx) {
        const h = handles as ElectroscopeHandles;
        if (!h.foilL || !h.foilR || h.inductionState || h.shieldingState) return;

        const { time } = ctx;
        if (!h.shielded && h.targetAngle > 1e-4) {
            // 极轻金箔在空气中的微小微抖律动
            const flutter = Math.sin(time * 8) * 0.015;
            const currentAngle = Math.max(0.02, h.targetAngle + flutter);
            h.foilL.rotation.z = currentAngle;
            h.foilR.rotation.z = -currentAngle;

            // 带电棒微幅接近手抖律动
            const rodSway = Math.sin(time * 2) * 0.03;
            h.chargedRod.position.x = -0.75 + rodSway;
        } else {
            h.foilL.rotation.z = 0;
            h.foilR.rotation.z = 0;
        }
    },

    getVisualPosition(pos, _params) {
        return new THREE.Vector3(pos.x * WORLD_SCALE, 0.85 + pos.y * WORLD_SCALE, 0);
    },

    getOrigin(_params) {
        return new THREE.Vector3(0, 0.85, 0);
    }
};
