import {e,button} from '/shared.mjs';
import {tendencyAxes,tendencyImages,controlImages,monitoringImages,comparisonNoneLabel,
  rejectionLimit,rejectionReasonGroups,rejectionOtherTag,flowReady,
  rejectionScenes,rejectionSceneForStep,rejectionImagesForScene,rejectionAnswer,
  flowQuestionCount,submitStep,
  visualFactorGroups,visualFactorsUnsureLabel,
  visualFactorsInstruction,visualFactorsDetailHint,visualFactorsFooterHint,
  newVisualFactorsAnswer} from '/flow-rules.mjs';

// 纯展示图直接点击放大；带选择交互的图片改用独立的放大按钮。
export function placeholder(item,zoomValue = null) {
  const zoom = zoomValue === null ? '' :
    ' class="zoomable" data-action="zoom-image" data-value="'+e(String(zoomValue))+'" title="点击放大查看"';
  return item.src ? '<img src="'+e(item.src)+'" alt="'+e(item.label)+'"'+zoom+'>' :
    '<div class="flow-placeholder" data-slot="'+item.id+'"><strong>'+e(item.label)+'</strong><span>'+item.id+' · 图片待补充</span></div>';
}
const zoomButton = (value,label) => '<button type="button" class="zoom-button" data-action="zoom-image" data-value="'+
  e(String(value))+'" aria-label="'+e(label)+'" title="放大查看"><img src="/assets/icons/search.svg" alt="" aria-hidden="true"></button>';
