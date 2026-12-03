import {e} from '/shared.mjs';
import {visualFactorGroups,tendencyAxes,rejectionAnswer,
  rejectionScenes,rejectionImagesForScene} from '/flow-rules.mjs';
import {versionLabel} from '/release.mjs';

function factors(value,legacy) {
  if (!value) return (legacy ?? []).join('、') || '未作答';
  if (value.skipped) return '已跳过：该部分三轮均选择都不太符合';
  if (value.unsure) return '整体感觉喜欢，说不清具体哪里';
  return (value.selectedCategories ?? []).map(id=>{
    const group=visualFactorGroups.find(item=>item.id===id);
    if (!group) return id;
    const tags=(value.descriptions?.[id] ?? []).map(tag=>group.descriptions.find(item=>item.id===tag)?.label ?? tag);
    return group.label+'：'+(tags.join('、') || '具体描述未填');
  }).join('；') || '未作答';
}
// 第10/11题：把图片 ID 与统一原因按场景分别展示，旧答卷只有第10题。
function rejectionLines(row,flow) {
  return rejectionScenes.flatMap(scene => {
    const answer=rejectionAnswer(flow,scene.id);
    const names=new Map(rejectionImagesForScene(scene.id).map(item=>[item.id,item.label]));
    const images=answer.none ? '没有无法接受的风格' :
      answer.rejected.map(id=>names.get(id) ?? id).join('、') || '未作答';
    const reason=scene.id==='hmi'
      ? (row.flowRejectionReason || [...answer.tags,answer.note].filter(Boolean).join('；'))
      : (row.flowRejectionReasonH5 || [...answer.tags,answer.note].filter(Boolean).join('；'));
    return [['第'+scene.number+'题 · '+scene.label+' · 不接受的图片',images],
      ['第'+scene.number+'题 · '+scene.label+' · 共同原因',reason || '未填写']];
  });
}
export function personalAnswer(row) {
  const flow=row.flow;
  const answers=flow ? [
    ...[0,1,2].map(i=>['第'+(i+1)+'题 · 操作界面图片组',row.styleGroups?.[i]==='none'?'都不太符合':row.styleGroups?.[i]?row.styleGroups[i]+'组图片':'未作答']),
    ['第4题 · 操作界面关键要素',factors(flow.visualFactors?.q4,flow.controlFactors)],
    ...[0,1,2].map(i=>['第'+(i+5)+'题 · 监控看板',flow.monitoring?.[i]==='none'?'都不太符合':flow.monitoring?.[i]?'方案'+flow.monitoring[i]:'未作答']),
    ['第8题 · 监控看板关键要素',factors(flow.visualFactors?.q8,flow.monitoringFactors)],
    ['第9题 · 视觉倾向',tendencyAxes.map(([id,name,left,right])=>{
      const value=flow.tendencies?.[id];
      return name+'：'+(value==null?'未作答':(value===50?'居中':value<50?left:right)+'（'+value+'）');
    }).join('；')],
    ...rejectionLines(row,flow)
  ] : [['选组',(row.groupIds ?? []).join('、')],['选图',(row.imageIds ?? []).join('、')],
    ['选图原因',JSON.stringify(row.reasons ?? {})],['图形表达',row.graphic ?? '未填写'],['界面配色',row.palette ?? '未填写']];
  return '<article class="personal-answer"><h2>'+e(row.submitterName || '未填写姓名')+'的答卷</h2>'+
    '<p class="subtle">'+e(versionLabel({id:row.versionId,number:row.versionNo}))+' · '+e(row.submittedAt)+' · '+(row.test?'演练答卷':'有效答卷')+'</p>'+
    '<dl>'+answers.map(([question,answer])=>'<div><dt>'+e(question)+'</dt><dd>'+e(answer || '未填写')+'</dd></div>').join('')+'</dl></article>';
}
