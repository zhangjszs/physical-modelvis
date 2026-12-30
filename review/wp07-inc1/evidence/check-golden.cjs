// 用与 solver-golden-parity.test.ts 完全相同的摘要算法重算 123 场景，并逐字段定位与基线 fixture 的差异
const crypto = require('crypto');
const fs = require('fs');
const results = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const golden = JSON.parse(fs.readFileSync('/tmp/wp07/inc1/visualization/tests/accuracy/fixtures/wp07-solver-golden.json', 'utf8'));

function round12(v) {
    if (!Number.isFinite(v)) return v;
    if (v === 0) return 0;
    const digits = 12 - Math.floor(Math.log10(Math.abs(v))) - 1;
    const f = Math.pow(10, Math.max(-300, Math.min(300, digits)));
    return Math.round(v * f) / f;
}
function canon(v) {
    if (typeof v === 'number') return round12(v);
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object') {
        const out = {};
        for (const k of Object.keys(v).sort()) out[k] = canon(v[k]);
        return out;
    }
    return v;
}
function sha(v) {
    return crypto.createHash('sha256').update(JSON.stringify(canon(v)) ?? 'undefined').digest('hex').slice(0, 32);
}
function digest(r) {
    const traj = r.trajectories.map(points => ({
        n: points.length,
        first: points[0],
        mid: points[Math.floor(points.length / 2)],
        last: points[points.length - 1]
    }));
    const charts = Object.entries(r.charts).filter(([, v]) => v);
    const chartDigests = {};
    for (const [k, v] of charts) {
        chartDigests[k] = {
            n: v.points?.length ?? 0,
            sha: sha(v.points),
            first: v.points?.[0],
            last: v.points?.[v.points.length - 1]
        };
    }
    return {
        solver: r.meta.solver,
        model: r.meta.model,
        version: r.meta.version,
        trajectories: { n: r.trajectories.length, sha: sha(r.trajectories), spans: traj },
        keyframes: { n: r.keyframes.length, sha: sha(r.keyframes) },
        charts: { keys: charts.map(([k]) => k).sort(), sha: sha(chartDigests), series: chartDigests },
        diagnostics: {
            sha: sha(r.diagnostics),
            maxValues: r.diagnostics.maxValues,
            conserved: r.diagnostics.conservedQuantities.map(c => ({
                name: c.name, initial: c.initialValue, final: c.finalValue, maxDeviation: c.maxDeviation, conserved: c.conserved
            })),
            rangeCheck: r.diagnostics.rangeCheck.withinRange
        },
        extra: r.extra ? { keys: Object.keys(r.extra).sort(), sha: sha(r.extra) } : null,
        explanation: { summary: r.explanation.summary, steps: r.explanation.steps.length },
        warnings: r.warnings.length,
        errors: r.errors.length
    };
}

const drifted = [];
const detail = [];
for (const id of Object.keys(results)) {
    const d = digest(results[id]);
    const s = sha(d);
    const rec = golden.records[id];
    if (!rec) { drifted.push(id + '(缺基线)'); continue; }
    if (s !== rec.sha) {
        drifted.push(id);
        const parts = [];
        if (d.trajectories.sha !== sha({ ...{} })) { /* noop */ }
        // 用基线可比的字段定位：轨迹 span / 图表 first-last / conserved / maxValues / warnings
        const t0 = rec.traj?.[0];
        const now0 = d.trajectories.spans[0];
        const maxRel = (a, b) => (a === undefined || b === undefined ? null : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b) || 1));
        const chIds = [];
        for (const k of rec.chartKeys) {
            const ex = rec.chartSeries[k];
            const ac = d.charts.series[k];
            if (!ac) { chIds.push(`${k}:缺失`); continue; }
            const relFirst = maxRel(ac.first?.y, ex.first?.y);
            const relLast = maxRel(ac.last?.y, ex.last?.y);
            if ((relFirst ?? 0) > 1e-13 || (relLast ?? 0) > 1e-13 || ac.n !== ex.n) {
                chIds.push(`${k}: n ${ex.n}->${ac.n} relFirstY=${relFirst} relLastY=${relLast}`);
            }
        }
        parts.push(`trajN ${JSON.stringify(rec.traj?.map(t => t.n))} -> ${JSON.stringify(d.trajectories.spans.map(t => t.n))}`);
        if (t0?.last && now0?.last) {
            parts.push(`lastPosY ${t0.last.position?.y} -> ${now0.last.position?.y}`);
            parts.push(`lastVelY ${t0.last.velocity?.y} -> ${now0.last.velocity?.y}`);
        }
        const consDiff = (rec.conserved || []).map((c, i) => {
            const a = d.diagnostics.conserved[i];
            return `  conserved[${c.name}] init ${c.initial}->${a?.initial} fin ${c.final}->${a?.final} maxDev ${c.maxDeviation}->${a?.maxDeviation}`;
        });
        const mvDiff = Object.keys(rec.maxValues || {}).filter(k => JSON.stringify(rec.maxValues[k]) !== JSON.stringify(d.diagnostics.maxValues[k]))
            .map(k => `  maxValues.${k} ${rec.maxValues[k]} -> ${d.diagnostics.maxValues[k]}`);
        detail.push(`\n== ${id} (model ${rec.model}/${d.model}, solver ${rec.solver}/${d.solver})\n  ` + parts.join('\n  ') +
            (chIds.length ? '\n  charts: ' + chIds.slice(0, 6).join(' | ') : '') +
            (consDiff.length ? '\n' + consDiff.slice(0, 4).join('\n') : '') +
            (mvDiff.length ? '\n' + mvDiff.slice(0, 6).join('\n') : '') +
            `\n  warnings ${rec.warnings}->${d.warnings} errors ${rec.errors}->${d.errors} withinRange ${rec.withinRange}->${d.diagnostics.rangeCheck}`);
    }
}
console.log('场景总数', Object.keys(results).length);
console.log('摘要全等', Object.keys(results).length - drifted.length, '/', Object.keys(results).length);
console.log('漂移场景', drifted.length, drifted.join(','));
for (const d of detail.slice(0, 40)) console.log(d);
