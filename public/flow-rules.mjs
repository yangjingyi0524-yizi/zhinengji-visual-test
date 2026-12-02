// 测试流程依据：柏库 837526857，第 2.5 节。图片槽位编号保持稳定，便于补图。
export const controlFactors = ['配色','界面布局','模型渲染','控件质感与材质','空间感与层级透叠','微动效与状态反馈','信息层级与重点突出','字体与数字的清晰度','图标与状态表达','信息密度与留白'];
export const monitoringFactors = ['配色','界面布局','模型渲染','数据与图表可视化','信息密度与留白','色彩对比度与警示','微动效与状态反馈','信息层级与重点突出','字体与数字的清晰度','图标与示意图表达','空间感与层级透叠','控件质感与材质'];
export const factorHints = {
  '信息层级与重点突出':'关键状态、重要参数和主要操作一眼就能找到',
  '字体与数字的清晰度':'文字容易阅读，参数、单位和数字排列清楚',
  '图标与状态表达':'图标含义直观，运行、等待和异常等状态容易分辨',
  '图标与示意图表达':'例如：简洁线性图标、设备轮廓、平面流程示意',
  '控件质感与材质':'例如：缎面微凸起、扁平化、玻璃透感',
  '空间感与层级透叠':'例如：半透明悬浮面板、底层阴影处理',
  '微动效与状态反馈':'例如：运行时的涟漪扩散、光影流转',
  '数据与图表可视化':'例如：参数仪表盘、趋势折线、动态进度',
  '信息密度与留白':'例如：高密度参数呈现、极简呼吸感',
  '色彩对比度与警示':'例如：高亮电光绿点缀、全局暗黑/纯白背景'
};
// 第4题 / 第8题关键要素：来自交付包 content.json（version 2）。
// 稳定英文 ID 用于保存与统计，中文文案只用于前台展示与后台可读列。
export const visualFactorsVersion = 2;
export const visualFactorsUnsureLabel = '整体感觉喜欢，说不清具体哪里';
export const visualFactorsInstruction = '可以多选，选符合你感受的就好。';
export const visualFactorsDetailHint = '具体喜欢哪里？选填，可多选，不设上限。不选也可以直接下一题。';
export const visualFactorsFooterHint = '具体描述选填，选好方面就能继续。';
export const visualFactorGroups = [
  {id:'color',label:'颜色搭配',descriptions:[
    {id:'color_01',label:'颜色克制'},{id:'color_02',label:'颜色丰富'},{id:'color_03',label:'浅色清爽'},
    {id:'color_04',label:'深色沉稳'},{id:'color_05',label:'对比鲜明'},{id:'color_06',label:'配色柔和'}]},
  {id:'layout',label:'页面布局',descriptions:[
    {id:'layout_01',label:'分区清楚'},{id:'layout_02',label:'排列整齐'},{id:'layout_03',label:'重点突出'},
    {id:'layout_04',label:'信息紧凑'},{id:'layout_05',label:'留白充足'}]},
  {id:'typography',label:'文字和数字',descriptions:[
    {id:'typography_01',label:'字看得清'},{id:'typography_02',label:'关键数字醒目'},
    {id:'typography_03',label:'参数排列整齐'},{id:'typography_04',label:'字体简洁'}]},
  {id:'icons_charts',label:'图标和图表',descriptions:[
    {id:'icons_charts_01',label:'图标简洁'},{id:'icons_charts_02',label:'状态标记醒目'},
    {id:'icons_charts_03',label:'曲线清楚'},{id:'icons_charts_04',label:'仪表直观'}]},
  {id:'models_diagrams',label:'设备模型和示意图',descriptions:[
    {id:'models_diagrams_01',label:'模型逼真'},{id:'models_diagrams_02',label:'设备认得出'},
    {id:'models_diagrams_03',label:'示意简洁'},{id:'models_diagrams_04',label:'场景有空间感'}]},
  {id:'panels_controls',label:'面板和按钮的样子',descriptions:[
    {id:'panels_controls_01',label:'平面简洁'},{id:'panels_controls_02',label:'层次分明'},
    {id:'panels_controls_03',label:'圆角柔和'},{id:'panels_controls_04',label:'棱角利落'},
    {id:'panels_controls_05',label:'有立体感'}]}
];
export const visualFactorIds = visualFactorGroups.map(group => group.id);
export const visualFactorDescriptionIds = Object.fromEntries(
  visualFactorGroups.map(group => [group.id,group.descriptions.map(item => item.id)]));
