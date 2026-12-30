import { describe, expect, it } from 'vitest';
import { ExperimentConfigError } from 'physics-core';
import {
    FREE_LAB_STORAGE_KEY,
    buildShareUrl,
    decodeShareToken,
    encodeShareToken,
    readShareToken,
    readStoredConfig,
    writeStoredConfig
} from '../../src/components/free-lab/freeLabShare';
import { freeLabDefaultConfig } from '../../src/store/freeLabStore';

/**
 * 分享链接与本地存档（WP07 增量 3）。
 *
 * 关键断言：链接是"配置的完整编码"而不是"配置的摘要" ——
 * 解码后必须逐字段相等，否则"发给学生一条链接，学生那边少一个弹簧"这类
 * 缺陷无法被发现。
 */

class MemoryStorage {
    private readonly map = new Map<string, string>();
    getItem(key: string): string | null {
        return this.map.get(key) ?? null;
    }
    setItem(key: string, value: string): void {
        this.map.set(key, value);
    }
}

describe('freeLabShare · 分享链接', () => {
    it('token 往返逐字段相等（含多个物体/弹簧/约束）', () => {
        const base = freeLabDefaultConfig();
        const config = {
            ...base,
            bodies: [
                base.bodies[0]!,
                { ...base.bodies[0]!, id: 'b2', label: '物体 2', mass: 2.5, position: { x: 1, y: 2 } }
            ],
            springs: [
                {
                    id: 's1',
                    label: '弹簧 1',
                    body: 'b1',
                    anchor: { x: 0, y: 2 },
                    stiffness: 20,
                    naturalLength: 0.8,
                    damping: 0.1
                }
            ],
            constraints: [{ id: 'c1', label: '水平导轨', body: 'b2', kind: 'horizontal-guide' as const }]
        };

        const token = encodeShareToken(config);
        expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
        const decoded = decodeShareToken(token);
        expect(decoded).toEqual({ ...config, schemaVersion: decoded.schemaVersion });
        expect(decoded.bodies).toHaveLength(2);
        expect(decoded.springs[0]!.damping).toBe(0.1);
        expect(decoded.constraints[0]!.kind).toBe('horizontal-guide');
    });

    it('同一配置恒得同一 token（含键序不同的等价对象）', () => {
        const config = freeLabDefaultConfig();
        const reordered = JSON.parse(JSON.stringify(config)) as Record<string, unknown>;
        const keys = Object.keys(reordered).reverse();
        const shuffled = Object.fromEntries(keys.map(key => [key, reordered[key]]));
        expect(encodeShareToken(shuffled as unknown as typeof config)).toBe(encodeShareToken(config));
    });

    it('buildShareUrl 保留 origin/path/query，只替换 hash', () => {
        const url = buildShareUrl(freeLabDefaultConfig(), 'https://example.com/physical-modelvis/?embed=os#old');
        const parsed = new URL(url);
        expect(parsed.origin).toBe('https://example.com');
        expect(parsed.pathname).toBe('/physical-modelvis/');
        expect(parsed.search).toBe('?embed=os');
        expect(parsed.hash.startsWith('#free-lab=')).toBe(true);
        expect(readShareToken(url)).not.toBeNull();
    });

    it('不是自由实验台的 hash 一律返回 null（不抢既有路由语义）', () => {
        expect(readShareToken('https://example.com/physical-modelvis/')).toBeNull();
        expect(readShareToken('https://example.com/physical-modelvis/#other=1')).toBeNull();
        expect(readShareToken('https://example.com/physical-modelvis/#free-lab=')).toBeNull();
        expect(readShareToken('not a url')).toBeNull();
    });

    it('夹带未知字段的分享 token 被严格拒绝并列出路径', () => {
        const config = freeLabDefaultConfig() as unknown as Record<string, unknown>;
        config.hacked = true;
        const binary = Array.from(new TextEncoder().encode(JSON.stringify(config)), byte =>
            String.fromCharCode(byte)
        ).join('');
        const token = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        expect(() => decodeShareToken(token)).toThrow(ExperimentConfigError);
        // 断言移出 catch：先捕获错误对象，再在正常流程里断言（避免 try 未抛错时断言空转）
        let thrown: unknown = null;
        try {
            decodeShareToken(token);
        } catch (error) {
            thrown = error;
        }
        expect(thrown).toBeInstanceOf(ExperimentConfigError);
        expect((thrown as ExperimentConfigError).issues[0]!.field).toBe('hacked');
    });
});

describe('freeLabShare · 本地存档', () => {
    it('写入后可读回，且坏存档不会抛错（返回 null 回落默认配置）', () => {
        const storage = new MemoryStorage();
        const config = freeLabDefaultConfig();
        writeStoredConfig(storage, config);
        expect(storage.getItem(FREE_LAB_STORAGE_KEY)).not.toBeNull();
        expect(readStoredConfig(storage)).toEqual(config);

        storage.setItem(FREE_LAB_STORAGE_KEY, '{损坏');
        expect(readStoredConfig(storage)).toBeNull();
        expect(readStoredConfig(null)).toBeNull();
    });
});
