import { beforeAll, describe, expect, it } from 'vitest';
import { loadAllScenes, getSceneSync } from '../../src/scenes/sceneRegistry';
import { CLASSROOM_SCRIPTS, getAllTeachingFlows, getTeachingFlow } from '../../src/scenes/classroomScripts';
import {
    TEACHING_SECTION_ORDER,
    emptyRecordRow,
    orderedSections,
    recordRowFromState,
    recordsToCsv,
    validateTeachingFlow
} from '../../src/scenes/teachingFlow';

/**
 * 12 段教学流程的结构与内容契约。
 * 结构问题由 `validateTeachingFlow` 统一给出，测试只负责断言「零问题」。
 */

/** 各场景可播放时长上限（秒）；静态图表场景为 0，关键帧只允许 t=0 */
const PLAYABLE_LIMIT: Record<string, number> = {
    projectile: 2.03,
    'free-fall': 3,
    'uniform-accelerated': 3,
    'inclined-plane': 3,
    collision: 3,
    spring: 5,
    'electric-field': 1.5,
    'magnetic-field': 0.3,
    'em-combined': 0.1,
    'simple-pendulum': 10,
    'mechanical-wave': 3,
    'lc-oscillator': 0,
    'circular-motion': 6.29,
    orbital: 7201,
    photoelectric: 0,
    'air-track': 2,
    'hooke-law': 4,
    'newton-second-law': 5,
    'force-composition': 0,
    'energy-conservation': 2.03,
    'galileo-incline': 1.91,
    'resistance-law': 0,
    refraction: 0,
    'gas-law': 0
};

describe('12 段教学流程契约', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });

    it('24 节核心精讲实验各有一条 12 段流程', () => {
        const flows = getAllTeachingFlows();
        expect(flows).toHaveLength(24);
        expect(Object.keys(CLASSROOM_SCRIPTS).sort()).toEqual(
            Object.keys(Object.fromEntries(flows.map(flow => [flow.sceneId, flow]))).sort()
        );
    });

    it('每条流程的 sceneId 都在场景注册表中真实存在', () => {
        for (const flow of getAllTeachingFlows()) {
            expect(getSceneSync(flow.sceneId), `场景 ${flow.sceneId} 不存在`).toBeDefined();
            expect(flow.sceneId).toBe(getTeachingFlow(flow.sceneId)?.sceneId);
        }
    });

    it('结构校验零问题：12 段齐全、无长段落、判定与记录字段完整', () => {
        for (const flow of getAllTeachingFlows()) {
            expect(validateTeachingFlow(flow), `${flow.sceneId} 结构问题`).toEqual([]);
        }
    });

    it('12 段顺序严格为 目的→原理→器材→步骤→预测→参数控制→观察→记录→推导→误差→结论→拓展', () => {
        for (const flow of getAllTeachingFlows()) {
            const ordered = orderedSections(flow).map(section => section.id);
            expect(ordered).toEqual(TEACHING_SECTION_ORDER);
        }
    });

    it('关键帧落在该场景可播放时长内，静态场景只允许 t=0', () => {
        for (const flow of getAllTeachingFlows()) {
            const limit = PLAYABLE_LIMIT[flow.sceneId]!;
            expect(limit, `${flow.sceneId} 未登记时长上限`).toBeDefined();
            for (const frame of flow.keyframes) {
                expect(frame.t, `${flow.sceneId} 关键帧 t 为负`).toBeGreaterThanOrEqual(0);
                if (limit === 0) expect(frame.t, `${flow.sceneId} 是静态场景，关键帧不应带时间`).toBe(0);
                else
                    expect(frame.t, `${flow.sceneId} 关键帧 ${frame.t}s 超过时长 ${limit}s`).toBeLessThanOrEqual(limit);
            }
        }
    });

    it('数据记录字段带单位，且至少含参数的自动字段与一个测量字段', () => {
        for (const flow of getAllTeachingFlows()) {
            expect(flow.recordFields.length).toBeGreaterThanOrEqual(3);
            for (const field of flow.recordFields) {
                expect(field.unit.trim(), `${flow.sceneId} 字段 ${field.key} 缺单位`).not.toBe('');
            }
            expect(flow.recordFields.some(field => field.param)).toBe(true);
            expect(flow.recordFields.some(field => !field.param && !field.readonly)).toBe(true);
        }
    });
});

describe('实验记录纯函数', () => {
    it('空行按字段生成空串', () => {
        const fields = [
            { key: 'v0', label: '初速度', unit: 'm/s', param: 'v0' },
            { key: 'measured', label: '测量值', unit: 'm' }
        ];
        expect(emptyRecordRow(fields)).toEqual({ v0: '', measured: '' });
    });

    it('从当前参数与时间填充记录行', () => {
        const fields = [
            { key: 'v0', label: '初速度', unit: 'm/s', param: 'v0' },
            { key: 'time', label: '记录时刻', unit: 's', readonly: true },
            { key: 'measured', label: '测量值', unit: 'm' }
        ];
        const row = recordRowFromState(fields, { v0: 20 }, 1.23456789);
        expect(row).toEqual({ v0: '20', time: '1.234568', measured: '' });
    });

    it('记录表 CSV 表头逐列带单位', () => {
        const fields = [
            { key: 'v0', label: '初速度', unit: 'm/s', param: 'v0' },
            { key: 'measured', label: '测量值', unit: 'm' }
        ];
        const csv = recordsToCsv(fields, [{ v0: '20', measured: '3.2' }]);
        expect(csv.split('\n')[0]).toBe('初速度 (m/s),测量值 (m)');
        expect(csv.split('\n')[1]).toBe('20,3.2');
    });
});
