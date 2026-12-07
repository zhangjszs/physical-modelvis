import { normalizePath, type Plugin } from 'vite';

type Imports = { readonly importedIds: readonly string[]; readonly dynamicallyImportedIds: readonly string[] };
type GetImports = (id: string) => Imports | null;

export function assertRecordedSourceBoundary(entry: string, getImports: GetImports): number {
    if (!getImports(entry)) throw new Error(`录制源入口未进入生产模块图：${entry}`);

    const parents = new Map<string, string | null>([[entry, null]]);
    const pending = [entry];
    for (let index = 0; index < pending.length; index++) {
        const id = pending[index]!;
        // 同时识别裸包名、解析后的 workspace 路径及带查询参数的模块。
        const path = (id.startsWith('\0') ? id.slice(1) : id).replaceAll('\\', '/').split('?')[0]!;
        if (/(?:^|\/)physics-core(?:\/|$)/.test(path)) {
            const chain = [id];
            for (let parent = parents.get(id); parent; parent = parents.get(parent)) chain.push(parent);
            throw new Error(`录制源不得在运行时依赖 physics-core：\n${chain.reverse().join('\n  → ')}`);
        }
        const imports = getImports(id);
        if (!imports) continue;
        for (const child of [...imports.importedIds, ...imports.dynamicallyImportedIds]) {
            if (parents.has(child)) continue;
            parents.set(child, id);
            pending.push(child);
        }
    }
    return pending.length;
}

/** 从录制源自身出发，不禁止同一站点的仿真入口使用物理引擎。 */
export function recordedSourceBoundary(entry: string): Plugin {
    return {
        name: 'recorded-source-boundary',
        apply: 'build',
        buildEnd(error) {
            if (error) return;
            const count = assertRecordedSourceBoundary(normalizePath(entry), id => this.getModuleInfo(id));
            this.info(`录制源依赖门禁通过：${count} 个可达模块，无 physics-core 运行时依赖。`);
        }
    };
}
