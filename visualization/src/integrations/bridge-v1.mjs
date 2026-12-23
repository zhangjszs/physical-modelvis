/**
 * Kerwin Lab OS app-side bridge v1. Copy into the app's own source tree.
 * No networking, DOM styling, credentials, remote commands or implicit trust.
 */
export const BRIDGE_VERSION = 1;
export function connectLabOS({hostOrigin, onTheme, onVisibility}, env = window) {
  const inactive = {connected:false, ready:()=>false, dispose:()=>{}};
  let host;
  try { host = new URL(hostOrigin); } catch { return inactive; }
  if (host.protocol !== 'https:' || host.origin !== hostOrigin ||
      host.username || host.password || host.origin === env.location.origin ||
      env.parent === env || new URLSearchParams(env.location.search).get('embed') !== 'os') return inactive;
  const parent = env.parent;
  let disposed = false;
  function receive(event) {
    if (disposed || event.origin !== hostOrigin || event.source !== parent) return;
    const data = event.data;
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.version !== BRIDGE_VERSION) return;
    if (data.type === 'OS_THEME_SYNC' && (data.theme === 'dark' || data.theme === 'light')) {
      onTheme?.(data.theme);
    } else if (data.type === 'OS_WINDOW_VISIBILITY' && typeof data.visible === 'boolean' &&
        typeof data.focused === 'boolean' && (!data.focused || data.visible)) {
      onVisibility?.({visible:data.visible, focused:data.focused});
    }
  }
  env.addEventListener('message', receive);
  return {
    connected:true,
    ready() {
      if (disposed) return false;
      parent.postMessage({type:'APP_READY',version:BRIDGE_VERSION}, hostOrigin);
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      env.removeEventListener('message', receive);
    },
  };
}
