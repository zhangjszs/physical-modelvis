/**
 * 这些场景的 trajectories 是兼容旧接口的参数扫描、读数或占位序列，
 * 不是以米为单位的粒子轨迹。不得用其数值计算 3D 镜头包围盒。
 * 数据语义由模型源代码确定，不按数值大小猜测。
 */
const NON_SPATIAL_SCENES = new Set([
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
    'ac-current'
]);

export function usesSpatialTrajectory(sceneId: string): boolean {
    return !NON_SPATIAL_SCENES.has(sceneId);
}
