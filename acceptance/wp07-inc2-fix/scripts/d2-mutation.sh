#!/usr/bin/env bash
# D2 复核：把渲染层改回"只接受 analytical"，3 例应转红；还原后应恢复全绿
# 用法：在仓库副本（如 /tmp/mut3，node_modules 已就绪）根目录执行
set -u
# 在仓库根执行
cd physics-core
SRC=src/experiment/free-lab/rendering.ts
cp "$SRC" /tmp/rendering.bak
python3 - <<'PY'
import re
p='src/experiment/free-lab/rendering.ts'
s=open(p).read()
m=re.search(r"export function buildFreeLabScene\([^)]*\)[^{]*\{", s)
open(p,'w').write(s[:m.end()]+"\n    if (simulation.meta.solver !== 'analytical') throw new Error('MUTATION: 只有解析解才能渲染');"+s[m.end():])
PY
npx --no-install vitest run tests/unit/free-lab-boundaries.test.ts tests/unit/experiment-contract.test.ts 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -E "×|Tests |Test Files"
cp /tmp/rendering.bak "$SRC"
echo "--- 还原后 ---"
npx --no-install vitest run tests/unit/free-lab-boundaries.test.ts tests/unit/experiment-contract.test.ts 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -E "Tests |Test Files"