export function newVisualFactorsAnswer() {
  return {selectedCategories:[],descriptions:{},unsure:false};
}
// 未勾选大类的标签仅保存在本次填写的界面记忆中，不混入提交答案。
export function setVisualFactorSelected(value,id,selected,memory) {
  if (selected) {
    if (!value.selectedCategories.includes(id)) value.selectedCategories.push(id);
    if (memory[id] && !value.descriptions[id]) value.descriptions[id]=[...memory[id]];
    value.unsure=false;
  } else {
    memory[id]=[...(value.descriptions[id] ?? [])];
    value.selectedCategories=value.selectedCategories.filter(item=>item!==id);
    delete value.descriptions[id];
  }
}
export function validVisualFactors(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const selected = value.selectedCategories;
  const unsure = value.unsure;
  const descriptions = value.descriptions;
  if (typeof unsure !== 'boolean') return false;
  if (!Array.isArray(selected) || !selected.every(id => visualFactorIds.includes(id)) ||
      new Set(selected).size !== selected.length) return false;
  if (!descriptions || typeof descriptions !== 'object' || Array.isArray(descriptions)) return false;
  const keys = Object.keys(descriptions);
  if (keys.some(id => !visualFactorIds.includes(id))) return false;
  for (const [id,list] of Object.entries(descriptions)) {
    if (!selected.includes(id) || !Array.isArray(list) ||
        new Set(list).size !== list.length ||
        !list.every(tag => visualFactorDescriptionIds[id].includes(tag))) return false;
  }
  if (unsure) return selected.length===0 && keys.every(id => descriptions[id].length===0);
  return selected.length > 0;
}
export function visualFactorsReady(value) {
  return Boolean(value && (value.unsure === true || value.selectedCategories?.length > 0));
}
export const tendencyAxes = [
  ['density','信息密度','紧凑密集','舒展疏朗'], ['theme','主题明暗','浅色明亮','深色暗调'],
  ['colorCount','色彩丰富度','少色克制','多色丰富'], ['saturation','色彩饱和度','柔和淡雅','鲜明浓郁'],
  ['corners','边角形态','方正硬朗','圆润柔和'], ['depth','空间层次','平面简洁','立体层叠'],
  ['decoration','装饰强度','装饰较少','装饰丰富']
];
// 图片槽位编号保持稳定，便于换图；素材来自「题库」目录，按题号与维度命名。
// 2026-12-02 题库更新：第9题全部改用高分辨率无损 PNG/JPG，避免低清 webp 放大后发糊。
const tendencySources = {
  density:['/assets/questions/q9-density-l.png','/assets/questions/q9-density-r.jpg'],
  theme:['/assets/questions/q9-theme-l.png','/assets/questions/q9-theme-r.png'],
  colorCount:['/assets/questions/q9-colorcount-l.png','/assets/questions/q9-colorcount-r.png'],
  saturation:['/assets/questions/q9-saturation-l.jpg','/assets/questions/q9-saturation-r.png'],
  corners:['/assets/questions/q9-corners-l.png','/assets/questions/q9-corners-r.png'],
  depth:['/assets/questions/q9-depth-l.png','/assets/questions/q9-depth-r.png'],
  decoration:['/assets/questions/q9-decoration-l.png','/assets/questions/q9-decoration-r.png']
};
export const tendencyImages = Object.fromEntries(tendencyAxes.map(([key,name,left,right])=>[key,{
  left:{id:`Q9-${key}-L`,label:left,src:tendencySources[key][0]},
  right:{id:`Q9-${key}-R`,label:right,src:tendencySources[key][1]}
}]));
// 前三题两组参考图；文件名与 public/assets/style-groups/ 下素材一致。
// 题库 2026-12-02 版：第1/2/3题每组 3 张；文件名与 public/assets/style-groups/ 一致。
export const controlImages = [
  {A:['q1-a1.png','q1-a2.png','q1-a3.png'],B:['q1-b1.png','q1-b2.jpg','q1-b3.png']},
  {A:['q2-a1.png','q2-a2.png','q2-a3.png'],B:['q2-b1.png','q2-b2.png']},
  {A:['q3-a1.png','q3-a2.png','q3-a3.png'],B:['q3-b1.svg','q3-b2.svg','q3-b3.svg']}
];
const monitoringSources = [
  ['/assets/questions/q5-a.png','/assets/questions/q5-b.png'],
  ['/assets/questions/q6-a.png','/assets/questions/q6-b.png'],
  ['/assets/questions/q7-a.png','/assets/questions/q7-b.png']
];
export const monitoringImages = [5,6,7].map((question,i) => ['A','B'].map((group,j) =>
  ({id:`Q${question}-${group}`,label:`第${question}题 · 方案${group}`,src:monitoringSources[i][j]})));