function selectedReferences(answer,monitoring) {
  let index = 0;
  return '<div class="flow-references">'+[0,1,2].map(i=> {
    const group=monitoring?answer.flow.monitoring[i]:answer.styleGroups[i];
    if(!['A','B'].includes(group)) return '';
    const images=monitoring ? placeholder(monitoringImages[i][group==='A'?0:1],index++)
      : controlImages[i][group].map(src=>'<img class="zoomable" data-action="zoom-image" data-value="'+(index++)+
        '" src="/assets/style-groups/'+src+'" alt="第'+(i+1)+'题组'+group+'参考图" title="点击放大查看">').join('');
    return '<figure><div class="flow-reference-images">'+images+'</div><figcaption>第'+(monitoring?i+5:i+1)+'题 · '+(monitoring?'方案':'组')+group+'</figcaption></figure>';
  }).join('')+'</div>';
}
// 第4题 / 第8题：复用交付包的「勾选即展开 + 单项展开 + 选填描述」交互。
// 大类与描述均可全选；收起只影响展示，不清除答案。
function factors(answer,monitoring,ui) {
  const key=monitoring?'q8':'q4';
  const data=answer.flow.visualFactors?.[key] ?? newVisualFactorsAnswer();
  const openId=ui.visualFactorOpen?.[key] ?? null;
  const groups=visualFactorGroups.map(group=>{
    const selected=data.selectedCategories.includes(group.id);
    const open=openId===group.id;
    const picked=data.descriptions[group.id] ?? [];
    const label=e(group.label);
    return '<section class="factor-row" data-group="'+e(group.id)+'" data-selected="'+selected+'">'+
      '<div class="factor-rowhead"><label class="factor-label">'+
      '<input type="checkbox" data-factor-group="'+e(group.id)+'"'+(selected?' checked':'')+'><span>'+label+'</span></label>'+
      button('<span class="factor-chevron" aria-hidden="true"></span>','factor-toggle',{
        value:group.id,className:'factor-toggle'
      }).replace('data-action="factor-toggle"','data-action="factor-toggle" data-open="'+open+
        '" aria-expanded="'+open+'" aria-controls="factor-detail-'+e(group.id)+
        '" aria-label="'+e((open?'收起':'展开')+group.label+'的选填描述')+'"')+
      '</div><div id="factor-detail-'+e(group.id)+'" class="factor-detail" data-open="'+open+
      '" aria-hidden="'+!open+'"'+(open?'':' inert')+'><div class="factor-detail-inner"><div class="factor-detail-content">'+
      '<p>'+e(visualFactorsDetailHint)+'</p><div class="factor-chips">'+
      group.descriptions.map(item=>button(e(item.label),'factor-chip',{
        value:group.id+':'+item.id,className:'factor-chip',pressed:picked.includes(item.id),disabled:!selected
      })).join('')+'</div></div></div></div></section>';
  }).join('');
  return selectedReferences(answer,monitoring)+
    '<section class="factor-reasons" aria-label="关键要素与具体描述"><h2 class="factor-title">选择关键要素</h2>'+
    '<p class="factor-instruction">'+e(visualFactorsInstruction)+'</p>'+
    '<div class="factor-groups">'+groups+'</div>'+
    '<label class="factor-unsure"><input type="checkbox" data-factor-unsure'+(data.unsure?' checked':'')+'><span>'+e(visualFactorsUnsureLabel)+'</span></label>'+
    '<p class="flow-count factor-count" role="status" data-factor-count>'+
      (data.unsure?'已选择：'+e(visualFactorsUnsureLabel):'已选 '+data.selectedCategories.length+' 项')+'</p>'+
    '<p class="factor-footer">'+e(visualFactorsFooterHint)+'</p></section>';
}
// 第10/11题：每题各自一份统一原因答案，用分类标签多选代替逐图填写；
// 选中「其他原因」时额外展开一个手写输入框。两题互不串答案。
function rejectionReasons(answer,scene) {
  const data=rejectionAnswer(answer.flow,scene);
  const locked=data.none;
  return '<section class="flow-reasons" aria-label="不接受或不喜欢的原因（本题统一回答）">'+
    '<h2 class="flow-reasons-title">这些风格让你无法接受 / 不喜欢的原因是？（可多选，本题统一回答）</h2>'+
    '<div class="flow-reason-groups">'+rejectionReasonGroups.map(group=>
      '<fieldset class="flow-reason-group"><legend>'+e(group.name)+'</legend><div class="flow-reason-chips">'+
      group.tags.map(tag=>button(e(tag),'reject-tag',{
        value:tag,className:'flow-reason-chip',pressed:data.tags.includes(tag),disabled:locked
      })).join('')+'</div></fieldset>').join('')+'</div>'+
    (data.tags.includes(rejectionOtherTag)
      ? '<label class="flow-note"><span>请补充其他原因（选择「'+e(rejectionOtherTag)+'」时必填）</span>'+
        '<textarea data-rejection-note maxlength="1000" rows="3" placeholder="请补充说明不喜欢的原因">'+e(data.note)+'</textarea></label>'
      : '')+
    '<p class="flow-count" role="status">已选 '+data.tags.length+' 个原因标签'+
      (locked?' · 已选择「没有无法接受的风格」':'')+'</p>'+
    '</section>';
}
function rejectionStep(answer,scene) {
  const images=rejectionImagesForScene(scene);
  const data=rejectionAnswer(answer.flow,scene);
  return '<div class="flow-rejections">'+images.map((item,i)=>'<article>'+button(placeholder(item)+'<span class="flow-option-label">'+(data.rejected.includes(item.id)?'✓ 已选择':'选择这张')+'</span>','reject',{value:item.id,className:'flow-reject-option',pressed:data.rejected.includes(item.id),disabled:data.rejected.length>=rejectionLimit&&!data.rejected.includes(item.id)})+zoomButton(i,'放大查看 '+item.label)+'</article>').join('')+'</div><p class="flow-count" role="status">已选 '+data.rejected.length+' / '+rejectionLimit+' 张</p>'+button('没有无法接受的风格','no-rejection',{className:'flow-text-button',pressed:data.none})+rejectionReasons(answer,scene);
}
export function renderFlowContent(step,answer,ui = {}) {
  if(step===3||step===7) return factors(answer,step===7,ui);
  if(step>=4&&step<=6) return '<fieldset class="flow-comparison"><legend class="sr-only">选择监控看板方案</legend>'+monitoringImages[step-4].map((item,i)=>
    '<label class="flow-compare-option"><input type="radio" name="monitoring" data-monitoring="'+(step-4)+'" value="'+['A','B'][i]+'"'+(answer.flow.monitoring[step-4]===['A','B'][i]?' checked':'')+'>'+placeholder(item)+'<span class="flow-option-label">方案'+['A','B'][i]+'</span>'+zoomButton(i,'放大查看第'+(step+1)+'题 方案'+['A','B'][i])+'</label>').join('')+
    '<label class="flow-compare-none"><input type="radio" name="monitoring" data-monitoring="'+(step-4)+'" value="none"'+(answer.flow.monitoring[step-4]==='none'?' checked':'')+'><span>'+comparisonNoneLabel+'</span></label></fieldset>';
  if(step===8) return '<div class="flow-sliders">'+tendencyAxes.map(([key,name,left,right])=> {
    const value=answer.flow.tendencies[key] ?? 50;
    const images=tendencyImages[key];
    return '<section class="flow-axis"><div class="flow-axis-heading"><label for="axis-'+key+'">'+name+'</label><output id="value-'+key+'">'+(value===50?'居中 · 50':value<50?'偏向'+left+' · '+value:'偏向'+right+' · '+value)+'</output></div><div class="flow-axis-visual"><figure>'+placeholder(images.left,key+':0')+'<figcaption>'+left+'</figcaption></figure><input id="axis-'+key+'" type="range" min="0" max="100" step="1" value="'+value+'" data-tendency="'+key+'" aria-label="'+name+'：'+left+'到'+right+'"><figure>'+placeholder(images.right,key+':1')+'<figcaption>'+right+'</figcaption></figure></div></section>';
  }).join('')+'</div>';
  const scene=rejectionSceneForStep(step);
  if (scene) return rejectionStep(answer,scene);
  return '';
}
export const flowTitles = {
  3:'这些操作界面，哪些地方更打动你？',
  4:'请比较方案A、B的两张监控看板界面，选择更符合你心目中“智能机”定位的一张。',
  5:'请比较方案A、B的两张监控看板界面，选择更符合你心目中“智能机”定位的一张。',
  6:'请比较方案A、B的两张监控看板界面，选择更符合你心目中“智能机”定位的一张。',
  7:'这些监控看板，哪些地方更打动你？',
  8:'请用以下词汇，描述你理想中“智能机”界面的倾向。',
  ...Object.fromEntries(rejectionScenes.map(scene => [scene.step,scene.title]))
};
export function renderFlowPage(step,answer,{preview,saving,review,error = '',visualFactorOpen = null}) {
  const done=step===submitStep;
  const ready=done?preview||Boolean(answer.submitterName.trim()):flowReady(step,answer.flow);
  const scene=rejectionSceneForStep(step);
  const hint=step===3||step===7?visualFactorsInstruction:step===8?'拖动滑块表达倾向，未调整的项目默认为居中（50），可直接进入下一题。':scene?scene.hint:'单选 · 点击图片选择方案，也可以选择“都不太符合”。';
  const zoomHint=done?'':step===8?' 点击两侧图片可放大，并在本维度的两张图片之间切换。':
    (step>=4&&step<=6)||scene?' 点击图片右上角「放大」按钮可看大图并左右切换，不影响选择。':
    ' 点击图片可放大查看，并在本题图片之间左右切换。';
  return '<main class="style-question flow-question"><div class="style-scroll"><div class="flow-progress"><span>'+(done?'完成测验':`第 ${step+1} / ${flowQuestionCount} 题`)+'</span><div><i style="width:'+Math.min(100,(step+1)/flowQuestionCount*100)+'%"></i></div></div><h1 tabindex="-1">'+(done?'提交答卷':flowTitles[step])+'</h1><p class="flow-hint">'+(done?'测验已完成，填写姓名即可提交。':hint+zoomHint)+'</p>'+ (done?review():renderFlowContent(step,answer,{visualFactorOpen}))+
    (error?'<p class="submission-error" role="alert">'+e(error)+'</p>':'')+
    (preview?button('返回编辑','editor',{className:'flow-text-button'}):'')+'</div>'+
    '<div class="style-confirm style-confirm-pair">'+button('返回上一题','back',{className:'style-next style-back',disabled:saving})+button(done?(saving?'正在提交…':preview?'完成预览':'提交答卷'):'选好了','next',{className:'style-next',disabled:!ready||saving})+'</div></main>';
}
