import { hologramRig } from '../hologramRig';
/**
 * 振动/波/光学 rig 包 — 选必一
 * 机械波/声波/折射/全反射/偏振/干涉/衍射/振动/共振
 */
import type { SceneRig } from '../../EquipmentStage';
import { waveRig } from '../waveRig';
import { dopplerRig } from '../dopplerRig';
import { opticsRig } from '../opticsRig';
import { polarizationRig } from '../polarizationRig';
import { thinFilmRig, waveOpticsRig } from '../waveOpticsRig';
import { waterDiffractionRig } from '../waterDiffractionRig';
import { soundInterferenceRig } from '../soundInterferenceRig';
import { vibrationRig } from '../vibrationRig';
import { collisionRig } from '../collisionRig';
import { soundWaveformRig } from '../soundWaveformRig';
import { doublePendulumRig } from '../doublePendulumRig';

export default {
    'mechanical-wave': waveRig,
    'sound-waveform': soundWaveformRig,
    // doppler 曾误用 waveRig(读 extra.waveMedium, doppler 无) → 空台架+错误读数 (#159 F-A2); 改专用 rig
    'doppler-effect': dopplerRig,
    refraction: opticsRig,
    'total-internal-reflection': opticsRig,
    'polarization-malus': polarizationRig,
    hologram: hologramRig,
    interference: waveOpticsRig,
    'water-diffraction': waterDiffractionRig,
    'sound-interference': soundInterferenceRig,
    'single-slit': waveOpticsRig,
    'diffraction-grating': waveOpticsRig,
    'thin-film': thinFilmRig,
    'forced-vibration-freq': vibrationRig,
    'resonance-curve': vibrationRig,
    'double-pendulum-sync': doublePendulumRig,
    'projectile-collision': collisionRig
} as Record<string, SceneRig>;
