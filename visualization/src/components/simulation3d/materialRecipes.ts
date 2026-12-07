/** Only scalar parameters are shared, never GPU materials or textures. */
type SurfaceRecipe = Readonly<{ color: number; metalness: number; roughness: number }>;

export const MATERIAL_RECIPES = Object.freeze({
    glass: Object.freeze({
        color: 0xe0f2fe,
        metalness: 0,
        roughness: 0.12,
        transparent: true,
        opacity: 0.22,
        transmission: 0,
        depthWrite: false,
        ior: 1.48
    }),
    metal: Object.freeze({ color: 0x94a3b8, metalness: 0.9, roughness: 0.2 }),
    rubber: Object.freeze({ color: 0x1e293b, metalness: 0.02, roughness: 0.82 }),
    plastic: Object.freeze({ color: 0x0f172a, metalness: 0.2, roughness: 0.5 })
} satisfies Record<'glass' | 'metal' | 'rubber' | 'plastic', SurfaceRecipe & { [key: string]: number | boolean }>);

/** Clone only numeric recipe data; local materials can then be disposed independently. */
export function surfaceRecipe(name: keyof typeof MATERIAL_RECIPES, overrides: Partial<SurfaceRecipe> = {}) {
    return { ...MATERIAL_RECIPES[name], ...overrides };
}

export function localOutlineRecipe() {
    return { color: 0xfacc15, depthTest: false, depthWrite: false };
}
