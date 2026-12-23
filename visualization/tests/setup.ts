import '@testing-library/jest-dom';

// jsdom 31.1 起默认视口 1024×768，并实现 matchMedia。
// InspectorPanel 在 max-width: 1180px 时默认收起检查器；工作台单测按桌面布局运行。
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const nativeMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = ((query: string) => {
        const media = nativeMatchMedia(query);
        if (query === '(max-width: 1180px)') {
            return {
                matches: false,
                media: query,
                onchange: null,
                addListener: () => undefined,
                removeListener: () => undefined,
                addEventListener: () => undefined,
                removeEventListener: () => undefined,
                dispatchEvent: () => false
            } as MediaQueryList;
        }
        return media;
    }) as typeof window.matchMedia;
}

// jsdom 抛出 "Not implemented: HTMLCanvasElement.prototype.getContext"。
// makeTextSprite / updateTextSprite 需要 2d context; 提供 no-op mock 让其在 Node 环境可用。
if (typeof HTMLCanvasElement !== 'undefined') {
    const noop = () => undefined;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, _type: string) {
        return new Proxy(
            { canvas: this },
            {
                get(target, prop) {
                    if (prop in target) return (target as Record<string | symbol, unknown>)[prop];
                    if (prop === 'measureText') return () => ({ width: 100 });
                    return noop;
                },
                set() {
                    return true;
                }
            }
        );
    } as typeof HTMLCanvasElement.prototype.getContext;
}
