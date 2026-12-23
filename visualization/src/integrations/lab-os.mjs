import { connectLabOS } from './bridge-v1.mjs';

// 固定宿主 Origin，不从 URL、referrer 或消息推导信任。
export const HOST_ORIGIN = 'https://zhangjszs.github.io';

// 仅表示本地 opt-in 条件，不证明父窗口身份或握手成功。
export function isLabOSEmbed(env = window) {
    return (
        env.location.protocol === 'https:' &&
        env.location.origin !== HOST_ORIGIN &&
        env.parent !== env &&
        env.parent === env.top &&
        new URLSearchParams(env.location.search).get('embed') === 'os'
    );
}

export function connectPhysVisLabOS(callbacks, env = window) {
    if (!isLabOSEmbed(env)) return { connected: false, ready: () => false, dispose: () => {} };
    return connectLabOS({ ...callbacks, hostOrigin: HOST_ORIGIN }, env);
}
