import { FREE_LAB_CONFIG_CODEC } from 'physics-core';
import type { FreeLabConfig } from 'physics-core';

/**
 * 自由实验台（WP07 增量 3）— 分享链接与本地存档的编解码。
 *
 * 设计约束：
 *   1. **不新增路由**。分享链接把配置挂在 URL **hash** 里（`#free-lab=<token>`），
 *      既不会打到 GitHub Pages 的 404（Pages 只对 path 做重写），也不与现有
 *      `?embed=os` 查询参数、教材实验目录（store 里的 `appMode`）互相干扰。
 *   2. **可复现**。token 是 `FREE_LAB_CONFIG_CODEC.serialize` 的稳定键序文本
 *      再做 base64url 编码 —— 同一配置永远得到同一链接，解码后逐字段相等。
 *   3. **严格校验**。解码复用配置层的 `deserialize`，未知字段默认拒绝；
 *      分享链接里夹带未建模字段会直接报错并列出路径，而不是悄悄丢掉。
 */

/** hash 中的键名（`#free-lab=<token>`） */
export const FREE_LAB_SHARE_KEY = 'free-lab';

/** 本地存档键（刷新恢复用） */
export const FREE_LAB_STORAGE_KEY = 'physvis.free-lab.config';

/** UTF-8 文本 → base64url（无填充，URL 安全） */
function toBase64Url(text: string): string {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** base64url → UTF-8 文本（容忍缺失的填充与 `+`/`/` 变体） */
function fromBase64Url(token: string): string {
    const normalized = token.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    return new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
}

/** 配置 → 分享 token（稳定文本 + base64url） */
export function encodeShareToken(config: FreeLabConfig): string {
    return toBase64Url(FREE_LAB_CONFIG_CODEC.serialize(config));
}

/** 分享 token → 配置（非法 token 抛 `ExperimentConfigError`，由调用方转成提示） */
export function decodeShareToken(token: string): FreeLabConfig {
    return FREE_LAB_CONFIG_CODEC.deserialize(fromBase64Url(token));
}

/** 生成分享链接：保留 origin/path/query，只替换 hash */
export function buildShareUrl(config: FreeLabConfig, href: string): string {
    const url = new URL(href);
    url.hash = `${FREE_LAB_SHARE_KEY}=${encodeShareToken(config)}`;
    return url.toString();
}

/** 从链接里取出分享 token（不是自由实验台链接时返回 null） */
export function readShareToken(href: string): string | null {
    let hash: string;
    try {
        hash = new URL(href).hash.replace(/^#/, '');
    } catch {
        return null;
    }
    if (!hash) return null;
    const separator = hash.indexOf('=');
    if (separator < 0) return null;
    if (hash.slice(0, separator) !== FREE_LAB_SHARE_KEY) return null;
    const token = hash.slice(separator + 1);
    return token.length > 0 ? token : null;
}

/** 读本地存档（无存档 / 解析失败都返回 null —— 存档坏了不应拦住实验台） */
export function readStoredConfig(storage: Pick<Storage, 'getItem'> | null): FreeLabConfig | null {
    if (!storage) return null;
    try {
        const text = storage.getItem(FREE_LAB_STORAGE_KEY);
        if (!text) return null;
        return FREE_LAB_CONFIG_CODEC.deserialize(text);
    } catch {
        return null;
    }
}

/** 写本地存档（配额满 / 隐私模式等失败一律静默，不打断编辑） */
export function writeStoredConfig(storage: Pick<Storage, 'setItem'> | null, config: FreeLabConfig): void {
    if (!storage) return;
    try {
        storage.setItem(FREE_LAB_STORAGE_KEY, FREE_LAB_CONFIG_CODEC.serialize(config));
    } catch {
        // 存档是便利功能，失败不影响当前编辑
    }
}
