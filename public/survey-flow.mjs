import {e,button} from '/shared.mjs';
import {controlFactors,monitoringFactors,factorHints,tendencyAxes,tendencyImages,controlImages,monitoringImages,rejectionImages,flowReady} from '/flow-rules.mjs';

// 纯展示图直接点击放大；带选择交互的图片改用独立的放大按钮。
export function placeholder(item,zoomValue = null) {
  const zoom = zoomValue === null ? '' :
    ' class="zoomable" data-action="zoom-image" data-value="'+e(String(zoomValue))+'" title="点击放大查看"';
  return item.src ? '<img src="'+e(item.src)+'" alt="'+e(item.label)+'"'+zoom+'>' :
    '<div class="flow-placeholder" data-slot="'+item.id+'"><strong>'+e(item.label)+'</strong><span>'+item.id+' · 图片待补充</span></div>';
}
const zoomButton = (value,label) => '<button type="button" class="zoom-button" data-action="zoom-image" data-value="'+
  e(String(value))+'" aria-label="'+e(label)+'" title="放大查看">⤢ 放大</button>';
function selectedReferences(answer,monitoring) {
  let index = 0;
  return '<div class="flow-references">'+[0,1,2].map(i=> {
    const group=monitoring?answer.flow.monitoring[i]:answer.styleGroups[i];
    const images=monitoring ? placeholder(monitoringImages[i][group==='A'?0:1],index++)
      : controlImages[i][group].map(src=>'<img class="zoomable" data-action="zoom-image" data-value="'+(index++)+
        '" src="/assets/style-groups/'+src+'" alt="第'+(i+1)+'题组'+group+'参考图" title="点击放大查看">').join('');
    return '<figure><div class="flow-reference-images">'+images+'</div><figcaption>第'+(monitoring?i+5:i+1)+'题 · '+(monitoring?'方案':'组')+group+'</figcaption></figure>';
  }).join('')+'</div>';
}
function factors(answer,monitoring) {
  const key=monitoring?'monitoringFactors':'controlFactors';
  const options=monitoring?monitoringFactors:controlFactors;
  return selectedReferences(answer,monitoring)+'<fieldset class="flow-factors"><legend>选择关键要素（最多 3 项）</legend>'+options.map((name,i)=>
    '<label class="flow-option"><input type="checkbox" data-factor="'+key+'" value="'+i+'"'+(answer.flow[key].includes(name)?' checked':'')+(!answer.flow[key].includes(name)&&answer.flow[key].length>=3?' disabled':'')+'><span><strong>'+e(name)+'</strong>'+(factorHints[name]?'<small>'+e(factorHints[name])+'</small>':'')+'</span></label>').join('')+'</fieldset><p class="flow-count" role="status">已选 '+answer.flow[key].length+' / 3 项</p>';
}
export function renderFlowContent(step,answer) {
  if(step===3||step===7) return factors(answer,step===7);
  if(step>=4&&step<=6) return '<fieldset class="flow-comparison"><legend class="sr-only">选择监控看板方案</legend>'+monitoringImages[step-4].map((item,i)=>
    '<label class="flow-compare-option"><input type="radio" name="monitoring" data-monitoring="'+(step-4)+'" value="'+['A','B'][i]+'"'+(answer.flow.monitoring[step-4]===['A','B'][i]?' checked':'')+'>'+placeholder(item)+'<span class="flow-option-label">方案'+['A','B'][i]+'</span>'+zoomButton(i,'放大查看第'+(step+1)+'题 方案'+['A','B'][i])+'</label>').join('')+'</fieldset>';
  if(step===8) return '<div class="flow-sliders">'+tendencyAxes.map(([key,name,left,right])=> {
    const value=answer.flow.tendencies[key];
    const images=tendencyImages[key];
    return '<section class="flow-axis"><div class="flow-axis-heading"><label for="axis-'+key+'">'+name+'</label><output id="value-'+key+'">'+(value===undefined?'尚未确认':value===50?'居中':value<50?'偏向'+left+' · '+value:'偏向'+right+' · '+value)+'</output></div><div class="flow-axis-visual"><figure>'+placeholder(images.left,key+':0')+'<figcaption>'+left+'</figcaption></figure><input id="axis-'+key+'" type="range" min="0" max="100" step="1" value="'+(value??50)+'" data-tendency="'+key+'" aria-label="'+name+'：'+left+'到'+right+'"><figure>'+placeholder(images.right,key+':1')+'<figcaption>'+right+'</figcaption></figure></div></section>';

  }).join('')+'</div><p class="flow-count" id="tendency-count">已确认 '+Object.keys(answer.flow.tendencies).length+' / 7 项</p>'+button('将未调整的项目确认为居中','neutral-axes',{className:'flow-text-button'});
  return '<div class="flow-rejections">'+rejectionImages.map((item,i)=>'<article>'+button(placeholder(item)+'<span class="flow-option-label">'+(answer.flow.rejected.includes(item.id)?'✓ 已选择':'选择这张')+'</span>','reject',{value:item.id,className:'flow-reject-option',pressed:answer.flow.rejected.includes(item.id),disabled:answer.flow.rejected.length>=3&&!answer.flow.rejected.includes(item.id)})+zoomButton(i,'放大查看 '+item.label)+'</article>').join('')+'</div><p class="flow-count" role="status">已选 '+answer.flow.rejected.length+' / 3 张</p>'+button('没有无法接受的风格','no-rejection',{className:'flow-text-button',pressed:answer.flow.noRejection})+
    '<div class="flow-reasons">'+answer.flow.rejected.map(id=>'<label>'+id+' · 为什么无法接受？<textarea data-rejection-reason="'+id+'" maxlength="1000" rows="3" placeholder="请说明不接受的视觉风格或元素">'+e(answer.flow.rejectionReasons[id]??'')+'</textarea></label>').join('')+'</div>';
}
export const flowTitles = {
  3:'在刚才选出的界面中，哪些关键要素最符合你心目中“智能机”的定位？',
  4:'请从下面两张监控看板界面中，选择最符合你心目中“智能机”定位的一张。',
  5:'请从下面两张监控看板界面中，选择最符合你心目中“智能机”定位的一张。',
  6:'请从下面两张监控看板界面中，选择最符合你心目中“智能机”定位的一张。',
  7:'在刚才选出的监控看板中，哪些关键要素最符合你心目中“智能机”的定位？',
  8:'请用以下词汇，描述你理想中“智能机”界面的倾向。',
  9:'哪些视觉风格或元素是你在“智能机”上最无法接受的？为什么？'
};
export function renderFlowPage(step,answer,{preview,saving,review,error = ''}) {
  const ready=step===10?preview||Boolean(answer.submitterName.trim()):flowReady(step,answer.flow);
  const hint=step===3||step===7?'可多选，最多选择 3 项。':step===8?'拖动七个滑块表达倾向，也可以将未调整的项目确认为居中。':step===9?'最多选择 3 张，并填写原因；也可以选择“没有无法接受的风格”。':'单选 · 点击图片选择方案。';
  const zoomHint=step===10?'':step===8?' 点击两侧图片可放大，并在本维度的两张图片之间切换。':
    (step>=4&&step<=6)||step===9?' 点击图片右上角「放大」按钮可看大图并左右切换，不影响选择。':
    ' 点击图片可放大查看，并在本题图片之间左右切换。';
  return '<main class="style-question flow-question"><div class="style-scroll"><div class="flow-progress"><span>'+(step===10?'完成测验':`第 ${step+1} / 10 题`)+'</span><div><i style="width:'+Math.min(100,(step+1)*10)+'%"></i></div></div><h1 tabindex="-1">'+(step===10?'提交答卷':flowTitles[step])+'</h1><p class="flow-hint">'+(step===10?'测验已完成，填写姓名即可提交。':hint+zoomHint)+'</p>'+ (step===10?review():renderFlowContent(step,answer))+
    (error?'<p class="submission-error" role="alert">'+e(error)+'</p>':'')+
    (preview?button('返回编辑','editor',{className:'flow-text-button'}):'')+'</div>'+
    '<div class="style-confirm style-confirm-pair">'+button('返回上一题','back',{className:'style-next style-back',disabled:saving})+button(step===10?(saving?'正在提交…':preview?'完成预览':'提交答卷'):'选好了','next',{className:'style-next',disabled:!ready||saving})+'</div></main>';
}
