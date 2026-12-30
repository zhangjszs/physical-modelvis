/**
 * M11 Wave 2 (#179/#180/#181/#182) 2D/3D 与引擎单一真源一致性回归测试
 */
import * as THREE from 'three';
import { describe, it, expect, beforeAll } from 'vitest';
import { loadAllScenes, getSceneSync } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { drawLightControlSwitchScene } from '../../src/rendering/sensorApplicationScenes';
import { drawElectrostaticInductionScene } from '../../src/rendering/electrostaticFieldScenes';
import { drawInterferenceScene, drawThinFilmScene } from '../../src/rendering/waveOptScenes';
import { circuitRig } from '../../src/components/simulation3d/rigs/circuitRig';
import { electroscopeRig } from '../../src/components/simulation3d/rigs/electroscopeRig';
import { waveOpticsRig } from '../../src/components/simulation3d/rigs/waveOpticsRig';
import { loadSceneRig } from '../../src/components/simulation3d/rigs';
import { createRecordingCanvas } from '../utils/canvasMock';

describe('M11 Wave 2: 2D/3D 与引擎单一真源回归', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });

    describe('#179 light-control-switch: 2D/3D/引擎在 L=0/0.5/5/20/1000 状态严格一致', () => {
        it('场景移除无效 threshold 滑块，L=0/0.5/5/20/1000 2D 与 3D 消费引擎 maxValues 一致', () => {
            const sc = getSceneSync('light-control-switch')!;
            expect(sc).toBeDefined();
            expect(sc.parameters.some(p => p.name === 'threshold')).toBe(false);

            const cases = [
                { L: 0, expectOn: true },
                { L: 0.5, expectOn: true },
                { L: 5, expectOn: true },
                { L: 20, expectOn: false },
                { L: 1000, expectOn: false }
            ];

            for (const { L, expectOn } of cases) {
                const params = { lightIntensity: L, Rfix: 10000, Esupply: 12, duration: 24 };
                const { result, error } = runSceneSimulation(sc, params);
                expect(error).toBeNull();
                const mv = result!.diagnostics.maxValues as Record<string, number>;
                expect(mv.lightOnFlag === 1).toBe(expectOn);
                expect(mv.criticalLux).toBeCloseTo(10, 4);

                // 2D 渲染验证
                const rec = createRecordingCanvas({ width: 900, height: 600 });
                drawLightControlSwitchScene({
                    ctx: rec.ctx,
                    width: 900,
                    height: 600,
                    isDark: true,
                    params,
                    simulationResult: result,
                    currentTime: 0
                });
                const joined = rec.texts.join(' ');
                expect(joined).toContain('L_crit');
                expect(joined).toContain(`V_B = ${mv.vB?.toFixed(2)} V`);
                expect(joined).toContain(expectOn ? '灯亮' : '灯灭');
                expect(joined).toContain(expectOn ? 'NPN 导通' : 'NPN 截止');

                // 3D circuitRig 光控分支验证
                const threeScene = new THREE.Scene();
                const built = circuitRig.buildEquipment(threeScene, params, result);
                const h = built.handles as {
                    bulbGlow: THREE.PointLight;
                    bulbMesh: THREE.Mesh;
                    lightControlState?: {
                        vB: number;
                        criticalLux: number;
                        transistorOn: boolean;
                        lightOn: boolean;
                    };
                };
                expect(h.lightControlState).toBeDefined();
                expect(h.lightControlState!.lightOn).toBe(expectOn);
                expect(h.lightControlState!.transistorOn).toBe(expectOn);
                expect(h.lightControlState!.vB).toBeCloseTo(mv.vB as number, 6);
                expect(h.lightControlState!.criticalLux).toBeCloseTo(mv.criticalLux as number, 6);
                if (expectOn) {
                    expect(h.bulbGlow.intensity).toBeGreaterThan(0);
                    expect((h.bulbMesh.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(0);
                } else {
                    expect(h.bulbGlow.intensity).toBe(0);
                    expect((h.bulbMesh.material as THREE.MeshStandardMaterial).emissiveIntensity).toBe(0);
                }
            }
        });
    });

    it('#179 把电源、定值电阻、基极节点、LDR 与地线按分压电路连接', () => {
        const rec = createRecordingCanvas();
        drawLightControlSwitchScene({
            ctx: rec.ctx,
            width: 900,
            height: 600,
            isDark: true,
            params: {},
            simulationResult: null,
            currentTime: 0
        });

        const pathPoints = rec.calls
            .filter(({ name }) => name === 'moveTo' || name === 'lineTo')
            .map(({ name, args }) => [name, ...args]);
        const top = 600 * 0.18 + 54;
        const below = 600 * 0.18 + 107;
        const start = 900 * 0.04;
        expect(rec.filter('strokeRect').map(({ args }) => args)).toEqual(
            expect.arrayContaining([
                [start + 58, top - 10, 44, 20],
                [start + 182, top - 10, 44, 20]
            ])
        );
        expect(pathPoints).toEqual(
            expect.arrayContaining([
                ['moveTo', start + 22, top - 18],
                ['lineTo', start + 58, top],
                ['moveTo', start + 102, top],
                ['lineTo', start + 182, top],
                ['moveTo', start + 226, top],
                ['lineTo', start + 256, top + 34],
                ['moveTo', start + 142, top],
                ['lineTo', start + 142, below]
            ])
        );
        expect(rec.filter('arc').map(({ args }) => args.slice(0, 3))).toContainEqual([start + 142, top, 4]);
        expect(pathPoints).toContainEqual(['moveTo', start + 247, top + 34]);
    });

    describe('#180 electrostatic-induction: 2D/3D 消费引擎等量异号感应电荷与有界箔片张角', () => {
        it('默认正电荷、负电荷与零电量下 2D 与 3D 同源消费引擎 q_near/q_far/theta_deg', () => {
            const sc = getSceneSync('electrostatic-induction')!;
            expect(sc).toBeDefined();

            for (const [chargeC, separation, distanceAC] of [
                [1, 2, 10],
                [100, 0.5, 0.5],
                [-2, 2, 10],
                [0, 2, 10]
            ] as const) {
                const params = { chargeC, separation, distanceAC, duration: 5 };
                const { result, error } = runSceneSimulation(sc, params);
                expect(error).toBeNull();
                const mv = result!.diagnostics.maxValues as Record<string, number>;
                const qNearUc = mv.qNear_uC!;
                const qFarUc = mv.qFar_uC!;
                const thetaDeg = mv.theta_deg!;
                expect(Number.isFinite(qNearUc)).toBe(true);
                expect(Number.isFinite(qFarUc)).toBe(true);
                expect(Number.isFinite(thetaDeg)).toBe(true);
                expect(Math.abs(qNearUc + qFarUc)).toBeLessThan(1e-12);
                expect(thetaDeg).toBeGreaterThanOrEqual(0);
                expect(thetaDeg).toBeLessThan(90);

                // 2D 渲染消费引擎真源
                const rec = createRecordingCanvas({ width: 900, height: 600 });
                drawElectrostaticInductionScene({
                    ctx: rec.ctx,
                    width: 900,
                    height: 600,
                    isDark: true,
                    params,
                    simulationResult: result,
                    currentTime: 0
                });
                const joined = rec.texts.join(' ');
                expect(joined).toContain(`${thetaDeg.toFixed(1)}°`);
                expect(joined).toContain('净电荷 = 0.000 μC');

                const pivotX = 900 * 0.42 + 18;
                const pivotY = 600 * 0.46 + 23;
                const leafDirections = rec.calls.flatMap(({ name, args }, index) => {
                    if (name !== 'moveTo' || args[0] !== pivotX || args[1] !== pivotY) return [];
                    const endpoint = rec.calls[index + 1];
                    const [x, y] = endpoint?.args ?? [];
                    return endpoint?.name === 'lineTo' && typeof x === 'number' && typeof y === 'number'
                        ? [new THREE.Vector2(x - pivotX, y - pivotY)]
                        : [];
                });
                expect(leafDirections).toHaveLength(2);
                expect((leafDirections[0]!.angleTo(leafDirections[1]!) * 180) / Math.PI).toBeCloseTo(thetaDeg, 5);
                if (chargeC === 0) {
                    expect(rec.filter('arc').some(({ args }) => args[2] === 20)).toBe(false);
                }

                // 3D electroscopeRig 感应分支消费引擎真源
                const threeScene = new THREE.Scene();
                const built = electroscopeRig.buildEquipment(threeScene, params, result);
                const h = built.handles as {
                    foilL: THREE.Mesh;
                    foilR: THREE.Mesh;
                    inductionState?: { qNear_uC: number; qFar_uC: number; thetaDeg: number };
                };
                expect(h.inductionState).toBeDefined();
                expect(h.inductionState!.qNear_uC).toBeCloseTo(qNearUc, 6);
                expect(h.inductionState!.qFar_uC).toBeCloseTo(qFarUc, 6);
                expect(Math.abs(h.inductionState!.qNear_uC + h.inductionState!.qFar_uC)).toBeLessThan(1e-12);
                expect(h.inductionState!.thetaDeg).toBeCloseTo(thetaDeg, 6);
                const baseDirection = new THREE.Vector3(0, -1, 0);
                const measureAngle = () =>
                    (baseDirection
                        .clone()
                        .applyQuaternion(h.foilL.quaternion)
                        .angleTo(baseDirection.clone().applyQuaternion(h.foilR.quaternion)) *
                        180) /
                    Math.PI;
                expect(measureAngle()).toBeCloseTo(thetaDeg, 5);
                for (const time of [0, Math.PI / 16, 2.5]) {
                    electroscopeRig.onAnimate?.(h, { time, ballPos: new THREE.Vector3(), params, result });
                    expect(measureAngle()).toBeCloseTo(thetaDeg, 5);
                }
            }
        });
    });

    describe('#181 interference: 单缝前插透明薄片 2D/3D 条纹平移同源回归', () => {
        it('预设已改名「单缝加薄片」，2D 绘制薄片并输出 Δx，3D fringeGroup 同向平移且 Δy 不变', () => {
            const sc = getSceneSync('interference')!;
            expect(sc).toBeDefined();
            const filmPreset = sc.presets?.find(p => p.id === 'thin-film');
            expect(filmPreset?.name).toBe('单缝加薄片');

            const baseParams = { wavelength: 600, slitSep: 0.5, screenDist: 2.0, filmThickness: 0, filmN: 1.38 };
            const filmParams = { wavelength: 600, slitSep: 0.5, screenDist: 2.0, filmThickness: 0.5, filmN: 1.38 };
            const baseSim = runSceneSimulation(sc, baseParams);
            const filmSim = runSceneSimulation(sc, filmParams);
            expect(baseSim.error).toBeNull();
            expect(filmSim.error).toBeNull();

            const mvFilm = filmSim.result!.diagnostics.maxValues as Record<string, number>;
            expect(mvFilm.deltaYmm).toBeCloseTo(2.4, 5);
            expect(mvFilm.fringeShiftMm).toBeCloseTo(0.76, 5);

            // 2D 渲染检查：无旧错误文案，展示薄片与 Δx=+0.76mm
            const recFilm = createRecordingCanvas({ width: 900, height: 600 });
            drawInterferenceScene({
                ctx: recFilm.ctx,
                width: 900,
                height: 600,
                isDark: true,
                params: filmParams,
                simulationResult: filmSim.result,
                currentTime: 0
            });
            const joined = recFilm.texts.join(' ');
            expect(joined).not.toContain('薄膜干涉叠加');
            expect(joined).toContain('薄片 n=1.38');
            expect(joined).toContain('0.76mm');

            // 3D waveOpticsRig 检查：无薄片隐藏薄片且中央条纹 y=0；有薄片显示薄片且中央条纹向 +y 平移
            const sceneBase = new THREE.Scene();
            const builtBase = waveOpticsRig.buildEquipment(sceneBase, baseParams, baseSim.result);
            const hBase = builtBase.handles as {
                filmSlab: THREE.Mesh;
                fringeGroup: THREE.Group;
                interferenceState?: { deltaYmm: number; fringeShiftMm: number; hasFilm: boolean; shiftY: number };
            };
            expect(hBase.filmSlab.visible).toBe(false);
            expect(hBase.interferenceState?.hasFilm).toBe(false);
            expect(hBase.fringeGroup.children[7]!.position.y).toBeCloseTo(0, 6);

            const sceneFilm = new THREE.Scene();
            const builtFilm = waveOpticsRig.buildEquipment(sceneFilm, filmParams, filmSim.result);
            const hFilm = builtFilm.handles as typeof hBase;
            expect(hFilm.filmSlab.visible).toBe(true);
            expect(hFilm.interferenceState?.hasFilm).toBe(true);
            expect(hFilm.interferenceState?.deltaYmm).toBeCloseTo(2.4, 5);
            expect(hFilm.interferenceState?.fringeShiftMm).toBeCloseTo(0.76, 5);
            expect(hFilm.interferenceState!.shiftY).toBeGreaterThan(0);
            expect(hFilm.fringeGroup.children[7]!.position.y).toBeCloseTo(hFilm.interferenceState!.shiftY, 6);

            const edgeParams = { wavelength: 380, slitSep: 0.1, screenDist: 5, filmThickness: 2, filmN: 2.5 };
            for (const input of [baseParams, { ...filmParams, filmN: 1 }, filmParams, edgeParams]) {
                const simulation = runSceneSimulation(sc, input);
                expect(simulation.error).toBeNull();
                const result = simulation.result!;
                const { filmShiftOrders, deltaYmm } = result.diagnostics.maxValues;
                const rec = createRecordingCanvas();
                drawInterferenceScene({
                    ctx: rec.ctx,
                    width: 900,
                    height: 600,
                    isDark: true,
                    params: input,
                    simulationResult: result,
                    currentTime: 0
                });
                const slab = rec.filter('strokeRect').find(({ args }) => args[3] === 16);
                expect(slab !== undefined).toBe(input.filmThickness > 0 && input.filmN > 1);
                if (slab) {
                    const [x, y, width, height] = slab.args.map(Number) as [number, number, number, number];
                    // 双缝几何从同一帧的缝孔圆心反推（S₁/S₂ 圆弧半径 2.4 px），不硬编码布局常量。
                    const slitArcs = rec
                        .filter('arc')
                        .filter(({ args }) => args[2] === 2.4)
                        .map(({ args }) => ({ x: Number(args[0]), y: Number(args[1]) }));
                    expect(slitArcs).toHaveLength(2);
                    const slitX = slitArcs[0]!.x;
                    const upperSlitY = Math.min(...slitArcs.map(point => point.y));
                    const slabW = Math.min(20, 6 + input.filmThickness * 8);
                    // ① 尺寸：宽 = min(20, 6 + 8t)、高固定 16 px（厚度编码在宽度里，不超上限）。
                    expect(width).toBeCloseTo(slabW, 10);
                    expect(height).toBe(16);
                    // ② 水平：右边缘贴住挡板左侧 8 px，整体在挡板之前。
                    expect(x + width).toBeCloseTo(slitX - 8, 10);
                    expect(x).toBeLessThan(slitX);
                    // ③ 竖直：以 S₁ 为中心上下各 8 px，必然覆盖上缝光轴。
                    expect(y).toBeCloseTo(upperSlitY - 10, 10);
                    expect(y).toBeLessThan(upperSlitY);
                    expect(y + height).toBeGreaterThan(upperSlitY);
                }
                const rig = waveOpticsRig.buildEquipment(new THREE.Scene(), input, result).handles as typeof hBase;
                const positions = rig.fringeGroup.children
                    .filter(child => child.visible)
                    .map(child => child.position.y);
                const spacing = (positions[1] ?? 0) - (positions[0] ?? 0);
                expect(spacing).toBeGreaterThan(0);
                const enginePositions = result.trajectories[0]!.map(point => point.position.x);
                expect(positions).toHaveLength(enginePositions.length);
                enginePositions.forEach((x, i) => expect(positions[i]! / spacing).toBeCloseTo(x / deltaYmm!, 6));
                if (input.filmThickness > 0) {
                    expect(rig.filmSlab.visible).toBe(true);
                    expect(rig.filmSlab.position.x).toBeLessThan(0);
                    expect(rig.filmSlab.position.y).toBeGreaterThan(0);
                    rig.filmSlab.geometry.computeBoundingBox();
                    expect(rig.filmSlab.position.y + rig.filmSlab.geometry.boundingBox!.min.y).toBeGreaterThan(0);
                }
                if (filmShiftOrders! > 2.5) expect(rec.texts.some(label => label.startsWith('k=0'))).toBe(false);
            }
        });
    });

    describe('#182 thin-film: 2D 正确读取 refIndex/subsIndex 并随 hasRelativeHalfWave 切换，2D/3D 与引擎同源', () => {
        it('1→1.38→1.5 (无相对半波损失) 与 1→1.33→1.0 (有相对半波损失) 2D/3D 标牌与引擎一致', async () => {
            const sc = getSceneSync('thin-film')!;
            const rig = await loadSceneRig('thin-film');
            if (!rig) throw new Error('薄膜干涉缺少 3D rig');

            // 场景 1: MgF2 薄膜在玻璃基片上 (1 < 1.38 < 1.5) -> 无相对半波损失，d=10nm 收敛至 0.04
            const glassParams = { thickness: 10, refIndex: 1.38, wavelength: 550, incAngle: 0, subsIndex: 1.5 };
            const glassSim = runSceneSimulation(sc, glassParams);
            expect(glassSim.error).toBeNull();
            const glassMv = glassSim.result!.diagnostics.maxValues as Record<string, number>;
            expect(glassSim.result!.diagnostics.flags?.hasRelativeHalfWave).toBe(false);
            expect(glassMv.Rnorm).toBeCloseTo(0.04, 2);

            const recGlass = createRecordingCanvas({ width: 900, height: 600 });
            drawThinFilmScene({
                ctx: recGlass.ctx,
                width: 900,
                height: 600,
                isDark: true,
                params: glassParams,
                simulationResult: glassSim.result,
                currentTime: 0
            });
            const glassText = recGlass.texts.join(' ');
            expect(glassText).toContain('薄膜 n=1.38');
            expect(glassText).toContain('基片 n_s=1.50');
            expect(glassText).toContain('无相对半波损失');
            expect(glassText).not.toContain('Δ=2nd·cosθ_t+λ/2');

            // 近平行入射时，板书的中心条纹颜色与引擎的绝对反射率一致。
            const grazing = { ...glassParams, thickness: 300, incAngle: 89 };
            const grazingResult = runSceneSimulation(sc, grazing).result;
            expect(grazingResult).not.toBeNull();
            const recGrazing = createRecordingCanvas();
            drawThinFilmScene({
                ctx: recGrazing.ctx,
                width: 900,
                height: 600,
                isDark: true,
                params: grazing,
                simulationResult: grazingResult,
                currentTime: 0
            });
            const centerIndex = recGrazing.calls.findIndex(
                ({ name, args }) => name === 'fillRect' && args[0] === 450 && args[1] === 420
            );
            const reflectance = grazingResult!.diagnostics.maxValues.Rnorm!;
            expect(recGrazing.calls[centerIndex - 1]?.args[0]).toBe(
                `rgb(${Math.round(255 * reflectance)},${Math.round(220 * reflectance)},${Math.round(116 * reflectance)})`
            );

            const threeGlass = new THREE.Scene();
            const builtGlass = rig.buildEquipment(threeGlass, glassParams, glassSim.result);
            expect(builtGlass.group.getObjectByName('薄膜反射读数')?.userData.text).toContain('R=3.94%');
            expect(builtGlass.group.getObjectByName('薄膜反射读数')?.userData.text).toContain('无相对半波损失');

            // 场景 2: 空气-肥皂膜-空气 (1 < 1.33 > 1.0) -> 有相对半波损失，d=10nm 趋于暗膜 R→0
            const soapParams = { thickness: 10, refIndex: 1.33, wavelength: 550, incAngle: 0, subsIndex: 1.0 };
            const soapSim = runSceneSimulation(sc, soapParams);
            expect(soapSim.error).toBeNull();
            const soapMv = soapSim.result!.diagnostics.maxValues as Record<string, number>;
            expect(soapSim.result!.diagnostics.flags?.hasRelativeHalfWave).toBe(true);
            expect(soapMv.Rnorm).toBeLessThan(0.005);

            const recSoap = createRecordingCanvas({ width: 900, height: 600 });
            drawThinFilmScene({
                ctx: recSoap.ctx,
                width: 900,
                height: 600,
                isDark: true,
                params: soapParams,
                simulationResult: soapSim.result,
                currentTime: 0
            });
            const soapText = recSoap.texts.join(' ');
            expect(soapText).toContain('薄膜 n=1.33');
            expect(soapText).toContain('基片 n_s=1.00');
            expect(soapText).toContain('有相对半波损失 +λ/2');
            expect(soapText).toContain('Δ=2nd·cosθ_t+λ/2');

            const threeSoap = new THREE.Scene();
            const builtSoap = rig.buildEquipment(threeSoap, soapParams, soapSim.result);
            expect(builtSoap.group.getObjectByName('薄膜反射读数')?.userData.text).toContain('有相对半波损失');
        });

        it('斜入射按法线镜面反射，播放中保留引擎 R 差异、单界面及近零反射', async () => {
            const sc = getSceneSync('thin-film');
            const rig = await loadSceneRig('thin-film');
            if (!sc || !rig) throw new Error('缺少薄膜干涉场景或 3D rig');

            const base = { wavelength: 550, thickness: 60, refIndex: 2.39, subsIndex: 4, incAngle: 85 };
            const { group, handles } = rig.buildEquipment(new THREE.Scene(), base, null);
            const incident = group.getObjectByName('入射光');
            const reflected = group.getObjectByName('合成反射光');
            const strip = group.getObjectByName('膜厚扫描')?.children[7];
            if (!(incident instanceof THREE.Line && reflected instanceof THREE.Line && strip instanceof THREE.Mesh)) {
                throw new Error('3D 缺少薄膜入射线、反射线或膜厚扫描');
            }
            expect(rig.ownParticles).toBe(true);
            expect(reflected.visible).toBe(false);
            expect(strip.visible).toBe(false);

            const point = (ray: THREE.Line, index: number) =>
                new THREE.Vector3().fromBufferAttribute(ray.geometry.getAttribute('position'), index);
            const cases = [
                { input: base, R: 0.65409958, text: 's 相位 0 · p 相位 π' },
                { input: { ...base, thickness: 130 }, R: 0.5695921, text: 's 相位 0 · p 相位 π' },
                { input: { ...base, refIndex: 1.38, subsIndex: 1.5, incAngle: 89, thickness: 300 }, R: 0.90408029 },
                { input: { ...base, refIndex: 1.5, subsIndex: 1.5, incAngle: 0 }, R: 0.04, text: '单界面反射' },
                { input: { ...base, refIndex: 1, subsIndex: 1, incAngle: 45 }, R: 0, text: '单界面反射' },
                { input: { ...base, refIndex: 1.22, subsIndex: 1.5, incAngle: 0, thickness: 110 }, R: 0.00007423 }
            ];
            for (const { input, R, text } of cases) {
                const { error, result } = runSceneSimulation(sc, input);
                if (error || !result) throw new Error(error ?? '求解未返回结果');
                const reflectance = result.diagnostics.maxValues.Rnorm!;
                expect(reflectance).toBeCloseTo(R, 8);
                rig.updateEquipment(handles, input, result);

                const hit = point(incident, 1);
                expect(hit.distanceTo(point(reflected, 0))).toBeLessThan(1e-6);
                const towardFilm = hit.clone().sub(point(incident, 0)).normalize();
                const awayFromFilm = point(reflected, 1).sub(hit).normalize();
                expect(awayFromFilm.x).toBeCloseTo(towardFilm.x, 6);
                expect(awayFromFilm.y).toBeCloseTo(-towardFilm.y, 6);
                expect(awayFromFilm.y).toBeGreaterThan(0);
                expect(THREE.MathUtils.radToDeg(awayFromFilm.angleTo(new THREE.Vector3(0, 1, 0)))).toBeCloseTo(
                    input.incAngle,
                    4
                );

                const readout = group.getObjectByName('薄膜反射读数')?.userData.text;
                expect(readout).toContain(`R=${(reflectance * 100).toFixed(2)}%`);
                if (text) expect(readout).toContain(text);
                if (input.incAngle === 85) expect(readout).not.toMatch(/相长|相消/);
                expect(reflected.visible).toBe(reflectance > 0);

                // 390px 时中心落在色块中间，且读数应和同一份引擎结果对应。
                const rec = createRecordingCanvas({ width: 390, height: 360 });
                drawThinFilmScene({
                    ctx: rec.ctx,
                    width: 390,
                    height: 360,
                    isDark: true,
                    params: base,
                    simulationResult: result,
                    currentTime: 0
                });
                const centerIndex = rec.calls.findIndex(
                    ({ name, args }) => name === 'fillRect' && args[0] === 194 && args[1] === 360 * 0.7
                );
                expect(rec.calls[centerIndex - 1]?.args[0]).toBe(
                    `rgb(${Math.round(255 * reflectance)},${Math.round(220 * reflectance)},${Math.round(116 * reflectance)})`
                );
                expect(rec.texts.join(' ')).toContain(`R=${(reflectance * 100).toFixed(2)}%`);
                expect(rec.texts.join(' ')).toContain(`d=${input.thickness}nm · λ=550nm · θ=${input.incAngle}°`);

                for (const time of [0, 0.25, 0.75, 1]) {
                    rig.onAnimate?.(handles, { time, ballPos: new THREE.Vector3(), params: input, result });
                    expect((strip.material as THREE.MeshBasicMaterial).opacity).toBe(reflectance);
                    expect((reflected.material as THREE.LineBasicMaterial).opacity).toBe(reflectance);
                }
            }
        });
    });
});
