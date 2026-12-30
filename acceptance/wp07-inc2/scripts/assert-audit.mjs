// 审计：补丁是否删断言 / 加 skip / 放宽阈值
import { execSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const ROOT = '/workspace/physical-modelvis-1humw2ps';
const files = execSync('git -C ' + ROOT + ' diff --name-only', { encoding: 'utf8' })
    .split('\n')
    .filter(f => f && /tests\//.test(f));
console.log('被修改的测试文件:', files.length);

let totalBefore = 0;
let totalAfter = 0;
const drops = [];
for (const f of files) {
    const before = execSync(`git -C ${ROOT} show HEAD:${f}`, { encoding: 'utf8' });
    const after = readFileSync(`${ROOT}/${f}`, 'utf8');
    const b = (before.match(/expect\(/g) || []).length;
    const a = (after.match(/expect\(/g) || []).length;
    totalBefore += b;
    totalAfter += a;
    if (a < b) drops.push({ file: f, before: b, after: a });
}
console.log('修改文件中 expect( 计数：HEAD', totalBefore, '→ 工作区', totalAfter);
console.log('断言数下降的文件:', drops.length);
for (const d of drops) console.log('  ', d.file, d.before, '→', d.after);

// 新增测试文件（untracked）
const untracked = execSync('git -C ' + ROOT + ' status --porcelain', { encoding: 'utf8' })
    .split('\n')
    .filter(l => l.startsWith('??'))
    .map(l => l.slice(3));
const newTestFiles = [];
for (const u of untracked) {
    // 目录情况：列出目录内测试文件
    if (/\/$/.test(u)) {
        const out = execSync(`find "${ROOT}/${u}" -name "*.test.ts*"`, { encoding: 'utf8' }).trim();
        if (out) newTestFiles.push(...out.split('\n'));
    } else if (/\.test\.tsx?$/.test(u)) newTestFiles.push(`${ROOT}/${u}`);
}
console.log('新增测试文件:', newTestFiles.length, '，合计 expect(', 
    newTestFiles.reduce((s, f) => s + (readFileSync(f, 'utf8').match(/expect\(/g) || []).length, 0), ')');

// 删除的断言行（逐行）
console.log('\n--- 被删除且含 expect( 的行 ---');
for (const f of files) {
    const before = execSync(`git -C ${ROOT} show HEAD:${f}`, { encoding: 'utf8' }).split('\n');
    const after = new Set(readFileSync(`${ROOT}/${f}`, 'utf8').split('\n').map(l => l.trim()));
    const removed = before.filter(l => l.includes('expect(') && !after.has(l.trim()));
    if (removed.length) console.log(`  ${f}: ${removed.length} 行`);
}

// skip / only / todo
console.log('\n--- skip / only / todo 扫描（新增行）---');
const diff = execSync('git -C ' + ROOT + ' diff -U0', { encoding: 'utf8' });
for (const line of diff.split('\n')) {
    if (/^\+/.test(line) && /\.(skip|only|todo|fails)\b|\bskip:|it\.skip|describe\.skip|test\.skip/.test(line)) {
        console.log('  +', line.slice(0, 160));
    }
}
for (const f of newTestFiles) {
    const text = readFileSync(f, 'utf8');
    for (const line of text.split('\n')) {
        if (/\.(skip|only|todo|fails)\b|\bskip:|it\.skip|describe\.skip|test\.skip/.test(line)) console.log('  [新文件]', f.replace(ROOT + '/', ''), line.trim().slice(0, 120));
    }
}

// 阈值放宽：搜索被删除的 toBeLessThan/toBeGreaterThan 数值变小/变大
console.log('\n--- 数值阈值变动（toBeLessThan / toBeGreaterThan 删除行）---');
for (const f of files) {
    const before = execSync(`git -C ${ROOT} show HEAD:${f}`, { encoding: 'utf8' }).split('\n');
    const afterText = readFileSync(`${ROOT}/${f}`, 'utf8');
    const after = new Set(afterText.split('\n').map(l => l.trim()));
    const removed = before.filter(l => /toBe(LessThan|GreaterThan)/.test(l) && !after.has(l.trim()));
    if (removed.length) {
        console.log(`  ${f}:`);
        for (const r of removed) console.log('    -', r.trim().slice(0, 140));
    }
}
