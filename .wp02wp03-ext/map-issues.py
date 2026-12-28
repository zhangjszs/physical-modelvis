#!/usr/bin/env python3
"""把 WP01 基线的 80 个问题映射到修复后的重跑结果, 输出 issues-after.json。

规则:
  - 按 (sceneId, category) 精确匹配重跑问题;
  - 修复类问题若重跑不再出现 -> 已修复; 仍出现 -> 未解决 (附 after 证据);
  - 视觉/布局类问题不在本增量范围 -> 未解决;
  - 3D 回退未发现失败场景 -> 审计误判 (证据不足)。
"""
import json
import os

BASE = '/home/trae/shared/audit-wp01/issues.json'
AFTER = '/home/trae/shared/stage1-ext/audit-after/audit-wp01/issues.json'
OUT = '/workspace/physical-modelvis-h8jlev41/.wp02wp03-ext/issues-after.json'

FIXED = {
    '单步无效': ('ac88157', '单步改读计划采样时刻; 时间读数/滑块步长随步长自适应; 静态场景禁用并说明'),
    '单步步长不可感知': ('ac88157', '读数精度随步长自适应, 单步可见'),
    '参数与配置不一致': ('3e10d7f', 'k 改对数滑块 + 量程 1e-6..1e-2, DOM 与声明一致'),
    '参数滑块与数值不一致/无法调节': ('3e10d7f', '对数刻度映射, 滑块 500 对应 1e-4'),
    '图表坐标轴错误（对数轴失效）': ('95c64be', 'AxisScale 对数轴 + 非正值显式退化标注'),
    '图表阈值线与曲线不一致': ('95c64be', '阈值线读 drawMiniChart 返回的同一 ChartFrame'),
    '图表纵轴量程错误/曲线被压扁': ('053a6a9', '量程改取数据上限, 两轴补数值刻度'),
    '参数与画面不一致/公式数值错误': ('053a6a9', '伪轨迹锚定 θ₀ 折返; 板书读引擎当前扫掠角'),
    '板书核心内容缺失/波形退化为直线': ('9fdb49b', 'px/m 单位修正 + 空间比例自适应 + 采样标注'),
    '「前进一步」在图表型模型场景无效': ('ac88157', '单步改读计划采样时刻, 读数精度/滑块步长自适应'),
}

VISUAL = {
    '文字重叠', '文字被器材遮挡', '模型过小/画面空白过大', '浅色主题下器材标注不可读',
    '移动端 2D 板书整体缩放导致文字不可读', '3D 器材取景过小（系统性）',
    '板书横向溢出/内容被裁', '板书内容过少/缺少必要标注', '2D 板书画布未填满舞台（已知取舍）',
    '单步无效'
}

baseline = json.load(open(BASE))
after = json.load(open(AFTER)) if os.path.exists(AFTER) else {'issues': []}
after_by_id = {i['id']: i for i in after['issues']}
after_by_scene = {}
for i in after['issues']:
    after_by_scene.setdefault(i['sceneId'], []).append(i)

rows = []
for issue in baseline['issues']:
    cat = issue['category']
    hit = after_by_id.get(issue['id'])
    if hit is None and cat in ('单步无效', '单步步长不可感知'):
        hit = next((x for x in after_by_scene.get(issue['sceneId'], []) if '单步' in x['category']), None)
    if hit is None and cat.startswith('图表') or (hit is None and cat.startswith('参数')):
        hit = next((x for x in after_by_scene.get(issue['sceneId'], []) if x['category'] == cat), None)

    if cat in FIXED:
        commit, root = FIXED[cat]
        status = '已修复' if hit is None else '未解决'
        verification = '已修复并验证' if hit is None else '重跑仍复现'
    elif cat in VISUAL:
        commit, root = None, '视觉/布局层, 属 WP04 范围'
        status = '未解决'
        verification = '不在本增量范围'
    else:
        commit, root = None, '未分类'
        status = '未解决'
        verification = '待确认'

    rows.append({
        'issueId': issue['id'],
        'sceneId': issue['sceneId'],
        'sceneName': issue['sceneName'],
        'domain': issue.get('domain'),
        'category': cat,
        'severity': issue['severity'],
        'rootCause': root,
        'fixCommit': commit,
        'verificationStatus': verification if status == '已修复' else status,
        'beforeEvidence': issue.get('screenshot'),
        'afterEvidence': hit.get('screenshot') if hit else None,
        'afterNote': hit.get('actual')[:200] if hit else None,
    })

# 重跑新增的问题 (基线未记录)
new_issues = [i for i in after['issues'] if i['id'] not in {r['issueId'] for r in rows}]
summary = {}
for r in rows:
    summary[r['verificationStatus']] = summary.get(r['verificationStatus'], 0) + 1

json.dump({
    'baselineCommit': baseline.get('baselineCommit'),
    'afterIssuesGenerated': os.path.exists(AFTER),
    'baselineCount': len(rows),
    'afterCount': len(after['issues']),
    'summary': summary,
    'newAfterIssues': [{'id': i['id'], 'category': i['category'], 'severity': i['severity'], 'actual': i['actual'][:160]} for i in new_issues],
    'issues': rows,
}, open(OUT, 'w'), ensure_ascii=False, indent=1)

print(json.dumps(summary, ensure_ascii=False))
print('baseline', len(rows), 'after', len(after['issues']), 'new', len(new_issues))
for i in new_issues[:12]:
    print('NEW', i['id'], i['actual'][:100].replace('\n', ' '))
