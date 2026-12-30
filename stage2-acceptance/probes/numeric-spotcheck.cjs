/* 独立数值抽查：用教材公式重算板书读数，与画面读数比对（不读引擎实现） */
const g = 9.8;
const round = (v, n) => (Math.abs(v) < 1e-3 && v !== 0 ? Number(v.toPrecision(3)) : Number(v.toFixed(n)));
const near = (a, b, tol = 0.005) => Math.abs(a - b) <= Math.abs(b) * tol + 1e-12;
const rows = [];

function check(scene, label, expected, shown, unit, tol) {
    rows.push({ scene, label, expected: round(expected, 4), shown, unit, ok: near(expected, shown, tol ?? 0.005) });
}

// 1. 平抛（v0=20, θ=45°, h0=2, t=1.269）
{
    const v0 = 20;
    const th = (45 * Math.PI) / 180;
    const t = 1.269;
    check('projectile', 'x = v₀cosθ·t', v0 * Math.cos(th) * t, 17.95, 'm', 0.01);
    check('projectile', 'y = h₀+v₀sinθ·t−½gt²', 2 + v0 * Math.sin(th) * t - 0.5 * g * t * t, 12.06, 'm', 0.01);
    check('projectile', 'vₓ', v0 * Math.cos(th), 14.14, 'm/s');
    check('projectile', 'vᵧ = v₀sinθ−gt', v0 * Math.sin(th) - g * t, 1.71, 'm/s', 0.01);
}
// 2. 自由落体（h0=20, t=1.260）
{
    check('free-fall', 's = ½gt²', 0.5 * g * 1.26 * 1.26, 7.78, 'm');
    check('free-fall', 'v = gt', g * 1.26, 12.35, 'm/s');
}
// 3. 弹簧振子（k=10, m=1, A=0.5, t=2.1）
{
    const w = Math.sqrt(10);
    check('spring', 'T = 2π√(m/k)', (2 * Math.PI) / w, 1.987, 's');
    check('spring', 'x = A·cos(ωt)', 0.5 * Math.cos(w * 2.1), 0.468, 'm', 0.01);
    check('spring', 'v = −Aω·sin(ωt)', -0.5 * w * Math.sin(w * 2.1), -0.553, 'm/s', 0.01);
}
// 4. 匀速圆周（r=1, ω=3, m=0.2）
{
    check('circular', 'v = ωr', 3, 3.0, 'm/s');
    check('circular', 'a = ω²r', 9, 9.0, 'm/s²');
    check('circular', 'T = 2π/ω', (2 * Math.PI) / 3, 2.094, 's');
    check('circular', 'F = mω²r', 0.2 * 9, 1.8, 'N');
}
// 5. 带电粒子磁场（q=2e-6, m=2e-8, B=0.5, v=25）
{
    const q = 2e-6;
    const m = 2e-8;
    const B = 0.5;
    const v = 25;
    check('magnetic-field', 'R = mv/(qB)', (m * v) / (q * B), 0.5, 'm');
    check('magnetic-field', 'T = 2πm/(qB)', (2 * Math.PI * m) / (q * B), 0.1257, 's');
    check('magnetic-field', 'f = qvB', q * v * B, 2.5e-5, 'N', 0.02);
}
// 6. 双缝（λ=600nm, d=0.5mm, L=2m）
{
    check('interference', 'Δy = λL/d', (600e-9 * 2) / 0.5e-3 * 1000, 2.4, 'mm');
}
// 7. 单缝（a=0.1mm, λ=550nm, 引擎用 L=1.5m）
{
    const theta = Math.asin(550e-9 / 0.1e-3);
    check('single-slit', 'θ₁ = arcsin(λ/a)', (theta * 180) / Math.PI, 0.32, '°', 0.02);
    check('single-slit', '中央明纹宽 = 2L·tanθ₁ (L=1.5m)', 2 * 1.5 * Math.tan(theta) * 1000, 16.5, 'mm');
}
// 8. 水波（λ=4cm, a=5cm）
{
    check('water-diffraction', 'θ = arcsin(λ/a)', (Math.asin(4 / 5) * 180) / Math.PI, 53.1, '°');
}
// 9. 单摆（L=1, θ₀=15°, θ=13.0°）
{
    const v = Math.sqrt(2 * g * 1 * (Math.cos((13 * Math.PI) / 180) - Math.cos((15 * Math.PI) / 180)));
    check('simple-pendulum', 'v = √(2gL(cosθ−cosθ₀))', v, 0.41, 'm/s', 0.03);
    check('simple-pendulum', 'T₀ = 2π√(L/g)（小角）', (2 * Math.PI) / Math.sqrt(g), 2.007, 's');
}
// 10. 全息（λ=632.8nm, θr=30°, θo=−10°）
{
    const dsin = Math.sin((30 * Math.PI) / 180) - Math.sin((-10 * Math.PI) / 180);
    check('hologram', 'Λ = λ/|sinθr−sinθo|', (632.8 / dsin) / 1000, 0.94, 'μm');
    check('hologram', '密度 = 1/Λ', 1000 / (632.8 / dsin) * 1000, 1065, '线/mm', 0.01);
}
// 11. 电磁感应（B=0.5, S=0.01, N=100）
{
    check('em-induction', 'Φ = NBS', 100 * 0.5 * 0.01, 0.5, 'Wb');
}
// 12. α 散射 k（引擎 k=2Ze²/(5E)，板书公式写 2Ze²/(4πε₀E)）
{
    const Z = 79;
    const E = 5;
    const shownK = 9.1;
    const formulaK = (2 * Z * 1.44) / E; // 板书公式口径
    rows.push({
        scene: 'alpha-scattering',
        label: 'k：板书公式 2Ze²/(4πε₀Eₖ) 代入 Z=79,E=5MeV',
        expected: round(formulaK, 3),
        shown: shownK,
        unit: 'fm',
        ok: near(formulaK, shownK, 0.005)
    });
}

const fails = rows.filter(r => !r.ok);
for (const r of rows) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.scene} · ${r.label}: 期望 ${r.expected} ${r.unit} / 画面 ${r.shown}`);
}
console.log(`\n合计 ${rows.length} 项 · 通过 ${rows.length - fails.length} · 失败 ${fails.length}`);
process.exitCode = fails.length ? 1 : 0;
