/**
 * 这些场景的 trajectories 是兼容旧接口的参数扫描、读数或占位序列，
 * 不是以米为单位的粒子轨迹。不得用其数值计算 3D 镜头包围盒。
 * 数据语义由模型源代码确定，不按数值大小猜测。
 */
export const NON_SPATIAL_SCENES = [
    'micro-deformation',
    'electroscope',
    'diffraction-grating',
    'em-wave-communication',
    'thermistor',
    'photoresistor',
    'strain-gauge',
    'light-control-switch',
    'liquid-mixing',
    'joule-mechanical',
    'joule-electrical',
    'adiabatic-compression',
    'heat-transfer',
    'perpetuum-mobile',
    'heat-direction',
    'black-body',
    'ac-current',
    // 仪器/电路占位点，或电荷、电流、频率、电容等非空间序列。
    'vernier-caliper-tool',
    'micrometer-tool',
    'multimeter-tool',
    'circuit',
    'bulb-vi',
    'capacitor-charge',
    'parallel-plate-capacitor',
    'load-voltage',
    'resistance-law',
    'electrostatic-induction',
    'coulomb-force-explore',
    'electrostatic-shielding',
    'faraday-cup',
    'ampere-force',
    'em-wave-hertz',
    'lc-oscillator',
    'efield-lines',
    'current-magnetic',
    'em-induction',
    'current-balance',
    'eddy-current',
    'em-damping',
    'mutual-inductance',
    'self-inductance',
    'em-spectrum',
    'hall-effect',
    'reed-switch',
    'security-alarm',
    // 光学/声学：干涉屏扫描、波形采样或静态占位，不是质点米制运动。
    'photoelectric',
    'interference',
    'water-diffraction',
    'thin-film',
    'hologram',
    'single-slit',
    'polarization-malus',
    'resonance-curve',
    'sound-waveform',
    // 热学和原子：温度、压强、能量、核数、频次等。
    'gas-law',
    'energy-transformation',
    'bohr',
    'bohr-orbit',
    'diffusion',
    'molecular-force',
    'oil-film',
    'melting-curve',
    'surface-tension',
    'capillary',
    'wetting',
    'liquid-crystal',
    'electron-diffraction',
    'decay-statistics',
    'cosmic-ray',
    'neutron-discovery',
    'fission-chain',
    // 力矢量扫描、扭矩/扭转角和月地比例均非质点米制轨迹。
    'force-composition',
    'cavendish',
    'moon-earth-test'
] as const;
const nonSpatial = new Set<string>(NON_SPATIAL_SCENES);

/** 静态几何/示意径迹仍留给器材渲染，但不能将其当作 SI 质点运动读数。 */
export const NON_KINEMATIC_SPATIAL_SCENES = [
    'center-of-gravity',
    'sound-interference',
    'refraction',
    'total-internal-reflection',
    'radioactive',
    'geiger-counter',
    // 散射轨迹是真实模型的教学示意坐标 (fm)，但速度未计算。
    'alpha-scattering'
] as const;
const nonKinematicSpatial = new Set<string>(NON_KINEMATIC_SPATIAL_SCENES);

/** 真实声源运动保留运动状态与 3D 轨迹，但实验图表应优先呈现多普勒频移。 */
export const NATIVE_CHART_MOTION_SCENES = ['doppler-effect'] as const;
const nativeChartMotion = new Set<string>(NATIVE_CHART_MOTION_SCENES);

export function usesSpatialTrajectory(sceneId: string): boolean {
    return !nonSpatial.has(sceneId);
}

export function usesKinematicState(sceneId: string): boolean {
    return usesSpatialTrajectory(sceneId) && !nonKinematicSpatial.has(sceneId);
}

export function usesNativeModelChart(sceneId: string): boolean {
    // 力合成已有独立的 F–θ 交互图表，不必换成通用原始图表。
    if (sceneId === 'force-composition') return false;
    return !usesKinematicState(sceneId) || nativeChartMotion.has(sceneId);
}
