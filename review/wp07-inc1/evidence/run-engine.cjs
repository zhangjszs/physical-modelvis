// 独立复算：用指定 physics-core dist 求解 123 个场景 problem，输出结果（剥掉时间戳）
const corePath = process.argv[2];
const outPath = process.argv[3];
const core = require(corePath);
const problems = JSON.parse(require('fs').readFileSync('/tmp/wp07/problems.json', 'utf8'));

const strip = r => {
    const { meta, ...rest } = r;
    const { computationTime, timestamp, ...metaRest } = meta;
    return { ...rest, meta: metaRest };
};

const out = {};
for (const { id, problem } of problems) {
    out[id] = strip(core.solveProblem(problem));
}
require('fs').writeFileSync(outPath, JSON.stringify(out));
console.log('solved', Object.keys(out).length, '->', outPath);
