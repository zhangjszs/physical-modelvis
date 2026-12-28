/**
 * 场景参数契约 — 参数面板声明必须可操作、可求解。
 *
 * 事故: 卡文迪什「悬丝扭转常数 k」声明 `step: 0`, 原生 range 退化为整数步进并把
 * 默认 1e-4 夹到 min=1e-10, 滑块停在最左端且拖动无效 (WP01 严重项)。
 * 这里对全部场景做静态契约检查, 防止同类声明再次混入。
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadAllScenes, getScenesSync } from '../../src/scenes/sceneRegistry';

beforeAll(async () => {
    await loadAllScenes();
});

describe('场景参数契约', () => {
    it('每个参数: step>0, min<max, 默认值与初值都在量程内且为有限数', () => {
        const scenes = getScenesSync();
        expect(scenes.length).toBeGreaterThan(100);
        const problems: string[] = [];
        for (const scene of scenes) {
            for (const p of scene.parameters) {
                const where = `${scene.id}/${p.name}`;
                for (const [key, v] of Object.entries({
                    min: p.min,
                    max: p.max,
                    step: p.step,
                    value: p.value,
                    default: p.default
                })) {
                    if (!Number.isFinite(v)) problems.push(`${where}: ${key} 非有限值`);
                }
                if (!Number.isFinite(p.step)) problems.push(`${where}: step 非有限值`);
                // step=0 表示连续可调, 只允许声明了对数滑块的参数 (线性滑块会退化)
                if (!(p.step > 0) && p.scale !== 'log') problems.push(`${where}: step=${p.step} 会让滑块失效`);
                if (!(p.max > p.min)) problems.push(`${where}: max<=min`);
                for (const key of ['value', 'default'] as const) {
                    if (p[key] < p.min || p[key] > p.max) problems.push(`${where}: ${key}=${p[key]} 越界`);
                }
                if (p.scale === 'log' && !(p.min > 0)) problems.push(`${where}: 对数刻度要求 min>0`);
            }
        }
        expect(problems).toEqual([]);
    });

    it('卡文迪什 k 使用对数刻度, 拖动可覆盖 4 个以上数量级', () => {
        const scene = getScenesSync().find(s => s.id === 'cavendish')!;
        const k = scene.parameters.find(p => p.name === 'torsionConst')!;
        expect(k.scale).toBe('log');
        expect(Math.log10(k.max) - Math.log10(k.min)).toBeGreaterThanOrEqual(4);
        expect(k.default).toBeGreaterThan(k.min);
        expect(k.default).toBeLessThan(k.max);
    });

    it('跨 4 个数量级以上的线性滑块必须改成对数刻度 (同类浮点参数排查)', () => {
        const problems: string[] = [];
        for (const scene of getScenesSync()) {
            for (const p of scene.parameters) {
                if (p.scale === 'log' || !(p.min > 0) || !(p.max > p.min)) continue;
                const decades = Math.log10(p.max) - Math.log10(p.min);
                if (decades >= 4) problems.push(`${scene.id}/${p.name}: 线性滑块跨 ${decades.toFixed(1)} 个数量级`);
            }
        }
        expect(problems).toEqual([]);
    });

    it('默认值落在步骤网格上 (线性滑块不会把默认值夹到端点)', () => {
        const problems: string[] = [];
        for (const scene of getScenesSync()) {
            for (const p of scene.parameters) {
                if (p.scale === 'log' || !(p.step > 0)) continue;
                for (const key of ['value', 'default'] as const) {
                    const v = p[key];
                    const steps = (v - p.min) / p.step;
                    const rounded = Math.round(steps);
                    if (Math.abs(steps - rounded) > 1e-6) {
                        problems.push(`${scene.id}/${p.name}: ${key}=${v} 不在 step=${p.step} 网格上`);
                    }
                }
            }
        }
        expect(problems).toEqual([]);
    });

    it('场景默认参数能映射进 buildProblem (时长有效, 物体/约束非空)', () => {
        const problems: string[] = [];
        for (const scene of getScenesSync()) {
            const params = Object.fromEntries(scene.parameters.map(p => [p.name, p.default]));
            const problem = scene.buildProblem(params) as unknown as {
                bodies?: unknown[];
                constraints?: Record<string, unknown>;
                timeConfig?: { duration?: number };
            };
            const hasModelInput = (problem.bodies?.length ?? 0) > 0 || !!problem.constraints;
            if (!hasModelInput) problems.push(`${scene.id}: 既无 bodies 也无 constraints`);
            const duration = problem.timeConfig?.duration;
            if (duration !== undefined && !(duration > 0)) problems.push(`${scene.id}: duration 非正`);
        }
        expect(problems).toEqual([]);
    });
});
