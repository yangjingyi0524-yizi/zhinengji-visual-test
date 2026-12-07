import {catalog,rules} from '/catalog.js';

const app = document.querySelector('#app');
const zoom = document.querySelector('#zoom');
const preview = new URLSearchParams(location.search).has('preview');
const titles = [
  '哪张界面最合你的眼缘？','这三张里，你最喜欢哪张？','这一组，你最想选哪张？',
  '刚才选的三张，你更喜欢哪一两张？','这些界面，你最喜欢哪些？','哪些界面你最不能接受？'
];
const {limits,positive,negative}=rules;
const roles = ['操机工','外协工厂老板','其他'];
const byId = new Map(catalog.flat().map(x => [x.id,x]));
const draftKey = 'designer-field-2026-12-v1:' + (preview ? 'preview' : 'live');
const blank = () => ({role:'',first:[{id:'',tags:[],note:''},{id:'',tags:[],note:''},{id:'',tags:[],note:''}],compare:[],like:[],reject:[],noLike:false,noReject:false});
let answer = blank();
let step = -1;
let pending;
let finished;
let busy = false;
let timer;
let password;
let zoomItems=[];
let zoomIndex=0;
try {
  const saved = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
  if (saved) ({answer,step,pending,finished} = saved);
} catch {}

const e = (s = '') => String(s).replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button = (label, action, value = '', options = {}) =>
  '<button type="button" data-action="' + action + '" data-value="' + e(value) + '" class="' + (options.cls || '') +
  '"' + (options.pressed === undefined ? '' : ' aria-pressed="' + options.pressed + '"') +
  (options.disabled ? ' disabled' : '') + '>' + e(label) + '</button>';
