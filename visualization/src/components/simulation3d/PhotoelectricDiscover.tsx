export type PhotoelectricPart = 'cathode' | 'anode';

export function PhotoelectricDiscover({
    part,
    onPartChange,
    threshold
}: {
    part: PhotoelectricPart | null;
    onPartChange: (part: PhotoelectricPart | null) => void;
    threshold: number | undefined;
}) {
    const choosePart = (target: PhotoelectricPart) => onPartChange(part === target ? null : target);
    const thresholdLabel =
        typeof threshold === 'number' && Number.isFinite(threshold) && threshold > 0
            ? `${threshold.toFixed(1)} THz`
            : '当前结果未提供';
    return (
        <section className="photoelectric-discover" aria-label="光电管部件导览">
            <div className="photoelectric-discover-actions">
                <button
                    type="button"
                    className="btn btn-sm"
                    aria-pressed={part === 'cathode'}
                    onClick={() => choosePart('cathode')}
                >
                    阴极 K
                </button>
                <button
                    type="button"
                    className="btn btn-sm"
                    aria-pressed={part === 'anode'}
                    onClick={() => choosePart('anode')}
                >
                    阳极 A
                </button>
            </div>
            {part && (
                <p role="status">
                    {part === 'cathode'
                        ? `阴极受光，频率低于极限频率时不会逸出光电子。目前极限频率：${thresholdLabel}。`
                        : '阳极收集已逸出的电子。即使阴极仍有电子逸出，反向电压达到截止电压时，电子也无法到达阳极，光电流为零。'}
                    {' 玻壳为示意位移，不影响物理计算。轮廓只标出部件，不表示是否有电子流。'}
                </p>
            )}
        </section>
    );
}
