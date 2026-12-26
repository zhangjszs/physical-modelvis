/** 逐页实拍确认 3D 长标牌难读的具体场景。只移动现有 rig 的读数，不重算物理。 */
const READOUT_KEYS: Readonly<Record<string, readonly string[]>> = {
    'water-diffraction': ['statusLabel', 'dataLabel'],
    hologram: ['label'],
    'self-inductance': ['currentLabel', 'infoLabel'],
    diffusion: ['label'],
    'brownian-motion': ['label'],
    'oil-film': ['label'],
    'surface-tension': ['label'],
    'liquid-crystal': ['label', 'voltageIndicator'],
    'joule-electrical': ['label'],
    'heat-transfer': ['label'],
    'heat-direction': ['label'],
    'electron-diffraction': ['label']
};

export const rigReadoutKeys = (sceneId: string): readonly string[] => READOUT_KEYS[sceneId] ?? [];