function save() {
  try { sessionStorage.setItem(draftKey,JSON.stringify({answer,step,pending,finished})); } catch {}
}
function message(text) {
  const node = document.querySelector('#notice');
  node.textContent = text;
  node.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => {node.hidden = true;},4500);
}
function tile(item, chosen, disabledLabel) {
  const label = item.label;
  return '<article class="tile' + (chosen ? ' active' : '') + (disabledLabel ? ' unavailable' : '') + '"><button type="button" class="image-button" data-action="zoom" data-value="' + item.id +
    '" aria-label="放大查看 ' + label + '"><img loading="' + (step>=4 ? 'lazy':'eager') + '" src="' + item.src +
    '" alt="样图 ' + label + '"></button><div class="tile-actions">' +
    button(chosen ? '已选 ' + label : disabledLabel || '选择 ' + label,'pick',item.id,{pressed:chosen,disabled:Boolean(disabledLabel) || busy}) + '</div></article>';
}
const emptyReason=()=>({tags:[],note:''});
function reasonAnswer(forWrite=false) {
  if(step<3) return answer.first[step];
  const key=step===4?'likeReason':'rejectReason';
  if(forWrite) return answer[key] ??= emptyReason();
  return answer[key] ?? emptyReason();
}
function reasons() {
  const row = reasonAnswer();
  if(step<3 && !row.id) return '';
  const heading=step===5?'不能接受的原因':step===4?'喜欢的原因':'喜欢这张的原因';
  return '<section class="panel"><h2>'+heading+'</h2><p class="hint sub">先听受访者怎么说，再勾关键词。可多选，也可以直接补写。'+
    (step>=4?'本题所选图片共用这份记录，原因选填。':'')+'</p><div class="chips">' +
    (step===5?negative:positive).map(tag=>button(tag,'tag',tag,{pressed:row.tags.includes(tag),disabled:busy})).join('') +
    '</div><label for="note">补充原话或设计师备注（选填）</label><textarea id="note" maxlength="600" placeholder="记录关键词没覆盖的细节">' + e(row.note) + '</textarea></section>';
}
function ready() {
  if (step < 0) return roles.includes(answer.role);
  if (step < 3) { const row = answer.first[step]; return Boolean(row.id && (row.tags.length || row.note.trim())); }
  if (step === 3) return answer.compare.length > 0;
  if (step === 4) return answer.like.length || answer.noLike;
  return answer.reject.length || answer.noReject;
}
function currentItems() {
  if(step<3) return catalog[step];
  if(step!==3) return catalog[3];
  return answer.first.map((row,i)=>{
    const item=byId.get(row.id);
    return item && {...item,label:'第 '+(i+1)+' 题 '+item.label};
  }).filter(Boolean);
}
function render() {
  const banner = preview ? '<p class="mode-banner">仅预览，提交后不会写入后台。</p>' : '';
  if (finished) {
    app.innerHTML = banner + '<h1>' + (preview ? '预览完成' : '答卷已提交') + '</h1><p class="hint">' +
      (preview ? '可以重新体验问卷流程。' : '答卷编号 ' + e(finished)) + '</p>' + button('开始下一份','reset','',{cls:'primary'});
    return;
  }
  if (step < 0) {
    app.innerHTML = banner + '<h1>现场视觉风格调研</h1><p class="hint">设计师展示图片，听完受访者的选择和原因后代填。</p>' +
      '<section class="panel"><h2>受访者身份</h2><div class="chips">' + roles.map(role=>button(role,'role',role,{pressed:answer.role===role})).join('') +
      '</div></section><footer><div><span class="sub">共 6 个答题页面</span>' +
      button('开始看图','next','',{cls:'primary',disabled:!ready()}) + '</div></footer>';
    return;
  }
  const hint = [
    '选 1 张，再由设计师记录原因。','选 1 张，再由设计师记录原因。','选 1 张，再由设计师记录原因。',
    '从前三题选中的三张图里再选一次，可选 1–2 张。','可多选，最多 '+limits.like+' 张。确实没有偏好也可以继续。',
    '可多选，最多 '+limits.reject+' 张。如果都能接受，请选择「没有不能接受的」。'
  ][step];
  const items=currentItems();
  const selected = step < 3 ? [answer.first[step].id].filter(Boolean) : step === 3 ? answer.compare : step === 4 ? answer.like : answer.reject;
  const cap = step < 3 ? 1 : step === 3 ? limits.compare : step === 4 ? limits.like : limits.reject;
  app.innerHTML = banner + '<div class="step">第 ' + (step+1) + ' 步 · 共 6 步</div><div class="progress" aria-hidden="true">' +
    titles.map((_,i)=>'<span class="' + (i<=step?'on':'') + '"></span>').join('') +
    '</div><h1 tabindex="-1">' + titles[step] + '</h1><p class="hint">' + hint + ' 点图片可放大。</p>' +
    '<div class="grid' + (step>=4?' final':'') + '">' +
    items.map(item=>{
      const chosen=selected.includes(item.id);
      const disabled=step===5 && answer.like.includes(item.id) ? '已选为喜欢' :
        step>=3 && !chosen && selected.length>=cap ? '已达上限' : '';
      return tile(item,chosen,disabled);
    }).join('') + '</div>' +
    (step>=4 ? '<div class="panel">' + button(step===4?'没有特别喜欢的':'没有不能接受的','none','',{pressed:step===4?answer.noLike:answer.noReject,disabled:busy}) + '</div>' : '') +
    (step!==3 ? reasons() : '') +
    '<footer><div><span class="sub">' + (step>=4 && (step===4?answer.noLike:answer.noReject) ? '已选择无偏好' : '已选 ' + selected.filter(Boolean).length + ' / ' + cap) +
    '</span><nav>' + button('上一步','back','',{disabled:busy}) +
    button(step===5?(busy?'正在提交…':preview?'完成预览':'提交答卷'):'继续','next','',{cls:'primary',disabled:!ready() || busy}) + '</nav></div></footer>';
}
function go(to) {
  step = to;
  save();
  render();
  scrollTo(0,0);
  app.querySelector('h1[tabindex]')?.focus({preventScroll:true});
}
function toggle(values,value,max) {
  if (values.includes(value)) return values.filter(id => id !== value);
  if (values.length>=max) {message('最多可选 ' + max + ' 张');return values;}
  return [...values,value];
}
async function submit() {
  if (preview) {finished='preview';go(step);return;}
  const payload = JSON.stringify(answer);
  if (pending && pending.payload !== payload) {message('上一份提交尚未确认，请恢复原选择后重试。');return;}
  pending ??= {id:crypto.randomUUID(),payload};
  save();
  busy = true;
  render();
  try {
    const res = await fetch('/api/responses',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:pending.id,answer:JSON.parse(pending.payload)}),signal:AbortSignal.timeout(13000)});
    const result = await res.json();
    if (!res.ok) {
      const error=new Error(result.error);
      error.uncertain=res.status>=500;
      throw error;
    }
    finished = result.id;
    pending = undefined;
    save();
    scrollTo(0,0);
  } catch (error) {
    if (error.uncertain || error instanceof TypeError || error.name==='TimeoutError') message('未确认保存，保留答案后可重试。');
    else { pending = undefined; save(); message(error.message || '提交失败，可重试'); }
  } finally { busy=false;render(); }
}
app.addEventListener('input',event=>{
  if (event.target.id!=='note') return;
  reasonAnswer(true).note=event.target.value;
  app.querySelector('[data-action=next]').disabled=!ready();
  save();
});
app.addEventListener('click',event=>{
  const target=event.target.closest('[data-action]');
  if (!target || target.disabled || busy) return;
  const {action,value}=target.dataset;
  if (action==='zoom') {
    zoomItems=currentItems();
    zoomIndex=zoomItems.findIndex(item=>item.id===value);
    renderZoom();
    zoom.showModal();
    return;
  }
  if (action==='reset') {answer=blank();finished=undefined;pending=undefined;go(-1);return;}
  if (action==='back') {go(step-1);return;}
  if (action==='next') {if (ready()) step===5?submit():go(step+1);return;}
  if (action==='role') answer.role=value;
  if (action==='pick') {
    if (step<3) {
      const old=answer.first[step].id;
      if (old!==value) {
        answer.first[step]={id:value,tags:[],note:''};
        answer.compare=answer.compare.filter(id=>id!==old);
      }
    } else if (step===3) answer.compare=toggle(answer.compare,value,limits.compare);
    else if (step===4) {
      answer.like=toggle(answer.like,value,limits.like);
      answer.noLike=false;
      answer.reject=answer.reject.filter(id=>!answer.like.includes(id));
    } else {answer.reject=toggle(answer.reject,value,limits.reject);answer.noReject=false;}
  }
  if (action==='none') {
    if (step===4) {answer.noLike=!answer.noLike;answer.like=[];}
    else {answer.noReject=!answer.noReject;answer.reject=[];}
  }
  if (action==='tag') {
    const row=reasonAnswer(true);
    row.tags=row.tags.includes(value)?row.tags.filter(tag=>tag!==value):[...row.tags,value];
  }
  save();
  render();
  [...app.querySelectorAll('[data-action]')].find(node=>node.dataset.action===action && node.dataset.value===value)?.focus({preventScroll:true});
});
document.querySelector('#close').onclick=()=>zoom.close();
function renderZoom() {
  const item=zoomItems[zoomIndex];
  const img=zoom.querySelector('img');
  img.src=item.src;
  img.alt='样图 '+item.label;
  document.querySelector('#zoom-title').textContent='样图 '+item.label+'　'+(zoomIndex+1)+' / '+zoomItems.length;
  document.querySelector('#zoom-prev').disabled=zoomIndex===0;
  document.querySelector('#zoom-next').disabled=zoomIndex===zoomItems.length-1;
}
function shiftZoom(delta) {
  const next=zoomIndex+delta;
  if(next<0 || next>=zoomItems.length) return;
  zoomIndex=next;
  renderZoom();
}
document.querySelector('#zoom-prev').onclick=()=>shiftZoom(-1);
document.querySelector('#zoom-next').onclick=()=>shiftZoom(1);
zoom.addEventListener('keydown',event=>{
  if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight') return;
  event.preventDefault();
  shiftZoom(event.key==='ArrowLeft'?-1:1);
});
zoom.addEventListener('click',event=>{if (event.target===zoom) zoom.close();});
document.querySelector('#mode-link').textContent=preview?'进入正式答题':'仅预览';
document.querySelector('#mode-link').href=preview?'/':'/?preview=1';

