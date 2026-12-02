// 测试流程依据：柏库 837526857，第 2.5 节。图片槽位编号保持稳定，便于补图。
export const controlFactors = ['配色','界面布局','模型渲染','控件质感与材质','空间感与层级透叠','微动效与状态反馈','信息层级与重点突出','字体与数字的清晰度','图标与状态表达','信息密度与留白'];
export const monitoringFactors = ['配色','界面布局','模型渲染','数据与图表可视化','信息密度与留白','色彩对比度与警示','微动效与状态反馈'];
export const factorHints = {
  '信息层级与重点突出':'关键状态、重要参数和主要操作一眼就能找到',
  '字体与数字的清晰度':'文字容易阅读，参数、单位和数字排列清楚',
  '图标与状态表达':'图标含义直观，运行、等待和异常等状态容易分辨',
  '控件质感与材质':'例如：缎面微凸起、扁平化、玻璃透感',
  '空间感与层级透叠':'例如：半透明悬浮面板、底层阴影处理',
  '微动效与状态反馈':'例如：运行时的涟漪扩散、光影流转',
  '数据与图表可视化':'例如：参数仪表盘、趋势折线、动态进度',
  '信息密度与留白':'例如：高密度参数呈现、极简呼吸感',
  '色彩对比度与警示':'例如：高亮电光绿点缀、全局暗黑/纯白背景'
};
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
// 题库 2026-12-02 版：第1/3题每组 3 张，第2题每组 2 张；文件名与 public/assets/style-groups/ 一致。
export const controlImages = [
  {A:['q1-a1.png','q1-a2.png','q1-a3.png'],B:['q1-b1.png','q1-b2.jpg','q1-b3.png']},
  {A:['q2-a1.png','q2-a2.png'],B:['q2-b1.png','q2-b2.png']},
  {A:['q3-a1.png','q3-a2.png','q3-a3.png'],B:['q3-b1.svg','q3-b2.svg','q3-b3.svg']}
];
const monitoringSources = [
  ['/assets/questions/q5-a.png','/assets/questions/q5-b.png'],
  ['/assets/questions/q6-a.png','/assets/questions/q6-b.png'],
  ['/assets/questions/q7-a.png','/assets/questions/q7-b.png']
];
export const monitoringImages = [5,6,7].map((question,i) => ['A','B'].map((group,j) =>
  ({id:`Q${question}-${group}`,label:`第${question}题 · 方案${group}`,src:monitoringSources[i][j]})));
// 第10题：题库 19 张里挑 10 张风格差异最大、分辨率较高的参考图；webp 保留原始字节不做二次压缩。
const rejectionSources = ['q10-r01.webp','q10-r02.webp','q10-r03.webp','q10-r04.png',
  'q10-r05.webp','q10-r06.webp','q10-r07.webp','q10-r08.webp','q10-r09.png','q10-r10.png'];
export const rejectionImages = rejectionSources.map((file,i)=>({
  id:`R${String(i+1).padStart(2,'0')}`,label:`参考图 ${String(i+1).padStart(2,'0')}`,
  src:'/assets/questions/' + file
}));
export function newFlowAnswer() {
  return {version:1,controlFactors:[],monitoring:[null,null,null],monitoringFactors:[],tendencies:{},rejected:[],rejectionReasons:{},noRejection:false};
}
export function flowReady(step,f) {
  if (step===3) return f.controlFactors.length>0;
  if (step>=4 && step<=6) return ['A','B'].includes(f.monitoring[step-4]);
  if (step===7) return f.monitoringFactors.length>0;
  if (step===8) return tendencyAxes.every(([key])=>Number.isInteger(f.tendencies[key]));
  if (step===9) return f.noRejection || (f.rejected.length>0 && f.rejected.every(id=>f.rejectionReasons[id]?.trim()));
  return true;
}
export function validFlow(f) {
  const list=(items,allowed,min=1)=>Array.isArray(items)&&items.length>=min&&items.length<=3&&new Set(items).size===items.length&&items.every(id=>allowed.includes(id));
  return Boolean(f && f.version===1 && list(f.controlFactors,controlFactors) && list(f.monitoringFactors,monitoringFactors) &&
    Array.isArray(f.monitoring)&&f.monitoring.length===3&&f.monitoring.every(id=>['A','B'].includes(id)) &&
    f.tendencies && Object.keys(f.tendencies).length===7 && tendencyAxes.every(([key])=>Number.isInteger(f.tendencies[key])&&f.tendencies[key]>=0&&f.tendencies[key]<=100) &&
    typeof f.noRejection==='boolean' && list(f.rejected,rejectionImages.map(x=>x.id),f.noRejection?0:1) && (!f.noRejection||f.rejected.length===0) &&
    f.rejectionReasons && typeof f.rejectionReasons==='object' && !Array.isArray(f.rejectionReasons) && Object.keys(f.rejectionReasons).every(id=>f.rejected.includes(id)) &&
    f.rejected.every(id=>typeof f.rejectionReasons[id]==='string'&&f.rejectionReasons[id].trim().length>0&&f.rejectionReasons[id].length<=1000));
}
