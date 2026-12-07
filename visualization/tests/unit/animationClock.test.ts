import { expect, it } from 'vitest';
import { createAnimationClock } from '../../src/scientific/animationClock';

it('物理不参与：展示时间与开合连续推进，切 A/K 不会复位，反向可回到原位', () => {
    const clock = createAnimationClock();
    expect(clock.tick(400, true)).toEqual({ seconds: 0, reveal: 0 });
    const half = clock.tick(450, true).reveal;
    expect(half).toBeGreaterThan(0);
    expect(clock.tick(500, true).reveal).toBeGreaterThan(half);
    expect(clock.tick(550, false).reveal).toBeCloseTo(half);
    expect(clock.tick(600, false).reveal).toBe(0);
});

it('前后台跳跃、倒退时钟及减少动态效果分别有界处理', () => {
    const clock = createAnimationClock();
    clock.tick(0, false);
    const wake = clock.tick(10000, true);
    expect(wake.seconds).toBe(0.05);
    expect(wake.reveal).toBeLessThan(0.2);
    expect(clock.tick(9999, true)).toEqual(wake);
    expect(clock.tick(Number.NaN, true, true).reveal).toBe(1);
    expect(clock.tick(10001, false, true).reveal).toBe(0);
});
