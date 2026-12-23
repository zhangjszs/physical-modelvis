import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createPhototube } from '../../src/components/simulation3d/equipment/phototube';
import { MATERIAL_RECIPES, localOutlineRecipe, surfaceRecipe } from '../../src/components/simulation3d/materialRecipes';
import { disposeObject } from '../../src/components/simulation3d/primitives';

describe('instance-local scientific materials', () => {
    it('copies scalar recipes without changing immutable defaults or another highlight', () => {
        const first = surfaceRecipe('metal');
        first.color = 0x000000;
        expect(surfaceRecipe('metal').color).toBe(0x94a3b8);
        expect(Object.isFrozen(MATERIAL_RECIPES.glass)).toBe(true);
        expect(MATERIAL_RECIPES.rubber.roughness).toBeGreaterThan(MATERIAL_RECIPES.metal.roughness);
        const a = new THREE.LineBasicMaterial(localOutlineRecipe());
        const b = new THREE.LineBasicMaterial(localOutlineRecipe());
        a.color.setHex(0x000000);
        expect(b.color.getHex()).toBe(0xfacc15);
        a.dispose();
        b.dispose();
    });

    it('keeps a surviving glass envelope and its electrodes after another tube is faded, highlighted and released', () => {
        const a = createPhototube();
        const b = createPhototube();
        const disposed = vi.spyOn(a.handles.bulb.material, 'dispose');
        const survivor = vi.spyOn(b.handles.bulb.material, 'dispose');
        a.handles.bulb.material.opacity = 0.04;
        a.handles.cathodePlate.material.emissive.setHex(0xfacc15);
        disposeObject(a.group);
        expect(disposed).toHaveBeenCalledOnce();
        expect(survivor).not.toHaveBeenCalled();
        expect(b.handles.bulb.material).toMatchObject({
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
            side: THREE.DoubleSide
        });
        expect(b.handles.bulb.renderOrder).toBeGreaterThan(b.handles.lightBeam.renderOrder);
        expect(b.handles.cathodePlate.material.emissive.getHex()).toBe(0);
        expect(b.handles.anodeRing.material).not.toBe(a.handles.anodeRing.material);
        disposeObject(b.group);
        expect(survivor).toHaveBeenCalledOnce();
    });
});
