import { FREE_LAB_CONFIG_CODEC as CODEC, freeLabConfigHash, runFreeLab } from '/workspace/physical-modelvis-1humw2ps/physics-core/dist/index.js';
import { readFileSync } from 'node:fs';
const text = readFileSync('/workspace/physical-modelvis-1humw2ps/docs/wp07/experiment-examples/spring-oscillator.json', 'utf8');
const c = CODEC.deserialize(text);
const r = runFreeLab(c, { solver: 'rk4', substeps: 4, timestamp: '1970-01-01T00:00:00.000Z' });
const payload = { hash: freeLabConfigHash(c), serialized: CODEC.serialize(c), traj: r.tracks, charts: r.charts, meta: { dt: r.meta.dt } };
console.log(JSON.stringify(payload));
