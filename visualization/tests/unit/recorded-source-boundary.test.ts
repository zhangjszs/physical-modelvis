// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { assertRecordedSourceBoundary } from '../../build/recorded-source-boundary';

function imports(importedIds: string[] = [], dynamicallyImportedIds: string[] = []) {
    return { importedIds, dynamicallyImportedIds };
}

describe('录制源生产模块图边界', () => {
    it('允许录制源的独立依赖、循环以及其他入口使用引擎', () => {
        const graph = new Map([
            ['recorded', imports(['csv'], ['display'])],
            ['csv', imports()],
            ['display', imports(['recorded', 'helper'])],
            ['helper', imports()],
            ['live', imports(['physics-core'])]
        ]);
        expect(assertRecordedSourceBoundary('recorded', id => graph.get(id) ?? null)).toBe(4);
    });

    it('拒绝裸包运行时依赖，即使目标是 external', () => {
        expect(() =>
            assertRecordedSourceBoundary('recorded', id => (id === 'recorded' ? imports(['physics-core']) : null))
        ).toThrow(/recorded\s+→ physics-core/);
    });

    it('拒绝动态加载的适配器间接拉入已解析的 workspace 模块并报告路径', () => {
        const engine = 'C:\\repo\\physics-core\\dist\\index.js?commonjs-proxy';
        const graph = new Map([
            ['recorded', imports([], ['display'])],
            ['display', imports(['adapter'])],
            ['adapter', imports([engine])]
        ]);
        expect(() => assertRecordedSourceBoundary('recorded', id => graph.get(id) ?? null)).toThrow(
            /recorded\s+→ display\s+→ adapter\s+→ C:.*physics-core/
        );
    });

    it('入口失踪时失败，避免门禁空跑', () => {
        expect(() => assertRecordedSourceBoundary('recorded', () => null)).toThrow(/入口未进入生产模块图/);
    });
});
