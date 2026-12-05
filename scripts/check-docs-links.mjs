/**
 * 仓库受控 Markdown 文档相对链接完整性校验
 *
 * 扫描根文档、docs/、scripts/README.md、experiments/README.md 中的相对路径链接，
 * 防止文档重构或归档后残留失效链接。
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const ENTRY_FILES = ['README.md', 'CONTRIBUTING.md', 'AGENTS.md', 'scripts/README.md', 'experiments/README.md'];

function collectMarkdownFiles(dir) {
    const out = [];
    if (!existsSync(dir)) return out;
    for (const entry of readdirSync(dir)) {
        const full = resolve(dir, entry);
        const st = statSync(full);
        if (st.isDirectory()) {
            out.push(...collectMarkdownFiles(full));
        } else if (entry.endsWith('.md')) {
            out.push(full);
        }
    }
    return out;
}

const files = [
    ...ENTRY_FILES.map(f => resolve(ROOT, f)).filter(f => existsSync(f)),
    ...collectMarkdownFiles(resolve(ROOT, 'docs'))
];

const LINK_RE = /\[([^\]]*)\]\(([^)]+)\)/g;
const broken = [];

for (const file of files) {
    const relFile = relative(ROOT, file);
    const lines = readFileSync(file, 'utf8').split('\n');
    let inFence = false;
    lines.forEach((line, idx) => {
        if (/^\s*```/.test(line)) {
            inFence = !inFence;
            return;
        }
        if (inFence) return;
        let match;
        LINK_RE.lastIndex = 0;
        while ((match = LINK_RE.exec(line)) !== null) {
            const raw = match[2].trim();
            if (/^(https?:|mailto:|#|javascript:|file:)/i.test(raw)) continue;
            const target = raw.split(/\s+/)[0].split('#')[0];
            if (!target) continue;
            const resolved = resolve(dirname(file), target);
            if (!existsSync(resolved)) {
                broken.push(`${relFile}:${idx + 1} -> ${raw}`);
            }
        }
    });
}

if (broken.length > 0) {
    console.error(`[check:docs] 发现 ${broken.length} 处失效相对链接：`);
    for (const item of broken) {
        console.error(`  - ${item}`);
    }
    process.exit(1);
}

console.log(`[check:docs] OK (${files.length} files scanned, 0 broken relative links)`);
