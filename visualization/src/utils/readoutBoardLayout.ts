/** 经手机截图确认顶部 HUD 遮挡标题、底部说明被裁的板书。 */
export const READOUT_BOARD_SCENES = [
    'uniform-accelerated',
    'collision',
    'electric-field',
    'magnetic-field',
    'em-combined',
    'mechanical-wave',
    'orbital',
    'hooke-law',
    'galileo-incline',
    'newton-first-law',
    'newton-tube',
    'reaction-time',
    'ticker-timer',
    'inertia',
    'newton-second-law',
    'overweight',
    'alpha-scattering'
] as const;
const scenes = new Set<string>(READOUT_BOARD_SCENES);
export const hasReadoutBoardLayout = (sceneId: string): boolean => scenes.has(sceneId);
