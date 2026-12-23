import { layoutOverlay, type OverlayPlacement, type OverlayPoint } from '../../scientific/overlayLayout';

const LABELS = { bob: '摆球', pivot: '支点', cathode: '阴极 K', anode: '阳极 A' } as const;
export type WorldAnchorId = keyof typeof LABELS;
export type WorldAnchor = { id: WorldAnchorId; point: { x: number; y: number; z: number } };

const WIDTH = 72;
const HEIGHT = 24;

export function WorldAnchorOverlay({ rootRef }: { rootRef: React.Ref<HTMLDivElement> }) {
    // 对读屏器使用已有读数组与部件按钮。可视引线不占键盘焦点、不拦截相机操作。
    return (
        <div className="world-anchor-overlay" aria-hidden="true" ref={rootRef}>
            <svg width="100%" height="100%">
                {Object.keys(LABELS).map(id => (
                    <path key={id} data-leader={id} />
                ))}
            </svg>
            {Object.entries(LABELS).map(([id, name]) => (
                <span key={id} data-anchor-label={id} hidden>
                    {name}
                </span>
            ))}
        </div>
    );
}

export function updateWorldAnchorOverlay(
    root: HTMLDivElement,
    anchors: readonly { id: WorldAnchorId; point: OverlayPoint | null }[],
    previous: readonly OverlayPlacement[]
): OverlayPlacement[] {
    const stage = root.getBoundingClientRect();
    const blockers = Array.from(
        document.querySelectorAll(
            '.classroom-top-bar, .stage-toolbar, .playback-controls, .view-preset-bar, .pendulum-stage-readout-panel, .photoelectric-discover, .measurement-toolbar'
        )
    )
        .map(element => element.getBoundingClientRect())
        .filter(rect => rect.width > 0 && rect.height > 0)
        .map(rect => ({
            x: rect.left - stage.left - 2,
            y: rect.top - stage.top - 2,
            width: rect.width + 4,
            height: rect.height + 4
        }));
    const top = Math.max(6, -stage.top + 6);
    const left = Math.max(6, -stage.left + 6);
    const right = Math.min(stage.width - 6, window.innerWidth - stage.left - 6);
    const bottom = Math.min(stage.height - 6, window.innerHeight - stage.top - 6);
    const next = layoutOverlay(
        { x: left, y: top, width: right - left, height: bottom - top },
        anchors.map(anchor => ({ ...anchor, width: WIDTH, height: HEIGHT })),
        blockers,
        previous
    );
    for (const badge of root.querySelectorAll<HTMLSpanElement>('[data-anchor-label]')) {
        const item = next.find(entry => entry.id === badge.dataset['anchorLabel']);
        if (badge.hidden === Boolean(item)) badge.hidden = !item;
        if (item) {
            const previousBox = previous.find(entry => entry.id === item.id)?.box;
            const x = item.box.x.toFixed(1);
            const y = item.box.y.toFixed(1);
            if (previousBox?.x.toFixed(1) !== x || previousBox.y.toFixed(1) !== y) {
                badge.style.transform = `translate(${x}px, ${y}px)`;
            }
        }
    }
    for (const leader of root.querySelectorAll<SVGPathElement>('[data-leader]')) {
        const item = next.find(entry => entry.id === leader.dataset['leader']);
        const path = item
            ? `M ${item.point.x.toFixed(1)} ${item.point.y.toFixed(1)} L ${item.leaderEnd.x.toFixed(1)} ${item.leaderEnd.y.toFixed(1)}`
            : '';
        if (path ? leader.getAttribute('d') !== path : leader.hasAttribute('d')) {
            if (path) leader.setAttribute('d', path);
            else leader.removeAttribute('d');
        }
    }
    return next;
}
