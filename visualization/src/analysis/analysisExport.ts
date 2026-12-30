/**
 * 分析结果导出 — CSV 文本生成（纯函数）与浏览器下载。
 * 表头一律带单位，避免导出后成为「裸数」。
 */

import { csvRow } from '../utils/exportCsv';
import type { AnalysisSeries, LinearFitResult, IntegralResult, DeltaResult } from './chartAnalysis';
import { formatNumber } from './chartAnalysis';

export interface AnalysisExportInput {
    sceneId: string;
    /** 分析时选中的物理量（含单位） */
    series: AnalysisSeries[];
    cursorX: number;
    delta: Array<{ series: AnalysisSeries; delta: DeltaResult }>;
    integrals: Array<{ series: AnalysisSeries; integral: IntegralResult }>;
    fits: Array<{ series: AnalysisSeries; fit: LinearFitResult }>;
    theory: Array<{
        label: string;
        unit: string;
        theoretical: number | null;
        measured: number | null;
        relativeError: number | null;
    }>;
    /** 数据记录行（教学侧记录） */
    records?: Array<Record<string, number | string>>;
    /** 数据记录字段（含单位） */
    recordFields?: Array<{ key: string; label: string; unit: string }>;
}

/**
 * 生成分析 CSV：
 * 1) 元信息（场景、导出时间、游标位置带单位）
 * 2) 各物理量的差值/积分/拟合（每行都带单位）
 * 3) 理论值与实验值对照
 * 4) 实验记录表
 * 5) 选中曲线的原始采样（带单位表头）
 */
export function buildAnalysisCsv(input: AnalysisExportInput, timestamp = new Date().toISOString()): string {
    const sections: string[] = [];
    sections.push(
        [
            `# 实验数据分析导出`,
            `# scene: ${input.sceneId}`,
            `# exported: ${timestamp}`,
            `# 游标: ${formatNumber(input.cursorX)}（各曲线横轴单位见下表）`
        ].join('\n')
    );

    const analysisRows: string[] = [
        csvRow(['项目', '物理量', '数值', '单位', '备注']),
        ...input.delta.map(({ series, delta }) =>
            csvRow([
                '两点差值',
                `${series.label} Δ`,
                formatNumber(delta.dy),
                series.yUnit,
                `Δ${series.xLabel}=${formatNumber(delta.dx)} ${series.xUnit}`
            ])
        ),
        ...input.delta.map(({ series, delta }) =>
            csvRow(['割线斜率', `${series.label} 对 ${series.xLabel}`, formatNumber(delta.slope), delta.slopeUnit, ''])
        ),
        ...input.integrals.map(({ series, integral }) =>
            csvRow([
                '曲线积分',
                `∫${series.label} d${series.xLabel}`,
                formatNumber(integral.signedArea),
                integral.unit,
                `区间 ${formatNumber(integral.from)}~${formatNumber(integral.to)} ${series.xUnit}`
            ])
        ),
        ...input.fits.map(({ series, fit }) =>
            csvRow([
                '线性拟合',
                `${series.label} ~ ${series.xLabel} 斜率`,
                formatNumber(fit.slope),
                fit.slopeUnit,
                `R²=${formatNumber(fit.r2, 6)}`
            ])
        ),
        ...input.fits.map(({ series, fit }) =>
            csvRow([
                '线性拟合',
                `${series.label} ~ ${series.xLabel} 截距`,
                formatNumber(fit.intercept),
                fit.interceptUnit,
                `n=${fit.n}`
            ])
        )
    ];
    sections.push(['# === 分析结果 ===', ...analysisRows].join('\n'));

    if (input.theory.length) {
        const theoryRows = [
            csvRow(['指标', '理论值', '实验值', '绝对误差', '相对误差', '单位']),
            ...input.theory.map(item =>
                csvRow([
                    item.label,
                    formatNumber(item.theoretical),
                    formatNumber(item.measured),
                    formatNumber(
                        item.theoretical !== null && item.measured !== null
                            ? Math.abs(item.measured - item.theoretical)
                            : null
                    ),
                    item.relativeError === null ? '—' : `${formatNumber(item.relativeError * 100, 3)}%`,
                    item.unit
                ])
            )
        ];
        sections.push(['# === 理论值 / 实验值对照 ===', ...theoryRows].join('\n'));
    }

    if (input.records?.length && input.recordFields?.length) {
        const header = csvRow(input.recordFields.map(f => `${f.label} (${f.unit || '—'})`));
        const body = input.records.map(row =>
            csvRow(
                input.recordFields!.map(f =>
                    typeof row[f.key] === 'number' ? (row[f.key] as number) : String(row[f.key] ?? '')
                )
            )
        );
        sections.push(['# === 实验记录 ===', header, ...body].join('\n'));
    }

    for (const series of input.series) {
        const header = csvRow([`${series.xLabel} (${series.xUnit})`, `${series.label} (${series.yUnit})`]);
        const body = series.points.map(p => csvRow([p.x, p.y]));
        sections.push([`# === 曲线 ${series.key} ===`, header, ...body].join('\n'));
    }

    return sections.join('\n\n');
}

/** 浏览器下载 PNG Blob */
export function downloadPng(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
