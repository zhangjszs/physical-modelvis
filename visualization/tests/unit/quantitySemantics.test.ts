import { expect, it } from 'vitest';
import {
    QUANTITY_SEMANTICS,
    quantityColor,
    quantityCssColor,
    quantityLegend
} from '../../src/scientific/quantitySemantics';
import { COLORS } from '../../src/utils/colorMap';

it('灰阶下速度、加速度、合力靠互异线型、符号和 SI 单位也能辨别', () => {
    expect(QUANTITY_SEMANTICS.velocity.dash).toEqual([]);
    expect(QUANTITY_SEMANTICS.acceleration.dash).toEqual([6, 4]);
    expect(QUANTITY_SEMANTICS.force.dash).toEqual([8, 3, 1, 3]);
    expect(quantityLegend('velocity')).toBe('速度 v（m/s，实线）');
    expect(quantityLegend('acceleration')).toBe('加速度 a（m/s²，虚线）');
    expect(quantityLegend('force')).toBe('合力 ΣF（N，点划线）');
    expect(quantityLegend('appliedForce')).not.toContain('合力');
});

it('亮暗主题复用现有令牌，未指定主题时沿用物理量色表', () => {
    expect(quantityColor('acceleration', 'light')).not.toBe(quantityColor('acceleration', 'dark'));
    expect(quantityColor('velocity')).toBe(COLORS.velocity);
    expect(quantityCssColor('velocity')).toBe('var(--ok)');
});