function chart(title,counts,total) {
  return '<section class="panel"><h2>'+title+'</h2>'+Object.entries(counts).map(([label,count])=>
    '<div class="bar"><div><span>'+e(label)+'</span><b>'+count+' / '+total+' 人</b></div><meter min="0" max="'+total+'" value="'+count+'" aria-label="'+e(label)+'"></meter></div>').join('')+'</section>';
}
async function admin() {
  document.querySelector('#mode-link').textContent='返回问卷';
  document.querySelector('#mode-link').href='/';
  app.innerHTML='<h1>现场调研统计</h1><p class="hint">仅统计「设计师出差调研版本」的答卷。</p><form class="panel" id="login"><label for="password">后台口令</label><input id="password" type="password" required autocomplete="current-password"><div class="admin-tools"><button class="primary">查看答卷</button></div></form><div id="results"></div>';
  document.querySelector('#login').onsubmit=event=>{
    event.preventDefault();
    password=document.querySelector('#password').value;
    loadResults();
  };
}
async function loadResults(role = '') {
  const output=document.querySelector('#results');
  output.textContent='正在读取现场答卷…';
  try {
    const response=await fetch('/api/results',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password,role})});
    const data=await response.json();
    if(!response.ok) throw new Error(data.error);
    document.querySelector('#login').hidden=true;
    output.innerHTML='<div class="admin-tools"><b>有效答卷 '+data.rows.length+' 份</b><label>身份 <select id="role-filter"><option value="">全部</option>'+
      roles.map(x=>'<option'+(role===x?' selected':'')+'>'+x+'</option>').join('')+'</select></label><button type="button" id="download">导出 JSON</button></div>'+
      (data.rows.length ? '<div class="admin-grid">'+data.charts.map(x=>chart(x.title,x.counts,data.rows.length)).join('')+'</div>'+
      '<section class="panel"><h2>原因与补充</h2>'+data.rows.map(row=>'<details><summary>'+e(row.answer.role)+' · '+e(row.created_at)+'</summary>'+
        row.answer.first.map((a,i)=>'<p>第 '+(i+1)+' 题 '+e(byId.get(a.id)?.label)+' · '+e(a.tags.join('、'))+' '+e(a.note)+'</p>').join('')+
        [['最喜欢',row.answer.likeReason],['最不能接受',row.answer.rejectReason]].map(([title,a])=>
          '<p>'+title+' · '+(a?.tags.length || a?.note ? e(a.tags.join('、'))+' '+e(a.note) : '未补充原因')+'</p>').join('')+'</details>').join('')+'</section>' :
      '<p class="hint">暂无答卷</p>');
    document.querySelector('#role-filter').onchange=event=>loadResults(event.target.value);
    document.querySelector('#download').onclick=()=>{
      const url=URL.createObjectURL(new Blob([JSON.stringify({catalog,...data},null,2)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='设计师出差调研答卷.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
  } catch(error) {output.textContent=error.message;}
}
if (location.pathname==='/admin') admin(); else render();
