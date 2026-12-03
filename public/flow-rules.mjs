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
export const comparisonChoices=['A','B','none'];
export const comparisonNoneLabel='都不太符合';
export function shouldSkipFactors(step,answer) {
  const choices=step===3 ? answer.styleGroups : step===7 ? answer.flow?.monitoring : null;
  return Array.isArray(choices) && choices.length===3 && choices.every(value=>value==='none');
}
export function syncComparisonSkips(answer) {
  for(const [step,key] of [[3,'q4'],[7,'q8']]) {
    const value=answer.flow.visualFactors[key];
    if(shouldSkipFactors(step,answer)) answer.flow.visualFactors[key]={...newVisualFactorsAnswer(),skipped:true};
    else if(value?.skipped) answer.flow.visualFactors[key]=newVisualFactorsAnswer();
  }
}
export function nextComparisonStep(step,offset,answer) {
  let next=Math.max(0,Math.min(submitStep,step+offset));
  while(shouldSkipFactors(next,answer)) next+=offset;
  return next;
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
// 2026-12-03：第10/11题按场景拆成两题，分别对应题库「第10-11题/无法接受1（传统工业 HMI）」
// 与「无法接受2（偏 Web / H5 的交互风格）」。槽位清单由 scripts/sync-question-bank.mjs 生成。
// 直接复制原图字节（含 webp），不做二次压缩，保证放大查看时的清晰度。
// BEGIN Q10 HMI SOURCES (generated by scripts/sync-question-bank.mjs)
const hmiRejectionSources = [
  'q10-hmi-01.jpg','q10-hmi-02.png','q10-hmi-03.png','q10-hmi-04.png','q10-hmi-05.jpg',
  'q10-hmi-06.png','q10-hmi-07.png','q10-hmi-08.png','q10-hmi-09.png','q10-hmi-10.png',
  'q10-hmi-11.png','q10-hmi-12.png','q10-hmi-13.png','q10-hmi-14.png','q10-hmi-15.png',
  'q10-hmi-16.png'
];
// END Q10 HMI SOURCES (generated by scripts/sync-question-bank.mjs)
// BEGIN Q11 H5 SOURCES (generated by scripts/sync-question-bank.mjs)
const h5RejectionSources = [
  'q11-h5-01.webp','q11-h5-02.png','q11-h5-03.webp','q11-h5-04.webp','q11-h5-05.jpg',
  'q11-h5-06.jpg','q11-h5-07.jpg','q11-h5-08.webp','q11-h5-09.webp','q11-h5-10.jpg',
  'q11-h5-11.webp','q11-h5-12.webp','q11-h5-13.webp','q11-h5-14.webp','q11-h5-15.png',
  'q11-h5-16.webp'
];
// END Q11 H5 SOURCES (generated by scripts/sync-question-bank.mjs)
const pad2 = value => String(value).padStart(2,'0');
export const rejectionImages = hmiRejectionSources.map((file,i)=>({
  id:'H'+pad2(i+1),label:'HMI 参考图 '+pad2(i+1),src:'/assets/questions/' + file
}));
export const rejectionImagesH5 = h5RejectionSources.map((file,i)=>({
  id:'W'+pad2(i+1),label:'H5 参考图 '+pad2(i+1),src:'/assets/questions/' + file
}));
export const rejectionImagesByScene = {hmi:rejectionImages,h5:rejectionImagesH5};
export const rejectionLimit = 5;
// 前台共 11 道题目（step 0..10），step 11 是填写姓名并提交。
export const flowQuestionCount = 11;
export const submitStep = flowQuestionCount;
export const rejectionScenes = [
  {id:'hmi',step:9,number:10,label:'传统工业 HMI',
    title:'以下传统工业 HMI 界面里，哪些视觉风格是你在“智能机”上最无法接受的？为什么？',
    hint:'这一组是传统工业 HMI 的界面，最多选择 '+rejectionLimit+' 张无法接受的风格，并在下方统一勾选原因标签（可多选）；也可以选择“没有无法接受的风格”。'},
  {id:'h5',step:10,number:11,label:'Web / H5 交互风格',
    title:'以下偏 Web / H5 的交互风格里，哪些视觉风格是你在“智能机”上最无法接受的？为什么？',
    hint:'这一组是偏 Web / H5 的交互风格，最多选择 '+rejectionLimit+' 张无法接受的风格，并在下方统一勾选原因标签（可多选）；也可以选择“没有无法接受的风格”。'}
];
export const rejectionSceneIds = rejectionScenes.map(scene => scene.id);
export function rejectionSceneForStep(step) {
  return rejectionScenes.find(scene => scene.step===step)?.id ?? null;
}
export function rejectionImagesForScene(scene) {
  return rejectionImagesByScene[scene] ?? [];
}
// 第10/11题各有一份统一原因：本题所有选中的图片共用一份标签答案，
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
export function newRejectionAnswer() {
  return {rejected:[],tags:[],note:'',none:false};
}
// 兼容 v1/v2 的单份答案（rejected / rejectionTags / rejectionNote / noRejection）
// 与 v3 的场景答案（rejected / tags / note / none）。
export function normalizeRejectionAnswer(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return newRejectionAnswer();
  return {
    rejected:Array.isArray(value.rejected) ? value.rejected : [],
    tags:Array.isArray(value.tags) ? value.tags :
      Array.isArray(value.rejectionTags) ? value.rejectionTags : [],
    note:typeof value.note === 'string' ? value.note :
      typeof value.rejectionNote === 'string' ? value.rejectionNote : '',
    none:Boolean(value.none ?? value.noRejection)
  };
}
// 旧答卷只有一题（第10题 HMI），第11题按未作答处理。
export function rejectionAnswer(flow,scene) {
  if (!flow || typeof flow !== 'object') return newRejectionAnswer();
  if (flow.version === 3) return normalizeRejectionAnswer(flow.rejections?.[scene]);
  return scene === 'hmi' ? normalizeRejectionAnswer(flow) : newRejectionAnswer();
}
// 至少选一个标签；若选了「其他原因」，必须补充手写说明。
export function hasRejectionReason(value) {
  const answer = normalizeRejectionAnswer(value);
  const note = answer.note.trim().length > 0;
  return (answer.tags.length > 0 || note) && (!answer.tags.includes(rejectionOtherTag) || note);
}
export function rejectionReady(value) {
  const answer = normalizeRejectionAnswer(value);
  return answer.none || (answer.rejected.length > 0 && hasRejectionReason(answer));
}
const list = (items,allowed,min=1,max=3) => Array.isArray(items) && items.length>=min &&
  items.length<=max && new Set(items).size===items.length && items.every(id=>allowed.includes(id));
export function validRejectionAnswer(value,images) {
  const answer = normalizeRejectionAnswer(value);
  if (answer.none) return answer.rejected.length===0 && answer.tags.length===0 && answer.note.trim().length===0;
  if (!list(answer.rejected,images.map(item=>item.id),1,rejectionLimit)) return false;
  if (!Array.isArray(answer.tags) || answer.tags.length>rejectionReasonTags.length ||
      new Set(answer.tags).size!==answer.tags.length ||
      !answer.tags.every(tag=>rejectionReasonTags.includes(tag))) return false;
  if (typeof answer.note !== 'string' || answer.note.length>1000) return false;
  return hasRejectionReason(answer);
}
export function newFlowAnswer() {
  // version 1/2 是旧答卷结构；version 3 把第10题拆成 HMI / H5 两题，各自独立作答。
  return {version:3,controlFactors:[],monitoring:[null,null,null],monitoringFactors:[],
    tendencies:Object.fromEntries(tendencyAxes.map(([key])=>[key,50])),
    rejections:{hmi:newRejectionAnswer(),h5:newRejectionAnswer()},
    visualFactors:{q4:newVisualFactorsAnswer(),q8:newVisualFactorsAnswer()}};
}
export function flowReady(step,f) {
  if (step===3) return f.version===1 ? f.controlFactors.length>0 : f.visualFactors?.q4?.skipped===true || visualFactorsReady(f.visualFactors?.q4);
  if (step>=4 && step<=6) return comparisonChoices.includes(f.monitoring[step-4]);
  if (step===7) return f.version===1 ? f.monitoringFactors.length>0 : f.visualFactors?.q8?.skipped===true || visualFactorsReady(f.visualFactors?.q8);
  if (step===8) return tendencyAxes.every(([key])=>Number.isInteger(f.tendencies[key]));
  if (step===9 || step===10) {
    if (f.version===3) return rejectionReady(f.rejections?.[rejectionSceneForStep(step)]);
    return step===9 ? (f.noRejection || (f.rejected.length>0 && hasRejectionReason(f))) : true;
  }
  return true;
}
export function validFlow(f,styleGroups = null) {
  if (!f || ![1,2,3].includes(f.version)) return false;
  if (f.version===1) {
    if (!list(f.controlFactors,controlFactors) || !list(f.monitoringFactors,monitoringFactors)) return false;
  } else {
    for(const [key,choices] of [['q4',styleGroups],['q8',f.monitoring]]) {
      const value=f.visualFactors?.[key];
      const skipped=f.version===3 && Array.isArray(choices) && choices.length===3 && choices.every(id=>id==='none');
      if(skipped) {
        if(!value || value.skipped!==true || value.unsure!==false || !Array.isArray(value.selectedCategories) || value.selectedCategories.length ||
          !value.descriptions || typeof value.descriptions!=='object' || Array.isArray(value.descriptions) || Object.keys(value.descriptions).length) return false;
      } else if(value?.skipped || !validVisualFactors(value)) return false;
    }
  }
  if (!Array.isArray(f.monitoring) || f.monitoring.length!==3 || !f.monitoring.every(id=>(f.version===3?comparisonChoices:['A','B']).includes(id))) return false;
  if (!f.tendencies || Object.keys(f.tendencies).length!==7 ||
      !tendencyAxes.every(([key])=>Number.isInteger(f.tendencies[key])&&f.tendencies[key]>=0&&f.tendencies[key]<=100)) return false;
  if (f.version===3) {
    if (!f.rejections || typeof f.rejections!=='object' || Array.isArray(f.rejections)) return false;
    return rejectionSceneIds.every(scene => validRejectionAnswer(f.rejections[scene],rejectionImagesForScene(scene)));
  }
  // v1 / v2 旧答卷：单份原因答案，原样校验，不迁移。
  if (typeof f.noRejection!=='boolean') return false;
  // 旧版槽位 R01…R22 已换名为 HMI 槽位 H01…，历史答卷仍按原 ID 接受。
  const legacyImageIds = rejectionImages.map(x=>x.id)
    .concat(Array.from({length:22},(_,i)=>'R'+pad2(i+1)));
  if (!list(f.rejected,legacyImageIds,f.noRejection?0:1,rejectionLimit)) return false;
  if (f.noRejection && f.rejected.length!==0) return false;
  if (!Array.isArray(f.rejectionTags) || f.rejectionTags.length>rejectionReasonTags.length ||
      new Set(f.rejectionTags).size!==f.rejectionTags.length ||
      !f.rejectionTags.every(tag=>rejectionReasonTags.includes(tag))) return false;
  if (typeof f.rejectionNote!=='string' || f.rejectionNote.length>1000) return false;
  if (f.noRejection) return f.rejectionTags.length===0 && f.rejectionNote.trim().length===0;
  return hasRejectionReason(f);
}
