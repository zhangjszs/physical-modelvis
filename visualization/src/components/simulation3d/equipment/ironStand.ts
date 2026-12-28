/**
 * 铁架台 — 15+ 个实验的通用支架
 */
import * as THREE from 'three';
import { makeBox, makeCylinder, makeMetalMaterial } from '../primitives';

export interface IronStandHandles {
    base: THREE.Mesh;
    rod: THREE.Mesh;
    clamp: THREE.Mesh;
    group: THREE.Group;
}

export function createIronStand(height = 2.2): {
    group: THREE.Group;
    handles: IronStandHandles;
} {
    const group = new THREE.Group();

    // 底座
    const base = makeBox(0.8, 0.06, 0.5, 0x334155, 0.4, 0.2);
    base.position.set(0, 0.03, 0);
    group.add(base);

    // 立柱
    // 镀铬立柱改走共享金属材质：铁架台出现在 15+ 个实验里，金属感（环境反射 +
    // 各向异性高光）是"廉价几何堆叠"与"真实器材"最直观的差别所在。
    const rod = makeCylinder(0.04, height, 0x64748b, 0.3, 0.4);
    (rod.material as THREE.Material).dispose();
    rod.material = makeMetalMaterial(0x94a3b8, { roughness: 0.2 });
    rod.position.set(0, height / 2 + 0.06, 0);
    group.add(rod);

    // 夹具
    const clamp = makeBox(0.28, 0.1, 0.2, 0x1f2937, 0.36);
    clamp.position.set(0, height * 0.7, 0.18);
    group.add(clamp);

    return { group, handles: { base, rod, clamp, group } };
}
