export const BRIDGE_VERSION: 1;
export interface BridgeOptions {
 hostOrigin: string;
 onTheme?: (theme: 'dark'|'light') => void;
 onVisibility?: (state: {visible:boolean; focused:boolean}) => void;
}
export interface BridgeConnection {
 /** Local opt-in only; not a host acknowledgement. */
 connected: boolean;
 /** Send APP_READY after initialization. */
 ready(): boolean;
 dispose(): void;
}
export function connectLabOS(options: BridgeOptions, env?: Window): BridgeConnection;
