import type { BridgeConnection, BridgeOptions } from './bridge-v1.mjs';

export const HOST_ORIGIN: 'https://zhangjszs.github.io';
export function isLabOSEmbed(env?: Window): boolean;
export function connectPhysVisLabOS(callbacks: Omit<BridgeOptions, 'hostOrigin'>, env?: Window): BridgeConnection;
