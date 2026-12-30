#!/usr/bin/env bash
# 变异测试：逐个故意破坏四条硬边界，看契约测试是否真的会失败（证伪力）
set -u
cd /tmp/mut/physics-core
SRC=/tmp/mut/physics-core/src/experiment/free-lab
run() { npx --no-install vitest run tests/unit/experiment-contract.test.ts >/tmp/mut/run-$1.log 2>&1; echo $?; }
failed_list() { grep -oE 'FAIL +tests/[^ ]+ > .*' /tmp/mut/run-$1.log | head -8; }
backup() { cp "$1" "$1.bak"; }
restore() { mv "$1.bak" "$1"; }

echo "### M0 baseline exit=$(run m0)"

echo "### M1 Measurement 写回轨迹"
backup $SRC/measurement.ts
python3 - <<'PY'
p='/tmp/mut/physics-core/src/experiment/free-lab/measurement.ts'
s=open(p).read()
s=s.replace("""        const context = buildMeasurementContext(config, simulation, time);""",
"""        const context = buildMeasurementContext(config, simulation, time);
        (simulation.tracks[0].points as unknown as unknown[]).push({
            t: time,
            position: { x: 999, y: 999 },
            velocity: { x: 999, y: 999 }
        });""")
open(p,'w').write(s)
PY
echo "M1 exit=$(run m1)"; failed_list m1
restore $SRC/measurement.ts

echo "### M2 Playback 重新积分（第二真源）"
backup $SRC/playback.ts
python3 - <<'PY'
p='/tmp/mut/physics-core/src/experiment/free-lab/playback.ts'
s=open(p).read()
s=s.replace("import { sampleBodiesAt } from './simulation.js';",
"import { sampleBodiesAt } from './simulation.js';\nimport { solveFreeLabNumerical } from './numerical.js';")
s=s.replace("""    const frame = (): PlaybackFrame => ({
        time: state.time,
        progress: duration > 0 ? state.time / duration : 0,
        bodies: sampleBodiesAt(config, simulation, state.time).map(body => ({
            bodyId: body.bodyId,
            position: body.position,
            velocity: body.velocity
        }))
    });""",
"""    const selfTracks = solveFreeLabNumerical(config, 'euler', 1).tracks;
    const frame = (): PlaybackFrame => ({
        time: state.time,
        progress: duration > 0 ? state.time / duration : 0,
        bodies: [
            {
                bodyId: selfTracks[0].bodyId,
                position: selfTracks[0].points[selfTracks[0].points.length - 1].position,
                velocity: selfTracks[0].points[selfTracks[0].points.length - 1].velocity
            }
        ]
    });""")
open(p,'w').write(s)
PY
echo "M2 exit=$(run m2)"; failed_list m2
restore $SRC/playback.ts

echo "### M3 Rendering 依赖具体求解算法"
backup $SRC/rendering.ts
python3 - <<'PY'
import re
p='/tmp/mut/physics-core/src/experiment/free-lab/rendering.ts'
s=open(p).read()
m=re.search(r"export function buildFreeLabScene\([^)]*\)[^{]*\{", s)
print("anchor:", m.group(0).replace('\n',' ')[:80])
s=s[:m.end()]+"\n    if (simulation.meta.solver !== 'analytical') throw new Error('MUTATION: 只有解析解才能渲染');"+s[m.end():]
open(p,'w').write(s)
PY
echo "M3 exit=$(run m3)"; failed_list m3
restore $SRC/rendering.ts

echo "### M4 toSimulationResultParts 伪造 meta.model"
backup $SRC/simulation.ts
python3 - <<'PY'
p='/tmp/mut/physics-core/src/experiment/free-lab/simulation.ts'
s=open(p).read()
old="""        meta: {
            solver: simulation.meta.solver === 'analytical' ? 'analytical' : 'numerical'
        },"""
new="""        meta: {
            solver: simulation.meta.solver === 'analytical' ? 'analytical' : 'numerical',
            model: 'free-lab-mechanics'
        } as never,"""
assert old in s
s=s.replace(old,new)
open(p,'w').write(s)
PY
echo "M4 exit=$(run m4)"; failed_list m4
restore $SRC/simulation.ts

echo "### M5 对照：把未接入算法 verlet 塞进支持列表"
backup $SRC/simulation.ts
python3 - <<'PY'
p='/tmp/mut/physics-core/src/experiment/free-lab/simulation.ts'
s=open(p).read()
s=s.replace("export const FREE_LAB_SOLVER_KINDS: readonly SolverKind[] = ['analytical', 'euler', 'rk4'];",
"export const FREE_LAB_SOLVER_KINDS: readonly SolverKind[] = ['analytical', 'euler', 'rk4', 'verlet'];")
open(p,'w').write(s)
PY
echo "M5 exit=$(run m5)"; failed_list m5
restore $SRC/simulation.ts

echo "### M6 恢复后基线 exit=$(run m6)"
git -C /tmp/mut status 2>/dev/null | head -2
