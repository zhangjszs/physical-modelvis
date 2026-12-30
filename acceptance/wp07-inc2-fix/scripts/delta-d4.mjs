// 说明：脚本读取 dist/index.js，默认路径为已应用 wp07-inc2-fix 补丁的检出；换目录时改下一行的 ROOT 即可。
const ROOT = process.env.REPO ?? '/tmp/fix2';
const {
    FREE_LAB_CONFIG_CODEC: CODEC,
    freeLabConfigHash,
    readFreeLabConfigText,
    unknownFreeLabFields,
    describeIgnoredFreeLabFields,
    ExperimentConfigError
} = await import(`${ROOT}/physics-core/dist/index.js`);
import { readFileSync } from 'node:fs';

const rec = (n, ok, d) => console.log(`${ok ? 'PASS' : 'FAIL'} | ${n} | ${d}`);
const base = JSON.parse(readFileSync(`${ROOT}/docs/wp07/experiment-examples/spring-oscillator.json`, 'utf8'));

// 1) 默认严格：一次列出全部路径（含嵌套、数组下标、根级）
const tampered = JSON.parse(JSON.stringify(base));
tampered.mystery = 1;
tampered.time.fps = 60;
tampered.bodies[0].massHack = 999;
tampered.environment.gravity.accel = 10;
tampered.springs[0].anchor.z = 0;
let err = null;
try {
    CODEC.deserialize(JSON.stringify(tampered));
} catch (e) {
    err = e;
}
const fields = err?.issues?.map(i => i.field) ?? [];
console.log('默认模式抛错字段:', JSON.stringify(fields));
rec('默认严格拒绝并一次列出全部 5 条路径',
    err instanceof ExperimentConfigError && err.code === 'EXPERIMENT_CONFIG_INVALID' &&
    ['mystery', 'time.fps', 'bodies[0].massHack', 'environment.gravity.accel', 'springs[0].anchor.z'].every(f => fields.includes(f)) &&
    fields.length === 5,
    `issues=${fields.length} code=${err?.code}`);

// 2) ignore 模式：ignoredPaths + 可读告警
const read = readFreeLabConfigText(JSON.stringify(tampered), { unknownFields: 'ignore' });
console.log('ignore.ignoredPaths:', JSON.stringify(read.ignoredPaths));
console.log('ignore.warnings:', JSON.stringify(read.warnings));
rec('ignore 模式返回全部 ignoredPaths（5 条）',
    read.ignoredPaths.length === 5 && read.ignoredPaths.includes('bodies[0].massHack'),
    JSON.stringify(read.ignoredPaths));
rec('ignore 模式给出可读告警且提示"不进入配置指纹"', read.warnings.length === 1 && read.warnings[0].includes('不进入配置指纹'), read.warnings[0]);

// 3) 未知字段改值 → 指纹不变（已建模字段未变）
const a = JSON.parse(JSON.stringify(base)); a.mystery = 1;
const b = JSON.parse(JSON.stringify(base)); b.mystery = 2;
const ca = CODEC.normalize(a, { unknownFields: 'ignore' });
const cb = CODEC.normalize(b, { unknownFields: 'ignore' });
rec('未知字段改值 → 指纹不变（指纹只覆盖已建模字段）', freeLabConfigHash(ca) === freeLabConfigHash(cb), `${freeLabConfigHash(ca)} vs ${freeLabConfigHash(cb)}`);

// 4) 已建模字段改值 → 指纹变（变更检测仍有效）
const c = JSON.parse(JSON.stringify(base)); c.bodies[0].mass = 1.01;
rec('已建模字段改值 → 指纹改变', freeLabConfigHash(CODEC.normalize(c)) !== freeLabConfigHash(CODEC.normalize(base)), '变更检测有效');

// 5) 白名单自检：默认配置没有未知字段；缺字段/多余字段互不干扰
rec('unknownFreeLabFields(默认配置) = []', unknownFreeLabFields(CODEC.defaults()).length === 0, JSON.stringify(unknownFreeLabFields(CODEC.defaults())));
rec('6 份示例配置均无未知字段', ['free-fall', 'projectile', 'spring-oscillator', 'damped-oscillation', 'friction-slide', 'elastic-collision']
    .every(n => unknownFreeLabFields(JSON.parse(readFileSync(`${ROOT}/docs/wp07/experiment-examples/${n}.json`, 'utf8'))).length === 0), 'ok');
rec('describeIgnoredFreeLabFields([]) = undefined', describeIgnoredFreeLabFields([]) === undefined, 'ok');
