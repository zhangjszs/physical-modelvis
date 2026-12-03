/**
 * 闭合电路欧姆定律与电路元器件 3D 实验 Rig
 * 覆盖：
 * 1. circuit: 闭合电路欧姆定律 I = E / (R + r)
 * 2. load-voltage: 路端电压随外电阻增大而增大 U = E - Ir
 * 3. bulb-vi: 小灯泡伏安特性（灯丝温度升高，非线性阻值增大）
 * 4. ac-current / security-alarm / light-control-switch: 交流回路与传感器控制电路
 * 包含：标准电路实验箱台面、数显稳压电源、陶瓷线绕滑动变阻器、
 * 发光白炽小灯泡、双数字多用电表（电压表 U / 电流表 I）与闭合回路导线。
 */
import * as THREE from 'three';
import { chartsOf } from 'physics-core';
import { interpSeries } from '../../../rendering/renderingUtils';
import { SceneRig } from '../EquipmentStage';
import { makeBox, makeCylinder, makeTextSprite, updateTextSprite } from '../primitives';
import { num } from './params';

const WORLD_SCALE = 0.16;

interface CircuitHandles {
    rootGroup: THREE.Group;
    bulbMesh: THREE.Mesh;
    bulbGlow: THREE.PointLight;
    sliderMesh: THREE.Mesh;
    lcdVoltage: THREE.Sprite;
    lcdCurrent: THREE.Sprite;
    statusLabel: THREE.Sprite;
    formulaLabel: THREE.Sprite;
    emf: number;
    internalR: number;
    loadR: number;
    currentI: number;
    voltageU: number;
    /** 灯泡基准发光强度 (供 onAnimate 做微幅脉冲，避免每帧累乘漂移) */
    baseEmissiveIntensity: number;
    /** 光控开关模式下的只读状态快照 (供单测与 2D/3D 同源校验) */
    lightControlState?: {
        lightIntensity: number;
        vB: number;
        rLdr: number;
        criticalLux: number;
        transistorOn: boolean;
        lightOn: boolean;
    };
    /** 路端电压扫阻模式配置 (供 onAnimate 驱动实时扫阻动画) */
    loadVoltageSweep?: {
        emf: number;
        internalR: number;
        rMin: number;
        rMax: number;
        duration: number;
        lastRenderedR: number;
    };
}

function formatResistance(ohms: number): string {
    return ohms >= 1000 ? `${(ohms / 1000).toFixed(2)}kΩ` : `${ohms.toFixed(1)}Ω`;
}

/** 根据 circuit / bulb-vi 场景参数计算等效外电阻 (仅在无 SimulationResult 时兜底) */
function fallbackEquivalentResistance(params: Record<string, number>): number {
    if ('r1' in params) {
        let req = Math.max(0.01, num(params['r1'], 10));
        if ('r2' in params) {
            const r2 = Math.max(0.01, num(params['r2'], 10));
            const r2Series = num(params['r2conn'], 1) >= 0.5;
            req = r2Series ? req + r2 : 1 / (1 / req + 1 / r2);
        }
        const r3 = num(params['r3'], 0);
        if (r3 > 0) {
            const r3Series = num(params['r3conn'], 1) >= 0.5;
            req = r3Series ? req + r3 : 1 / (1 / req + 1 / r3);
        }
        return req;
    }
    if ('R_bulb' in params) {
        return Math.max(0.01, num(params['R_bulb'], 10));
    }
    return Math.max(0.01, num(params['loadR'] ?? params['R'] ?? params['resistance'], 10.0));
}

