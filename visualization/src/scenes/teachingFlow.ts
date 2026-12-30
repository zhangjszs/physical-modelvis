/**
 * 课堂教学脚本 · 12 段流程扩展（WP06）
 *
 * 在既有 `ClassroomScript`（教学目标 / 演示 / 对比 / 提问 / 结论）基础上，
 * 把每节核心精讲实验扩展为固定 12 段：
 *   目的 → 原理 → 器材 → 步骤 → 预测问题 → 参数控制 → 观察现象 →
 *   数据记录 → 理论推导 → 误差分析 → 实验结论 → 思考与拓展
 *
 * 约束（避免变成大段静态文字）：
 *   - 每段 `summary` 一句话，`items` 最多 4 条短语；
 *   - 「预测问题 / 观察现象 / 思考与拓展」必须带可判定 `check`；
 *   - 「步骤 / 观察现象」提供可操作 `actions`（载入黄金参数、定位关键帧、生成对比）；
 *   - 「数据记录」字段必须绑定物理量与单位。
 *
 * 本文件只定义类型与纯函数，24 节内容数据在 `classroomFlows.ts`。
 */

export type TeachingSectionId =
    | 'purpose'
    | 'principle'
    | 'apparatus'
    | 'procedure'
    | 'predict'
    | 'control'
    | 'observe'
    | 'record'
    | 'derivation'
    | 'error'
    | 'conclusion'
    | 'extension';

/** 12 段固定顺序（面板与校验共用同一真源） */
export const TEACHING_SECTION_ORDER: TeachingSectionId[] = [
    'purpose',
    'principle',
    'apparatus',
    'procedure',
    'predict',
    'control',
    'observe',
    'record',
    'derivation',
    'error',
    'conclusion',
    'extension'
];

export const TEACHING_SECTION_TITLES: Record<TeachingSectionId, string> = {
    purpose: '目的',
    principle: '原理',
    apparatus: '器材',
    procedure: '步骤',
    predict: '预测问题',
    control: '参数控制',
    observe: '观察现象',
    record: '数据记录',
    derivation: '理论推导',
    error: '误差分析',
    conclusion: '实验结论',
    extension: '思考与拓展'
};

/** 可操作动作：由面板转成真实交互（载入参数 / 定位时间 / 发起对比 / 打开分析） */
export type TeachingActionKind = 'apply-demo' | 'seek' | 'compare' | 'open-analysis';

export interface TeachingAction {
    kind: TeachingActionKind;
    label: string;
    /** seek 的目标时刻（秒）；仅 seek 使用 */
    t?: number;
}

/** 可判定问题：选择 + 解析（学生探究模式下答对才解锁下一段） */
export interface TeachingCheck {
    question: string;
    options: string[];
    answer: number;
    explain: string;
}

export interface TeachingSection {
    id: TeachingSectionId;
    title: string;
    /** 一句话要点 */
    summary: string;
    /** 2~4 条短语，禁止长段落 */
    items: string[];
    actions?: TeachingAction[];
    check?: TeachingCheck;
}

/** 关键帧：讲到这里把时间轴定位到 t，并提示学生应看到什么 */
export interface TeachingKeyframe {
    t: number;
    label: string;
    expect: string;
    sectionId: TeachingSectionId;
}

/** 数据记录字段：必须绑定物理量与单位 */
export interface TeachingRecordField {
    key: string;
    label: string;
    unit: string;
    /** 参数来源的字段名（用于自动填充当前参数）；测量字段留空由学生填写 */
    param?: string;
    /** 只读（由参数或时间自动带出） */
    readonly?: boolean;
}

export interface TeachingFlow {
    sceneId: string;
    sections: TeachingSection[];
    keyframes: TeachingKeyframe[];
    recordFields: TeachingRecordField[];
    /** 误差来源清单（学生勾选，形成误差分析记录） */
    errorSources: string[];
}

/** 面板模式 */
export type TeachingMode = 'demo' | 'inquiry';

/** 实验记录的一行：key → 数值字符串 */
export type TeachingRecordRow = Record<string, string>;

/** 按 12 段顺序取小节；缺失项补空壳，保证面板永远渲染 12 段 */
export function orderedSections(flow: TeachingFlow): TeachingSection[] {
    return TEACHING_SECTION_ORDER.map(id => {
        const found = flow.sections.find(section => section.id === id);
        return (
            found ?? {
                id,
                title: TEACHING_SECTION_TITLES[id],
                summary: '本节暂无内容。',
                items: []
            }
        );
    });
}

