import { useMemo, useState } from 'react';
import { createDenseSeriesEvidence } from '../../scientific/fixtures/denseSeriesEvidence';

export default function DenseSeriesPreview() {
    const evidence = useMemo(createDenseSeriesEvidence, []);
    const [index, setIndex] = useState(0);
    const sample = evidence.raw[index]!;
    const cursorX = evidence.x(sample.timeS);
    const onCurve = evidence.display.includes(sample);
    return (
        <div>
            <p>合成夹具，非实测。曲线用保峰降采样，游标始终读取原始样本。</p>
            <p aria-label="样本统计">
                原始 {evidence.raw.length} 点 / 显示 {evidence.display.length} 点 · 峰 {evidence.max} / 谷{' '}
                {evidence.min}
            </p>
            <svg viewBox="0 0 600 160" width="100%" role="img" aria-label="高密合成曲线，缺测段留空">
                <path data-series="dense-display" d={evidence.path} fill="none" stroke="currentColor" strokeWidth="2" />
                <line x1={cursorX} x2={cursorX} y1="6" y2="154" stroke="currentColor" strokeDasharray="3 3" />
            </svg>
            <input
                type="range"
                aria-label="高密曲线原始样本游标"
                min={0}
                max={evidence.raw.length - 1}
                step={1}
                value={index}
                onChange={e => setIndex(Number(e.target.value))}
            />
            <p aria-label="原始样本读数">
                {sample.timeS.toFixed(3)} s · {sample.value === null ? '缺测' : `幅值 ${sample.value}`}
                {!onCurve && '（未绘制此原始样本）'}
            </p>
        </div>
    );
}