/** 光控开关兜底饱和幂律计算 (仅当外部未传入 SimulationResult 时使用) */
function fallbackLightControl(params: Record<string, number>) {
    const L = num(params['lightIntensity'], 0.5);
    const Rfix = num(params['Rfix'], 10000);
    const E = num(params['Esupply'], 12);
    const VbeOn = 0.7;
    const Rdark = 1e6;
    const calibRCrit = (10000 * 0.7) / (12 - 0.7);
    const lKnee = 10 / Math.pow(Rdark / calibRCrit - 1, 1 / 0.7);
    const rLdr = Rdark / (1 + Math.pow(Math.max(0, L) / lKnee, 0.7));
    const vB = rLdr + Rfix > 0 ? (E * rLdr) / (rLdr + Rfix) : 0;
    const rCrit = E > VbeOn ? (Rfix * VbeOn) / (E - VbeOn) : Infinity;
    const criticalLux = rCrit > 0 && rCrit < Rdark ? lKnee * Math.pow(Rdark / rCrit - 1, 1 / 0.7) : 0;
    const transistorOn = vB >= VbeOn;
    return { L, Rfix, E, VbeOn, rLdr, vB, criticalLux, transistorOn, lightOn: transistorOn };
}

export const circuitRig: SceneRig = {
    worldScale: WORLD_SCALE,
    clampToGround: true,

    buildEquipment(scene, params, result) {
        const group = new THREE.Group();

        // 1. 标准电学实验箱台面 (长 2.8m, 宽 1.6m, 厚 0.08m)
        const board = makeBox(2.8, 0.08, 1.6, 0x1e293b, 0.5, 0.3);
        board.position.set(0, 0.04, 0);
        board.receiveShadow = true;
        group.add(board);

        // 台面防静电绝缘面板
        const matPlate = makeBox(2.68, 0.008, 1.48, 0x334155, 0.6, 0.1);
        matPlate.position.set(0, 0.084, 0);
        group.add(matPlate);

        // 2. 直流稳压电源模块 (位于左后方 (-0.9, 0.28, -0.4))
        const psuBox = makeBox(0.65, 0.36, 0.45, 0x0f172a, 0.4, 0.4);
        psuBox.position.set(-0.9, 0.26, -0.4);
        psuBox.castShadow = true;
        group.add(psuBox);

        // 电源前面板红色/黑色接线柱
        const termRed = makeCylinder(0.02, 0.05, 0xef4444, 0.3, 0.8);
        termRed.rotation.x = Math.PI / 2;
        termRed.position.set(-0.75, 0.22, -0.17);
        group.add(termRed);

        const termBlack = makeCylinder(0.02, 0.05, 0x1e293b, 0.3, 0.8);
        termBlack.rotation.x = Math.PI / 2;
        termBlack.position.set(-0.65, 0.22, -0.17);
        group.add(termBlack);

        // 3. 线绕式滑动变阻器 (位于后中央 (0.1, 0.2, -0.4))
        const rheoBase = makeBox(0.9, 0.05, 0.28, 0x475569, 0.4, 0.3);
        rheoBase.position.set(0.1, 0.11, -0.4);
        group.add(rheoBase);

        // 陶瓷绝缘管身
        const coilTube = makeCylinder(0.065, 0.75, 0xca8a04, 0.35, 0.6);
        coilTube.rotation.z = Math.PI / 2;
        coilTube.position.set(0.1, 0.2, -0.4);
        group.add(coilTube);

        // 金属滑杆与滑动触头
        const slideRod = makeCylinder(0.012, 0.78, 0xd1d5db, 0.2, 0.9);
        slideRod.rotation.z = Math.PI / 2;
        slideRod.position.set(0.1, 0.3, -0.4);
        group.add(slideRod);

        const sliderMesh = makeBox(0.08, 0.14, 0.14, 0x1e293b, 0.4, 0.5);
        sliderMesh.position.set(0.1, 0.25, -0.4);
        sliderMesh.castShadow = true;
        group.add(sliderMesh);

        // 4. 标准小灯泡座与发光小灯泡 (位于右前 (0.85, 0.18, 0.3))
        const socket = makeCylinder(0.12, 0.08, 0x475569, 0.4, 0.4);
        socket.position.set(0.85, 0.12, 0.3);
        group.add(socket);

        // 透明玻璃泡壳
        const bulbGeo = new THREE.SphereGeometry(0.12, 32, 32);
        const bulbMat = new THREE.MeshStandardMaterial({
            color: 0xfef08a,
            roughness: 0.1,
            metalness: 0.1,
            emissive: new THREE.Color(0xfacc15),
            emissiveIntensity: 0.8
        });
        const bulbMesh = new THREE.Mesh(bulbGeo, bulbMat);
        bulbMesh.position.set(0.85, 0.26, 0.3);
        group.add(bulbMesh);

        // 小灯泡发散点光源
        const bulbGlow = new THREE.PointLight(0xfef08a, 4, 3.5);
        bulbGlow.position.set(0.85, 0.3, 0.3);
        group.add(bulbGlow);

        // 5. 闸刀开关 (位于左前 (-0.9, 0.14, 0.3))
        const switchBase = makeBox(0.35, 0.04, 0.2, 0x475569, 0.5, 0.2);
        switchBase.position.set(-0.9, 0.1, 0.3);
        group.add(switchBase);

        const switchBlade = makeBox(0.02, 0.03, 0.25, 0xd97706, 0.3, 0.85);
        switchBlade.position.set(-0.9, 0.14, 0.3);
        group.add(switchBlade);

        // 6. 双数字多用电表：电压表 U (前中偏左) 与 电流表 I (前中偏右)
        const makeMeter = (xPos: number, title: string, initVal: string, color: string) => {
            const meterBody = makeBox(0.42, 0.12, 0.35, 0x0f172a, 0.4, 0.4);
            meterBody.position.set(xPos, 0.14, 0.3);
            meterBody.castShadow = true;
            group.add(meterBody);

            const titleSprite = makeTextSprite(title, '#94a3b8', 22, { x: 0.35, y: 0.16 });
            titleSprite.position.set(xPos, 0.22, 0.2);
            group.add(titleSprite);

            const valSprite = makeTextSprite(initVal, color, 28, { x: 0.42, y: 0.18 });
            valSprite.position.set(xPos, 0.22, 0.36);
            group.add(valSprite);

            return valSprite;
        };

        const lcdVoltage = makeMeter(-0.35, '电压表 U', '12.0 V', '#38bdf8');
        const lcdCurrent = makeMeter(0.25, '电流表 I', '1.50 A', '#4ade80');

        // 7. 连接导线 (红/黑闭合回路导线)
        const wireMatRed = new THREE.LineBasicMaterial({ color: 0xef4444, linewidth: 2 });
        const wireMatBlack = new THREE.LineBasicMaterial({ color: 0x0f172a, linewidth: 2 });

        const ptsRed = [
            new THREE.Vector3(-0.75, 0.22, -0.17),
            new THREE.Vector3(-0.35, 0.1, -0.4),
            new THREE.Vector3(0.45, 0.1, -0.4),
            new THREE.Vector3(0.85, 0.12, 0.2)
        ];
        const wireRed = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ptsRed), wireMatRed);
        group.add(wireRed);

        const ptsBlack = [
            new THREE.Vector3(0.85, 0.12, 0.4),
            new THREE.Vector3(0.45, 0.1, 0.3),
            new THREE.Vector3(-0.15, 0.1, 0.3),
            new THREE.Vector3(-0.75, 0.1, 0.3),
            new THREE.Vector3(-0.65, 0.22, -0.17)
        ];
        const wireBlack = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ptsBlack), wireMatBlack);
        group.add(wireBlack);

        // 8. 原理与数据 HUD
        const statusLabel = makeTextSprite('闭合电路欧姆定律', '#0f172a', 24, { x: 1.5, y: 0.28 });
        statusLabel.position.set(0, 1.45, 0);
        group.add(statusLabel);

        const formulaLabel = makeTextSprite('I = E / (R + r) | U = E - Ir', '#2563eb', 20, { x: 1.8, y: 0.24 });
        formulaLabel.position.set(0, 1.25, 0);
        group.add(formulaLabel);

        scene.add(group);

        const handles: CircuitHandles = {
            rootGroup: group,
            bulbMesh,
            bulbGlow,
            sliderMesh,
            lcdVoltage,
            lcdCurrent,
            statusLabel,
            formulaLabel,
            emf: 12,
            internalR: 1,
            loadR: 10,
            currentI: 1.09,
            voltageU: 10.91,
            baseEmissiveIntensity: 0.8
        };

        this.updateEquipment(handles, params, result);
        return { group, handles };
    },

    updateEquipment(handles, params, result) {
        const h = handles as CircuitHandles;
        const mv = result?.diagnostics?.maxValues as Record<string, number> | undefined;
        const isLightControl =
            'lightIntensity' in params || (mv !== undefined && 'lightOnFlag' in mv && 'vB' in mv && 'rLdr' in mv);

        if (isLightControl) {
            h.loadVoltageSweep = undefined;
            const fb = fallbackLightControl(params);
            const L = mv?.lightIntensity ?? fb.L;
            const E = mv?.Esupply ?? fb.E;
            const Rfix = mv?.Rfix ?? fb.Rfix;
            const VbeOn = mv?.VbeOn ?? fb.VbeOn;
            const rLdr = mv?.rLdr ?? fb.rLdr;
            const vB = mv?.vB ?? fb.vB;
            const criticalLux = mv?.criticalLux ?? fb.criticalLux;
            const transistorOn = mv?.transistorOnFlag !== undefined ? mv.transistorOnFlag === 1 : fb.transistorOn;
            const lightOn = mv?.lightOnFlag !== undefined ? mv.lightOnFlag === 1 : transistorOn;

            h.emf = E;
            h.loadR = Rfix;
            h.voltageU = vB;
            h.currentI = lightOn ? 1 : 0;
            h.lightControlState = { lightIntensity: L, vB, rLdr, criticalLux, transistorOn, lightOn };

            // 滑头按 log10(Rfix) 映射 (1kΩ ~ 1MΩ)
            const logFrac = THREE.MathUtils.clamp((Math.log10(Math.max(1000, Rfix)) - 3) / 3, 0, 1);
            h.sliderMesh.position.x = -0.25 + logFrac * 0.7;

            // 路灯小灯泡与引擎 lightOnFlag 严格同源
            const glowFactor = lightOn ? 1.6 : 0.0;
            h.baseEmissiveIntensity = glowFactor;
            (h.bulbMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = glowFactor;
            h.bulbGlow.intensity = lightOn ? 6.0 : 0.0;

            const rText = rLdr >= 1e3 ? `${(rLdr / 1e3).toFixed(1)}kΩ` : `${rLdr.toFixed(1)}Ω`;
            if (h.lcdVoltage) {
                updateTextSprite(h.lcdVoltage, `V_B ${vB.toFixed(2)} V`, '#38bdf8', 26);
            }
            if (h.lcdCurrent) {
                updateTextSprite(h.lcdCurrent, `L_c ${criticalLux.toFixed(1)} lx`, '#4ade80', 26);
            }
            if (h.statusLabel) {
                updateTextSprite(
                    h.statusLabel,
                    `光控开关 | L=${L.toFixed(1)}lx | L_crit=${criticalLux.toFixed(1)}lx | 路灯${lightOn ? '亮' : '灭'}`,
                    '#0f172a',
                    22
                );
            }
            if (h.formulaLabel) {
                updateTextSprite(
                    h.formulaLabel,
                    `V_B=${vB.toFixed(2)}V (${transistorOn ? '≥' : '<'}${VbeOn.toFixed(1)}V 三极管${transistorOn ? '导通' : '截止'}) | R_LDR=${rText}`,
                    '#2563eb',
                    19
                );
            }
            return;
        }

        h.lightControlState = undefined;
        const isLoadVoltage =
            'loadRMin' in params ||
            'loadRMax' in params ||
            (mv !== undefined && 'loadResistanceMin' in mv && 'loadResistanceMax' in mv);

        if (isLoadVoltage) {
            const emf = num(mv?.emf ?? params['emf'], 12);
            const r = Math.max(0, num(mv?.internalResistance ?? params['internalResistance'] ?? params['r'], 2));
            const rMin = Math.max(0.1, num(mv?.loadResistanceMin ?? params['loadRMin'], 1));
            const rMaxFallback = Math.max(rMin * 1.01, num(params['loadRMax'], 10) * 1000);
            const rMax = Math.max(rMin * 1.01, num(mv?.loadResistanceMax, rMaxFallback));
            const duration = Math.max(0.5, num(params['duration'], 5));

            // 初始工作点取对数几何中点 R0 = sqrt(Rmin * Rmax)，与 LoadVoltageModel 对齐
            const R0 = Math.sqrt(rMin * rMax);
            const I0 = mv?.operatingCurrent ?? emf / Math.max(0.01, R0 + r);
            const U0 = mv?.operatingVoltage ?? I0 * R0;
            const power = I0 * U0;

            h.emf = emf;
            h.internalR = r;
            h.loadR = R0;
            h.currentI = I0;
            h.voltageU = U0;
            h.loadVoltageSweep = { emf, internalR: r, rMin, rMax, duration, lastRenderedR: R0 };

            // 几何中点对应滑头中位 (frac = 0.5)
            h.sliderMesh.position.x = -0.25 + 0.5 * 0.7;

            const glowFactor = THREE.MathUtils.clamp(power / 30, 0.05, 1.8);
            h.baseEmissiveIntensity = glowFactor;
            (h.bulbMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = glowFactor;
            h.bulbGlow.intensity = glowFactor * 5.0;

            if (h.lcdVoltage) {
                updateTextSprite(h.lcdVoltage, `${U0.toFixed(2)} V`, '#38bdf8', 28);
            }
            if (h.lcdCurrent) {
                updateTextSprite(h.lcdCurrent, `${I0.toFixed(3)} A`, '#4ade80', 28);
            }
            if (h.statusLabel) {
                updateTextSprite(
                    h.statusLabel,
                    `路端电压扫阻 E=${emf.toFixed(1)}V | 内阻 r=${r.toFixed(1)}Ω | R=${formatResistance(R0)} (${formatResistance(rMin)}~${formatResistance(rMax)})`,
                    '#0f172a',
                    20
                );
            }
            if (h.formulaLabel) {
                updateTextSprite(
                    h.formulaLabel,
                    `I=E/(R+r)=${I0.toFixed(3)}A | U=E-Ir=${U0.toFixed(2)}V | P=${power.toFixed(2)}W`,
                    '#2563eb',
                    19
                );
            }
            return;
        }

        h.loadVoltageSweep = undefined;
        const emf = num(mv?.emf ?? params['emf'] ?? params['voltage'], 12); // V
        const r = Math.max(
            0,
            num(mv?.internalResistance ?? params['internalResistance'] ?? params['internalR'] ?? params['r'], 1.0)
        ); // Ω
        const R = Math.max(0.01, num(mv?.equivalentResistance ?? fallbackEquivalentResistance(params), 10.0)); // Ω

        h.emf = emf;
        h.internalR = r;
        h.loadR = R;

        // 优先消费引擎 CircuitModel 求解结果；无结果时按闭合电路欧姆定律兜底
        const I = mv?.current ?? emf / Math.max(0.01, R + r);
        const U = mv?.terminalVoltage ?? I * R;
        const power = mv?.outputPower ?? I * U;
        h.currentI = I;
        h.voltageU = U;

        // 滑动变阻器滑头位置随 R 对数映射 (0.5 Ω ~ 200 Ω → -0.25 ~ 0.45)，覆盖串并联与灯泡阻值范围
        const logSpan = Math.log10(400); // log10(200 / 0.5)
        const sliderFrac = THREE.MathUtils.clamp(Math.log10(Math.max(0.5, R) / 0.5) / logSpan, 0, 1);
        h.sliderMesh.position.x = -0.25 + sliderFrac * 0.7;

        // 小灯泡亮度 ∝ P = I * U
        const glowFactor = THREE.MathUtils.clamp(power / 30, 0.05, 1.8);
        h.baseEmissiveIntensity = glowFactor;
        (h.bulbMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = glowFactor;
        h.bulbGlow.intensity = glowFactor * 5.0;

        // 数字表屏幕刷新
        if (h.lcdVoltage) {
            updateTextSprite(h.lcdVoltage, `${U.toFixed(2)} V`, '#38bdf8', 28);
        }
        if (h.lcdCurrent) {
            updateTextSprite(h.lcdCurrent, `${I.toFixed(2)} A`, '#4ade80', 28);
        }

        const rLabel = 'R_bulb' in params ? `R₀=${formatResistance(R)}` : `R_eq=${formatResistance(R)}`;
        if (h.statusLabel) {
            updateTextSprite(
                h.statusLabel,
                `电源电动势 E=${emf.toFixed(1)}V | 内阻 r=${r.toFixed(1)}Ω | 负载电阻 ${rLabel}`,
                '#0f172a',
                22
            );
        }

        if (h.formulaLabel) {
            updateTextSprite(
                h.formulaLabel,
                `电流 I=E/(R+r)=${I.toFixed(2)}A | 路端电压 U=E-Ir=${U.toFixed(2)}V (功率 P=${power.toFixed(2)}W)`,
                '#2563eb',
                19
            );
        }
    },

    onAnimate(handles, ctx) {
        const h = handles as CircuitHandles;
        if (!h.bulbMesh) return;

        const { time, result } = ctx;
        if (h.loadVoltageSweep) {
            const sweep = h.loadVoltageSweep;
            const frac = THREE.MathUtils.clamp(time / sweep.duration, 0, 1);
            const R = sweep.rMin * Math.pow(sweep.rMax / sweep.rMin, frac);

            const charts = result ? chartsOf(result, 'load-voltage') : undefined;
            const engU = interpSeries(charts?.U_R, R);
            const engI = interpSeries(charts?.I_R, R);
            const I =
                engI !== undefined && Number.isFinite(engI) ? engI : sweep.emf / Math.max(0.01, R + sweep.internalR);
            const U = engU !== undefined && Number.isFinite(engU) ? engU : I * R;
            const power = I * U;

            h.loadR = R;
            h.currentI = I;
            h.voltageU = U;
            h.sliderMesh.position.x = -0.25 + frac * 0.7;

            const glowFactor = THREE.MathUtils.clamp(power / 30, 0.05, 1.8);
            h.baseEmissiveIntensity = glowFactor;
            (h.bulbMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = glowFactor;
            h.bulbGlow.intensity = glowFactor * 5.0;

            if (Math.abs(R - sweep.lastRenderedR) / Math.max(0.1, sweep.lastRenderedR) > 0.01 || time === 0) {
                sweep.lastRenderedR = R;
                if (h.lcdVoltage) {
                    updateTextSprite(h.lcdVoltage, `${U.toFixed(2)} V`, '#38bdf8', 28);
                }
                if (h.lcdCurrent) {
                    updateTextSprite(h.lcdCurrent, `${I.toFixed(3)} A`, '#4ade80', 28);
                }
                if (h.statusLabel) {
                    updateTextSprite(
                        h.statusLabel,
                        `路端电压扫阻 E=${sweep.emf.toFixed(1)}V | 内阻 r=${sweep.internalR.toFixed(1)}Ω | R=${formatResistance(R)}`,
                        '#0f172a',
                        21
                    );
                }
                if (h.formulaLabel) {
                    updateTextSprite(
                        h.formulaLabel,
                        `I=E/(R+r)=${I.toFixed(3)}A | U=E-Ir=${U.toFixed(2)}V | P=${power.toFixed(2)}W`,
                        '#2563eb',
                        19
                    );
                }
            }
            return;
        }

        // 电流流动微脉冲律动 (基于基准亮度，熄灯态保持 0)
        const pulse = 1.0 + Math.sin(time * 5) * 0.03;
        (h.bulbMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = h.baseEmissiveIntensity * pulse;
    },

    getVisualPosition(pos, _params) {
        return new THREE.Vector3(pos.x * WORLD_SCALE, 0.2 + pos.y * WORLD_SCALE, 0);
    },

    getOrigin(_params) {
        return new THREE.Vector3(0, 0.2, 0);
    }
};
