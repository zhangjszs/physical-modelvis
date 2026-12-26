/**
 * 逐景截图已证明横排器件/图表或固定像素公式栏在手机宽度下被裁。
 * 保留原板书的相对布局与可读字号，明确提供横向滚动；不是缩小整个 Canvas。
 * 尚未逐景审查的板书不启用这一策略。
 */
const WIDE_BOARD_LAYOUTS: Readonly<Record<string, { width: number; height: number }>> = {
    photoelectric: { width: 900, height: 510 },
    'gas-law': { width: 880, height: 450 },
    'air-track': { width: 760, height: 380 },
    'force-composition': { width: 1000, height: 400 },
    refraction: { width: 700, height: 380 },
    thermistor: { width: 800, height: 390 },
    photoresistor: { width: 800, height: 390 },
    'strain-gauge': { width: 800, height: 390 },
    'light-control-switch': { width: 850, height: 420 },
    capillary: { width: 800, height: 390 },
    'liquid-crystal': { width: 800, height: 390 },
    'lc-oscillator': { width: 800, height: 500 },
    'energy-conservation': { width: 760, height: 430 },
    'resistance-law': { width: 800, height: 410 }
};

export function wideBoardLayout(sceneId: string) {
    return WIDE_BOARD_LAYOUTS[sceneId];
}