// 第10题：题库「第10题」文件夹内的全部图片，槽位清单由 scripts/sync-question-bank.mjs 生成。
// 直接复制原图字节（含 webp），不做二次压缩，保证放大查看时的清晰度。
// BEGIN Q10 SOURCES (generated by scripts/sync-question-bank.mjs)
const rejectionSources = [
  'q10-r01.webp','q10-r02.png','q10-r03.webp','q10-r04.webp','q10-r05.jpg',
  'q10-r06.jpg','q10-r07.webp','q10-r08.webp','q10-r09.webp','q10-r10.webp',
  'q10-r11.png','q10-r12.png','q10-r13.jpg','q10-r14.png','q10-r15.webp',
  'q10-r16.webp','q10-r17.png','q10-r18.png','q10-r19.png','q10-r20.png',
  'q10-r21.png','q10-r22.png'
];
// END Q10 SOURCES (generated by scripts/sync-question-bank.mjs)
export const rejectionLimit = 4;
export const rejectionImages = rejectionSources.map((file,i)=>({
  id:`R${String(i+1).padStart(2,'0')}`,label:`参考图 ${String(i+1).padStart(2,'0')}`,
  src:'/assets/questions/' + file
}));
// 第10题统一回答「不接受 / 不喜欢的原因」：所有选中的图片共用一份标签答案，
// 不再按每张图分别填写。最后一类的「其他原因」会展开一个手动输入框。
export const rejectionOtherTag = '其他原因';
export const rejectionReasonGroups = [
  {name:'整体感觉',tags:['老气','花哨','单调','像游戏','看起来不实用']},
  {name:'颜色明暗',tags:['颜色太多','颜色刺眼','太暗','太亮','对比不清']},
  {name:'布局信息',tags:['太拥挤','太空','太杂乱','太分散','重点不突出']},
  {name:'文字数字',tags:['字太小','字太细','数字太抢眼','排版太乱']},
  {name:'图标图表',tags:['图标难懂','图标太多','图表复杂','仪表太多','状态不清']},
  {name:'模型场景',tags:['模型太抢眼','模型太复杂','模型太简略','背景太花','示意图难懂']},
  {name:'面板装饰',tags:['框框太多','面板遮挡','立体感太重','透明效果太多','光效太多']},
  {name:'其他',tags:['就是不喜欢',rejectionOtherTag]}
];
export const rejectionReasonTags = rejectionReasonGroups.flatMap(group => group.tags);
export function newFlowAnswer() {
  // version 1 是旧答卷结构；新答卷用 version 2 + visualFactors，旧数据原样保留。
  return {version:2,controlFactors:[],monitoring:[null,null,null],monitoringFactors:[],tendencies:{},
    rejected:[],rejectionTags:[],rejectionNote:'',noRejection:false,
    visualFactors:{q4:newVisualFactorsAnswer(),q8:newVisualFactorsAnswer()}};
}
export function flowReady(step,f) {
  if (step===3) return f.version===1 ? f.controlFactors.length>0 : visualFactorsReady(f.visualFactors?.q4);
  if (step>=4 && step<=6) return ['A','B'].includes(f.monitoring[step-4]);
  if (step===7) return f.version===1 ? f.monitoringFactors.length>0 : visualFactorsReady(f.visualFactors?.q8);
  if (step===8) return tendencyAxes.every(([key])=>Number.isInteger(f.tendencies[key]));
  if (step===9) return f.noRejection || (f.rejected.length>0 && hasRejectionReason(f));
  return true;
}
// 至少选一个标签；若选了「其他原因」，必须补充手写说明。
export function hasRejectionReason(f) {
  const note = typeof f.rejectionNote==='string' && f.rejectionNote.trim().length>0;
  const tags = Array.isArray(f.rejectionTags) ? f.rejectionTags : [];
  return (tags.length>0 || note) && (!tags.includes(rejectionOtherTag) || note);
}
export function validFlow(f) {
  const list=(items,allowed,min=1,max=3)=>Array.isArray(items)&&items.length>=min&&items.length<=max&&new Set(items).size===items.length&&items.every(id=>allowed.includes(id));
  if (!f || ![1,2].includes(f.version)) return false;
  if (f.version===1) {
    if (!list(f.controlFactors,controlFactors) || !list(f.monitoringFactors,monitoringFactors)) return false;
  } else if (!validVisualFactors(f.visualFactors?.q4) || !validVisualFactors(f.visualFactors?.q8)) return false;
  if (!Array.isArray(f.monitoring) || f.monitoring.length!==3 || !f.monitoring.every(id=>['A','B'].includes(id))) return false;
  if (!f.tendencies || Object.keys(f.tendencies).length!==7 ||
      !tendencyAxes.every(([key])=>Number.isInteger(f.tendencies[key])&&f.tendencies[key]>=0&&f.tendencies[key]<=100)) return false;
  if (typeof f.noRejection!=='boolean') return false;
  if (!list(f.rejected,rejectionImages.map(x=>x.id),f.noRejection?0:1,rejectionLimit)) return false;
  if (f.noRejection && f.rejected.length!==0) return false;
  if (!Array.isArray(f.rejectionTags) || f.rejectionTags.length>rejectionReasonTags.length ||
      new Set(f.rejectionTags).size!==f.rejectionTags.length ||
      !f.rejectionTags.every(tag=>rejectionReasonTags.includes(tag))) return false;
  if (typeof f.rejectionNote!=='string' || f.rejectionNote.length>1000) return false;
  if (f.noRejection) return f.rejectionTags.length===0 && f.rejectionNote.trim().length===0;
  return hasRejectionReason(f);
}
