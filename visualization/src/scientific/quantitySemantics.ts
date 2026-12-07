import { COLORS } from '../utils/colorMap';
import { THEME_TOKEN_SOURCES, getThemeTokens, type ThemeMode, type ThemeTokenKey } from '../utils/themeTokens';

type QuantityStyle = {
    name: string;
    symbol: string;
    unit: string;
    line: '实线' | '虚线' | '点划线';
    dash: readonly number[];
    themeKey: ThemeTokenKey;
    colorKey: keyof typeof COLORS;
};

/** W11：视觉语义不负责推导、采样或换算物理量。 */
export const QUANTITY_SEMANTICS = {
    velocity: { name: '速度', symbol: 'v', unit: 'm/s', line: '实线', dash: [], themeKey: 'ok', colorKey: 'velocity' },
    acceleration: {
        name: '加速度',
        symbol: 'a',
        unit: 'm/s²',
        line: '虚线',
        dash: [6, 4],
        themeKey: 'warn',
        colorKey: 'acceleration'
    },
    force: {
        name: '合力',
        symbol: 'ΣF',
        unit: 'N',
        line: '点划线',
        dash: [8, 3, 1, 3],
        themeKey: 'err',
        colorKey: 'force'
    },
    appliedForce: {
        name: '分力',
        symbol: 'F',
        unit: 'N',
        line: '点划线',
        dash: [8, 3, 1, 3],
        themeKey: 'err',
        colorKey: 'force'
    }
} as const satisfies Record<string, QuantityStyle>;

export type ScientificQuantity = keyof typeof QUANTITY_SEMANTICS;

export function quantityColor(quantity: ScientificQuantity, theme?: ThemeMode | boolean): string {
    const style = QUANTITY_SEMANTICS[quantity];
    return theme === undefined ? COLORS[style.colorKey] : getThemeTokens(theme)[style.themeKey];
}

export function quantityCssColor(quantity: ScientificQuantity): string {
    return `var(${THEME_TOKEN_SOURCES[QUANTITY_SEMANTICS[quantity].themeKey]})`;
}

export function quantityLegend(quantity: ScientificQuantity): string {
    const { name, symbol, unit, line } = QUANTITY_SEMANTICS[quantity];
    return `${name} ${symbol}（${unit}，${line}）`;
}

/** 两种视图使用同一屏幕比例；截断只影响形状，读数仍是物理真值。 */
export const SCIENTIFIC_VELOCITY_SCALE = { pixelsPerMps: 32, maxPixels: 72 } as const;
