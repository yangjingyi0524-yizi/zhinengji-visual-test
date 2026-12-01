// 前台与后台共用的无状态工具，不含任何业务路由判断。
import { getPools, imageLimit, modes as modeNames, graphicLabels, roles } from '/survey-rules.mjs';

export {getPools, imageLimit, modeNames, graphicLabels, roles};
export const editorSteps = ['四组参考', '精选与理由', '图形对照', '同屏试色', '确认提交'];

export async function api(path, options = {}) {
  const response = await fetch(path,options);
  const value = await response.json();
  if (!response.ok) {
    const error = new Error(value.error ?? '操作失败，请重试');
    error.status = response.status;
    throw error;
  }
  return value;
}

export function json(method, body) {
  return {method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)};
}

export function e(value = '') {
  return String(value).replace(/[&<>"']/g, character =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[character]));
}

export function button(label, action, options = {}) {
  return '<button type="button" class="' + (options.className ?? 'button') + '" data-action="' + action + '"' +
    (options.value === undefined ? '' : ' data-value="' + e(options.value) + '"') +
    (options.pressed === undefined ? '' : ' aria-pressed="' + options.pressed + '"') +
    (options.disabled ? ' disabled' : '') + '>' + label + '</button>';
}

let toastTimer;
export function notify(message) {
  const node = document.querySelector('#feedback');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 3500);
}

export function focusAfterRender(app, action, value) {
  const target = [...app.querySelectorAll('[data-action]')].find(node =>
    node.dataset.action === action && node.dataset.value === value);
  target?.focus({preventScroll:true});
}

export function safeColor(color) {
  return /^#[0-9A-Fa-f]{6}$/.test(color) ? color : '#eef1ee';
}

export function machine(palette, depth = false) {
  const colors = ['base','surface','accent','ink'].map(key => '--m-' + key + ':' + safeColor(palette[key])).join(';');
  return '<div class="machine" style="' + colors + '" aria-label="智能机工作台示意">' +
    '<header><strong>加工工作台</strong><span>加工中</span></header>' +
    '<aside><strong>任务队列</strong><p>014　加工中</p><p>015　待检查</p><p>016　排队中</p></aside>' +
    '<div class="machine-cad"><span class="cad-label">CAD 　01</span><div class="plate' +
    (depth ? ' isometric' : '') + '" aria-hidden="true">' + '<i></i>'.repeat(8) + '</div></div>' +
    '<footer><span>当前任务 014</span><span>待人工确认</span></footer></div>';
}

export function progress(current) {
  return '<div class="mini-progress" aria-hidden="true"><i style="width:' + ((current + 1) * 20) + '%"></i></div>';
}

export function groupCovers(group) {
  return [...new Set([...group.cover, ...group.images.map(item => item.id)])].slice(0, 3);
}

export function imageById(id, source) {
  return source.groups.flatMap(group => group.images).find(item => item.id === id);
}

export function picture(id, source, lazy = false) {
  const image = imageById(id, source);
  return image ? '<img src="' + e(image.src) + '" alt="' + e('参考图 ' + id) + '"' +
    (lazy ? ' loading="lazy"' : '') + ' draggable="false">' : '';
}

export function selectOptions(items, selected) {
  return items.map(([id,name]) => '<option value="' + e(id) + '"' +
    (id === selected ? ' selected' : '') + '>' + e(name) + '</option>').join('');
}

export function toggle(values,value,limit) {
  if (values.includes(value)) return values.filter(item => item !== value);
  if (values.length < limit) return [...values,value];
  notify('已达到本题选择上限。');
  return values;
}

// 大图浏览 / 面谈打点，两端共用，通过回调读取各自的配置与答卷状态。
export function createViewer({viewer, viewerContent, getConfig, getAnswer, onMarkDone}) {
  let browsing = null;
  function show(group, id = null, mark = false) {
    browsing = {group,id,mark};
    update();
    viewer.showModal();
  }
  function update() {
    if (!browsing) return;
    const {group,id,mark} = browsing;
    const config = getConfig();
    const ids = group?.images.map(item => item.id) ?? [id];
    const index = ids.indexOf(id);
    document.querySelector('#viewer-title').textContent = id ? '参考图 ' + id : group.name;
    if (!id) {
      viewerContent.innerHTML = '<div class="dialog-grid">' + ids.map(imageId =>
        button(picture(imageId,config,true) + '<span>' + imageId + '</span>','detail',{value:imageId})).join('') + '</div>';
      return;
    }
    const dots = mark ? getAnswer().marks[id] ?? [] : [];
    viewerContent.innerHTML = (mark ? '<p class="subtle" style="margin-bottom:8px">在喜欢的位置点一下，每张最多 2 个点。</p>' : '') +
      '<figure class="image-detail' + (mark ? ' marking' : '') + '">' + picture(id,config) + dots.map((dot,index) =>
        '<span class="image-dot" style="left:' + (dot.x*100) + '%;top:' + (dot.y*100) + '%">' + (index+1) + '</span>').join('') + '</figure>' +
      '<div class="actions dialog-controls">' + (group
        ? button('全部图片','detail',{value:''}) + button('上一张','detail',{value:ids[index-1],disabled:index<1}) +
          '<span class="subtle">' + (index+1) + ' / ' + ids.length + '</span>' +
          button('下一张','detail',{value:ids[index+1],disabled:index>=ids.length-1})
        : mark ? button('撤销最后一个点','undo-point',{disabled:!dots.length}) +
          button('完成','close-viewer',{className:'button primary'}) : '') + '</div>';
  }
  function detail(value) {
    if (!browsing) return;
    browsing.id = value || null;
    update();
    viewer.scrollTop = 0;
  }
  function undoPoint() {
    getAnswer().marks[browsing.id]?.pop();
    update();
  }
  function handleCanvasClick(event) {
    if (!browsing?.mark || !event.target.matches('.image-detail img')) return false;
    const list = getAnswer().marks[browsing.id] ??= [];
    if (list.length >= 2) return true;
    const rect = event.target.getBoundingClientRect();
    list.push({x:(event.clientX - rect.left)/rect.width,y:(event.clientY - rect.top)/rect.height});
    update();
    return true;
  }
  viewer.addEventListener('close',() => {
    if (browsing?.mark) onMarkDone?.();
    browsing = null;
  });
  return {show, update, detail, undoPoint, close:() => viewer.close(), handleCanvasClick,
    current:() => browsing};
}

// 配色题与编辑器右侧预览共用的工作台示意 + 配色选项。
export function renderPalette(selected, source, authoring = false) {
  const palette = source.palettes.find(option => option.id === selected) ?? source.palettes[0];
  return machine(palette) + (authoring ? '' : '<div class="color-options">' + source.palettes.map(option => {
    const swatch = '<span aria-hidden="true" class="swatch">' + ['base','surface','accent'].map(key =>
      '<i style="background:' + safeColor(option[key]) + '"></i>').join('') + '</span>';
    return button(swatch + e(option.name),'color',{value:option.id,className:'pill',pressed:selected === option.id});
  }).join('') + '</div>');
}

export function viewerActions(viewerApi, getConfig) {
  return {
    browse: value => viewerApi.show(getConfig().groups.find(group => group.id === value)),
    image: value => viewerApi.show(null,value),
    mark: value => viewerApi.show(null,value,true),
    detail: value => viewerApi.detail(value),
    'close-viewer': () => viewerApi.close(),
    'undo-point': () => viewerApi.undoPoint()
  };
}

export function bindClicks({app, viewer, getActions, onCanvasClick}) {
  document.addEventListener('click',event => {
    const target = event.target.closest('[data-action]');
    if (target && !target.disabled) {
      const {action,value} = target.dataset;
      const actions = getActions();
      if (['save','publish','copy'].includes(action)) target.disabled = true;
      try {
        Promise.resolve(actions[action]?.(value)).catch(error => notify(error.message)).finally(() => {
          if (['save','publish','copy'].includes(action) && target.isConnected) target.disabled = false;
        });
        if (!viewer.open && !target.isConnected && !['save','next','back','skip','restart'].includes(action))
          focusAfterRender(app,action,value);
      } catch (error) { notify(error.message); }
      return;
    }
    onCanvasClick?.(event);
  });
}