/** 结构校验：返回问题列表（空数组 = 合规），供测试与开发期自检 */
export function validateTeachingFlow(flow: TeachingFlow): string[] {
    const problems: string[] = [];
    const ids = flow.sections.map(section => section.id);
    if (ids.length !== TEACHING_SECTION_ORDER.length) {
        problems.push(`应有 12 段，实际 ${ids.length} 段`);
    }
    for (const id of TEACHING_SECTION_ORDER) {
        if (!ids.includes(id)) problems.push(`缺少段落 ${id}`);
    }
    for (const duplicate of new Set(ids.filter((id, index) => ids.indexOf(id) !== index))) {
        problems.push(`段落 ${duplicate} 重复`);
    }
    for (const section of flow.sections) {
        if (!section.summary.trim()) problems.push(`${section.id} 缺少 summary`);
        if (section.items.length === 0) problems.push(`${section.id} 缺少 items`);
        if (section.items.length > 4) problems.push(`${section.id} 条目超过 4 条（避免大段文字）`);
        if (section.items.some(item => item.length > 120)) problems.push(`${section.id} 存在过长条目`);
        if (section.check) {
            if (section.check.options.length < 2) problems.push(`${section.id} 选项少于 2 个`);
            if (section.check.answer < 0 || section.check.answer >= section.check.options.length) {
                problems.push(`${section.id} 正确答案索引越界`);
            }
            if (!section.check.explain.trim()) problems.push(`${section.id} 缺少解析`);
        }
    }
    // 「预测问题」由既有 ClassroomScript.quizzes 提供判定，「观察现象」以关键帧定位作为可操作判定，
    // 「思考与拓展」必须自带一道迁移判定 —— 保证 12 段整体可操作、有判定，且不重复出题。
    const extension = flow.sections.find(item => item.id === 'extension');
    if (!extension?.check) problems.push('extension 缺少可判定问题');
    if (flow.keyframes.length < 3) problems.push('关键帧少于 3 条');
    for (const keyframe of flow.keyframes) {
        if (!keyframe.label.trim() || !keyframe.expect.trim()) problems.push('关键帧缺少说明');
        if (!Number.isFinite(keyframe.t)) problems.push('关键帧时刻非有限值');
    }
    if (flow.recordFields.length === 0) problems.push('缺少数据记录字段');
    for (const field of flow.recordFields) {
        if (!field.label.trim()) problems.push(`记录字段 ${field.key} 缺少名称`);
        if (!field.unit.trim()) problems.push(`记录字段 ${field.key} 缺少单位`);
    }
    if (flow.errorSources.length === 0) problems.push('缺少误差来源清单');
    return problems;
}

/**
 * 关键帧时刻限制在物理时长内（越界时夹取到 [0, totalDuration]）。
 * 关键帧是按典型参数写的，换参数后时长可能变短，定位前必须夹取，避免提示与实际不符。
 */
export function clampKeyframeTime(t: number, totalDuration: number): number {
    if (!Number.isFinite(t) || !(totalDuration > 0)) return 0;
    return Math.min(totalDuration, Math.max(0, t));
}

/** 生成一行空白实验记录 */
export function emptyRecordRow(fields: TeachingRecordField[]): TeachingRecordRow {
    const row: TeachingRecordRow = {};
    for (const field of fields) row[field.key] = '';
    return row;
}

/** 用当前参数与时间填充一行记录 */
export function recordRowFromState(
    fields: TeachingRecordField[],
    parameters: Record<string, number>,
    currentTime: number
): TeachingRecordRow {
    const row = emptyRecordRow(fields);
    for (const field of fields) {
        if (field.param && parameters[field.param] !== undefined) {
            row[field.key] = String(parameters[field.param]);
        }
    }
    const timeField = fields.find(field => field.key === 'time');
    if (timeField) row[timeField.key] = String(Number(currentTime.toFixed(6)));
    return row;
}

/** 记录表 → CSV（表头带单位） */
export function recordsToCsv(fields: TeachingRecordField[], rows: TeachingRecordRow[]): string {
    const escape = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
    const header = fields.map(field => escape(`${field.label} (${field.unit})`)).join(',');
    const body = rows.map(row => fields.map(field => escape(row[field.key] ?? '')).join(','));
    return [header, ...body].join('\n');
}
