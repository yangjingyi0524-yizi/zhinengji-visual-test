import { getPools as resolvePools, imageLimit, modes as modeNames, graphicLabels, roles } from './survey-rules.mjs';

const editorSteps = ['四组参考', '精选与理由', '图形对照', '同屏试色', '确认提交'];
const app = document.querySelector('#app');
const viewer = document.querySelector('#viewer');
const viewerContent = document.querySelector('#viewer-content');

async function api(path, options = {}) {
  const response = await fetch(path,options);
  const value = await response.json();
  if (!response.ok) throw new Error(value.error ?? '操作失败，请重试');
  return value;
}

function json(method, body) {
  return {method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)};
}

let draft;
let config;
let admin = false;
let projects = [];
let projectId;
let versions = [];
let versionId;
let surveyInfo;
let isTest = false;
let modeFilter = '';
let includeTest = false;
let result;
let saving = false;
let pending;
let completionId;
let routeRequest = 0;
let resultsRequest = 0;
let editorStep = 0;
let previewMode = 'remote';
let editing = true;
let preview = false;
let showResponses = false;
let mode = 'remote';
let step = 0;
let answer = {};
let submitted = false;
let browsing = null;
let toastTimer;

function escapeText(value = '') {
  return String(value).replace(/[&<>"']/g, character =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[character]));
}
const e = escapeText;

function imageById(id, source = config) {
  return source.groups.flatMap(group => group.images).find(item => item.id === id);
}

function picture(id, source = config, lazy = false) {
  const image = imageById(id, source);
  return image ? '<img src="' + e(image.src) + '" alt="' + e('参考图 ' + id) + '"' +
    (lazy ? ' loading="lazy"' : '') + ' draggable="false">' : '';
}

function button(label, action, options = {}) {
  return '<button type="button" class="' + (options.className ?? 'button') + '" data-action="' + action + '"' +
    (options.value === undefined ? '' : ' data-value="' + e(options.value) + '"') +
    (options.pressed === undefined ? '' : ' aria-pressed="' + options.pressed + '"') +
    (options.disabled ? ' disabled' : '') + '>' + label + '</button>';
}

function notify(message) {
  const node = document.querySelector('#feedback');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 3500);
}

function focusAfterRender(action, value) {
  const target = [...app.querySelectorAll('[data-action]')].find(node =>
    node.dataset.action === action && node.dataset.value === value);
  target?.focus({preventScroll:true});
}

function groupCovers(group) {
  const ids = [...new Set([...group.cover, ...group.images.map(item => item.id)])];
  return ids.slice(0, 3);
}

function newAnswer() {
  return {groups: [], noGroup: false, images: [], reasons: {}, marks: {}, notes: {}, graphic: '', palette: '', role: '', skipImages:false};
}

function getPools() {
  return resolvePools(config,mode,answer.groups);
}

function currentLimit() {
  return imageLimit(config,mode,getPools());
}

function reconcileImages() {
  const allowed = new Set(getPools().flatMap(pool => pool.ids));
  answer.images = answer.images.filter(id => allowed.has(id)).slice(0, currentLimit());
  for (const key of ['marks','reasons','notes']) {
    for (const id of Object.keys(answer[key])) {
      if (!answer.images.includes(id)) delete answer[key][id];
    }
  }
}

function safeColor(color) {
  return /^#[0-9A-Fa-f]{6}$/.test(color) ? color : '#eef1ee';
}

function machine(palette, depth = false) {
  const colors = ['base','surface','accent','ink'].map(key => '--m-' + key + ':' + safeColor(palette[key])).join(';');
  return '<div class="machine" style="' + colors + '" aria-label="智能机工作台示意">' +
    '<header><strong>加工工作台</strong><span>加工中</span></header>' +
    '<aside><strong>任务队列</strong><p>014　加工中</p><p>015　待检查</p><p>016　排队中</p></aside>' +
    '<div class="machine-cad"><span class="cad-label">CAD 　01</span><div class="plate' +
    (depth ? ' isometric' : '') + '" aria-hidden="true">' + '<i></i>'.repeat(8) + '</div></div>' +
    '<footer><span>当前任务 014</span><span>待人工确认</span></footer></div>';
}

function progress(current) {
  return '<div class="mini-progress" aria-hidden="true"><i style="width:' + ((current + 1) * 20) + '%"></i></div>';
}

function renderGroup(group) {
  const selected = answer.groups.includes(group.id);
  return '<article class="group-card' + (selected ? ' selected' : '') + '"><div class="group-mosaic">' +
    groupCovers(group).map(id => picture(id)).join('') +
    '</div><div class="group-content"><h2>' + e(group.name) + '</h2><p class="subtle">' + e(group.description) +
    '</p><div class="actions">' + button('浏览全部 ' + group.images.length + ' 张', 'browse', {value:group.id, className:'plain'}) +
    button(selected ? '✓ 已选择' : '选择这组', 'choose-group', {value:group.id, pressed:selected, className:selected ? 'button primary' : 'button'}) +
    '</div></div></article>';
}

function renderPools() {
  const pools = getPools();
  let content = '<div class="image-pools">' + pools.map(pool =>
    '<section class="pool"><h2>' + e(pool.name) + ' <span class="subtle">' + pool.ids.length + ' 张</span></h2><div class="pool-grid">' +
    (pool.ids.length ? pool.ids.map(id => {
      const selected = answer.images.includes(id);
      return '<article class="sample' + (selected ? ' selected' : '') + '">' + picture(id) +
        '<div class="actions">' + button('看大图 ' + id,'image',{value:id,className:'plain'}) +
        button(selected ? '已选' : '选这张','choose-image',{value:id,pressed:selected}) + '</div></article>';
    }).join('') : '<p class="subtle">这一组暂无补充参考。</p>') + '</div></section>').join('') + '</div>';
  if (!answer.images.length) return content;
  content += '<div class="answer-details">' + answer.images.map(id => {
    const reasons = answer.reasons[id] ?? [];
    return '<section class="reason-block"><h3>' + id + '　你喜欢哪里？</h3><div class="actions">' +
      config.tags.map(tag => button(e(tag),'reason',{value:id+'|'+tag,className:'pill',pressed:reasons.includes(tag)})).join('') +
      '</div>' + (mode === 'interview'
        ? button('在图上标记位置' + (answer.marks[id]?.length ? ' · '+answer.marks[id].length+' 个点' : ''),'mark',{value:id,className:'plain'}) +
          '<textarea data-note="' + id + '" aria-label="' + id + ' 面谈备注" placeholder="可选 · 记下受访者的理由或顾虑">' + e(answer.notes[id]) + '</textarea>'
        : '') + '</section>';
  }).join('') + '</div>';
  return content;
}

function renderGraphic() {
  return '<div class="group-grid">' + ['flat','depth'].map(name =>
    '<button class="survey-choice" type="button" data-action="graphic" data-value="' + name + '" aria-pressed="' +
    (answer.graphic === name) + '">' + machine(config.palettes[0],name === 'depth') + '<strong>' +
    graphicLabels[name] + '</strong></button>').join('') + '</div>';
}

function renderPalette(selected, source = config, authoring = false) {
  const palette = source.palettes.find(option => option.id === selected) ?? source.palettes[0];
  return machine(palette) + (authoring ? '' : '<div class="color-options">' + source.palettes.map(option => {
    const swatch = '<span aria-hidden="true" class="swatch">' + ['base','surface','accent'].map(key =>
      '<i style="background:' + safeColor(option[key]) + '"></i>').join('') + '</span>';
    return button(swatch + e(option.name),'color',{value:option.id,className:'pill',pressed:selected === option.id});
  }).join('') + '</div>');
}

function renderReview() {
  const groups = config.groups.filter(group => answer.groups.includes(group.id)).map(group => group.name);
  const palette = config.palettes.find(color => color.id === answer.palette);
  const rows = [
    ['参考合集', groups.join('、') || '暂时没有偏好'],
    ['精选图片', answer.images.join('、') || (answer.skipImages ? '已跳过' : '未选择')],
    ['图形表达', graphicLabels[answer.graphic] || '未选择'],
    ['界面配色', palette?.name || (answer.palette === 'skip' ? '已跳过' : '暂时没有偏好')]
  ];
  return '<div class="survey-summary">' + rows.map(([label,value]) =>
    '<div><strong>' + label + '</strong><span>' + e(value) + '</span></div>').join('') + '</div>' +
    '<p class="subtle" style="margin:16px 0 7px">你的角色（选填）</p><div class="actions">' +
    roles.map(role =>
      button(role,'role',{value:role,className:'pill',pressed:answer.role===role})).join('') + '</div>';
}

function renderSurvey() {
  const question = config.questions[step];
  const back = preview || isTest ? button('返回编辑','editor',{className:'plain'}) : '';
  const header = '<header class="survey-top"><div><div class="brand"><span class="mark" aria-hidden="true"></span>' +
    e(config.title) + '</div><div class="actions"><span class="subtle">' + modeNames[mode] +
    (isTest ? ' · 测试答卷' : '') + '</span>' + back + '</div></div></header>';
  if (submitted) {
    app.innerHTML = header + '<main class="survey-wrap survey-main"><h1 tabindex="-1">' +
      (preview ? '预览完成' : '答卷已提交') + '</h1><p class="hint">' +
      (preview ? '预览无需提交数据。可生成试填版后提交测试答卷。' : '答卷编号 ' + e(completionId)) +
      '</p><div class="actions">' +
      button('重新体验','restart',{className:'button primary'}) + '</div></main>';
    return;
  }
  const renderStep = [
    () => '<p class="context">' + e(config.scenario) + '</p><div class="group-grid">' + config.groups.map(renderGroup).join('') + '</div>',
    renderPools, renderGraphic, () => renderPalette(answer.palette), renderReview
  ];
  const labels = [
    answer.noGroup ? '暂时没有偏好' : '已选 ' + answer.groups.length + ' / 2 组',
    '已选 ' + answer.images.length + ' / ' + currentLimit() + ' 张',
    graphicLabels[answer.graphic] || '请选择一种表达',
    config.palettes.find(p => p.id === answer.palette)?.name || '可试色后再选',
    preview ? '设计师预览' : '确认后保存到本机服务'
  ];
  const ready = [answer.groups.length || answer.noGroup, true, answer.graphic, answer.palette, true][step];
  const skipAction = [!answer.noGroup ? '选无偏好' : '取消无偏好', '跳过挑图', '跳过', '跳过'][step];
  const skip = skipAction ? button(skipAction,'skip',{className:'plain'}) : '';
  const neutral = step === 2 || step === 3 ? button(step === 2 ? '都可以' : '无配色偏好',step === 2 ? 'graphic' : 'color',
    {value:'none',className:'plain',pressed:(step === 2 ? answer.graphic : answer.palette) === 'none',disabled:saving}) : '';
  app.innerHTML = header + '<main class="survey-wrap survey-main"><div class="survey-progress"><span>' +
    (step+1) + ' / ' + editorSteps.length + '　' + e(editorSteps[step]) + '</span>' + progress(step) + '</div><h1 tabindex="-1">' +
    e(question.title) + '</h1><p class="hint">' + e(question.hint) + '</p>' + renderStep[step]() + '</main>' +
    '<footer class="survey-foot"><div><span class="subtle">' + e(labels[step]) + '</span><div class="actions">' +
    (step ? button('上一步','back',{disabled:saving}) : '') + neutral + skip +
    button(step === 4 ? (saving ? '正在提交…' : preview ? '完成预览' : '提交答卷') : '继续','next',
      {className:'button primary next',disabled:!ready || saving}) + '</div></div></footer>';
}

function field(label, key, value, type = 'text') {
  return '<label class="field">' + e(label) + (type === 'textarea'
    ? '<textarea rows="2" data-field="' + key + '">' + e(value) + '</textarea>'
    : '<input data-field="' + key + '" type="' + type + '" value="' + e(value) + '">') + '</label>';
}

function editorGroup(group) {
  const path = 'groups.' + draft.groups.indexOf(group) + '.';
  return '<section class="setting-block"><div class="field-grid">' +
    field('合集名称',path+'name',group.name) + field('合集说明',path+'description',group.description) + '</div>' +
    '<div class="editor-thumbs">' + groupCovers(group).map(id => picture(id,draft)).join('') + '</div>' +
    '<div class="actions"><span class="subtle">' + group.images.length + ' 张</span>' +
    button('查看图库','browse',{value:group.id,className:'plain'}) +
    '<label class="plain button upload-label">添加图片<input class="upload-input" type="file" accept="image/*" data-upload="' +
    group.id + '" multiple></label></div>' +
    '<details data-group-details="' + group.id + '"><summary>编辑代表图和精选图</summary>' +
    '<p class="subtle">封面最多 3 张。每组的任务和设备子组各选最多 5 张。</p>' +
    '<div class="editor-image-list">' + group.images.map(item =>
      '<div>' + picture(item.id,draft,true) + '<strong class="subtle">' + item.id + '</strong>' +
      [['cover','封面'],['task','任务'],['object','设备']].map(([key,label]) =>
        '<label><input type="checkbox" data-list="' + key + '" data-group-id="' + group.id + '" value="' + item.id + '"' +
        (group[key].includes(item.id) ? ' checked' : '') + '>' + label + '</label>').join('') +
      button('移除','remove-image',{value:item.id,className:'plain remove-image',disabled:group.images.length===1}) +
      '</div>').join('') + '</div></details></section>';
}

function editorPanel() {
  if (showResponses) return resultPanel();
  const question = draft.questions[editorStep];
  const path = 'questions.' + editorStep + '.';
  const controls = [
    '<section class="setting-block"><h2>项目</h2>' + field('项目名称','title',draft.title) +
      field('答题情境','scenario',draft.scenario,'textarea') + '</section>' + draft.groups.map(editorGroup).join(''),
    '<section class="setting-block"><h2>每张图的理由词条</h2>' +
      field('每行一个选项','tags',draft.tags.join('\n'),'textarea') +
      '<p class="subtle">远程每个子组最多展示 ' + draft.modes.remote.pool + ' 张。面谈每个子组最多展示 ' +
      draft.modes.interview.pool + ' 张。精选名单可到「四组参考」配置。</p></section>',
    '<section class="setting-block"><h2>二维与立体</h2><p class="subtle">两张工作台示意使用同样的任务、颜色和状态。右侧可预览。</p></section>',
    draft.palettes.map((palette,index) => '<section class="setting-block">' +
      field('方案名称','palettes.'+index+'.name',palette.name) + '<div class="field-grid">' +
      [['base','背景'],['surface','面板'],['accent','强调色'],['ink','文字']].map(([key,label]) =>
        field(label,'palettes.'+index+'.'+key,palette[key],'color')).join('') + '</div></section>').join(''),
    '<section class="setting-block"><h2>答卷存储</h2><p class="subtle">试填答卷保存到本机 SQLite，设计师可查看统计并导出。</p></section>'
  ];
  return '<h1>' + editorSteps[editorStep] + '</h1><p class="hint">编辑这一环节的文案与素材。</p>' +
    '<section class="setting-block"><h2>题目设置</h2>' + field('问题标题',path+'title',question.title) +
    field('说明',path+'hint',question.hint,'textarea') + '</section>' + controls[editorStep];
}

function renderEditorPreview() {
  const question = draft.questions[editorStep];
  const mini = () => '<div class="mini-groups">' + draft.groups.map(group => '<figure>' +
    picture(groupCovers(group)[0],draft) + '<figcaption>' + e(group.name) + '</figcaption></figure>').join('') + '</div>';
  const details = [
    mini, () => '<div class="actions" style="margin-top:12px">' + draft.tags.slice(0,4).map(tag =>
      '<span class="pill">' + e(tag) + '</span>').join('') + '</div>',
    () => machine(draft.palettes[0],true), () => renderPalette(null,draft,true),
    () => '<p class="subtle">参考合集、精选图片、图形表达、界面配色</p>'
  ];
  return '<div class="preview-head"><strong>答题页预览</strong><div class="actions">' +
    Object.entries(modeNames).map(([key,label]) =>
      button(label,'preview-mode',{value:key,className:'pill',pressed:key===previewMode})).join('') + '</div></div>' +
    '<div class="preview-body">' + progress(editorStep) + '<h2>' + e(question.title) + '</h2><p class="subtle">' +
    e(question.hint) + '</p>' + details[editorStep]() + '</div><div class="preview-tail">' +
    button('从第一题预览 →','launch',{className:'button primary'}) + '</div>';
}

function selectOptions(items, selected) {
  return items.map(([id,name]) => '<option value="' + e(id) + '"' +
    (id === selected ? ' selected' : '') + '>' + e(name) + '</option>').join('');
}

function projectBar() {
  const links = versionId ? Object.entries(modeNames).flatMap(([key,name]) => {
    const path = '#survey/' + versionId + '/' + key;
    return ['<a class="button" target="_blank" rel="noopener" href="' + path + '">' + name + '</a>',
      '<a class="plain" target="_blank" rel="noopener" href="' + path + '/test">测试' + name + '</a>'];
  }).join('') : '<span class="subtle">生成试填版后可打开答题链接。</span>';
  return '<div class="project-bar"><div class="actions"><label class="inline-field">项目<select id="project-choice">' +
    selectOptions(projects.map(item => [item.id,item.name]),projectId) + '</select></label>' +
    '<details><summary>复制项目</summary><div class="actions"><input id="copy-name" maxlength="100" aria-label="新项目名称" placeholder="新项目名称">' +
    button('复制','copy') + '</div></details>' + (versions.length ?
      '<label class="inline-field">试填版本<select id="version-choice">' +
      selectOptions(versions.map(item => [item.id,'V' + item.number]),versionId) + '</select></label>' : '') +
    '</div><div class="actions participant-links">' + links + '</div></div>';
}

function bars(title, entries, total) {
  return '<section class="setting-block"><h2>' + title + '</h2><div class="stat-bars">' + entries.map(entry =>
    '<div class="stat-bar"><strong>' + e(entry.name) + '</strong><span class="stat-meter" aria-hidden="true"><i style="width:' +
    (total ? entry.count/total*100 : 0) + '%"></i></span><span>' + entry.count + ' / ' + total + ' 人</span></div>'
  ).join('') + '</div></section>';
}

function resultQuery() {
  const query = new URLSearchParams();
  if (modeFilter) query.set('mode',modeFilter);
  if (includeTest) query.set('includeTest','1');
  return query;
}

function resultPanel() {
  const heading = '<h1>答卷与统计</h1><p class="hint">按试填版本查看合集、精选图和配色偏好。</p>';
  if (!versionId) return heading + '<p>请先生成一个试填版本。</p>';
  const url = '/api/surveys/' + versionId + '/export?';
  const query = resultQuery().toString();
  const filters = '<section class="setting-block"><div class="actions"><label class="inline-field">模式<select id="mode-filter">' +
    selectOptions([['','全部模式'], ...Object.entries(modeNames)],modeFilter) + '</select></label>' +
    '<label><input type="checkbox" id="test-filter"' + (includeTest ? ' checked' : '') + '> 包含测试答卷</label>' +
    '<a class="button" href="' + url + query + '">导出 CSV</a><a class="button" href="' + url + query +
    (query ? '&' : '') + 'format=json">导出 JSON</a></div></section>';
  if (!result || result.error || !result.total) return heading + filters + '<p role="status">' +
    (result?.error ? e(result.error) : result ? '暂无有效答卷' : '正在读取答卷…') + '</p>';
  const images = '<section class="setting-block"><h2>精选图表现</h2><p class="subtle">分母为最终精选页呈现该图的已提交人数。可以筛选模式单独比较。</p>' +
    result.images.map(image => '<details class="image-stat"><summary><img loading="lazy" src="' + e(image.src) +
    '" alt=""><span>' + e(image.id) + ' · ' + e(image.group) + '</span><strong>' + image.selected + ' / ' + image.shown +
    ' 人</strong></summary><p class="subtle">有理由 ' + image.withReasons + ' 人，未填理由 ' +
    (image.selected-image.withReasons) + ' 人</p>' +
    image.reasons.map(reason => '<p>' + e(reason.name) + ' · ' + reason.count + ' 人</p>').join('') + '</details>').join('') + '</section>';
  const rows = '<section class="setting-block"><h2>答卷明细</h2>' + result.rows.map(row =>
    '<details><summary>' + e(modeNames[row.mode]) + (row.test ? ' · 测试' : '') + ' · ' + e(row.id) +
    '</summary><p class="subtle">' + e(row.submittedAt) + '　' + e(row.role || '未填写角色') +
    '</p><p>选图 ' + e(row.imageIds.join('、') || '无') + '</p>' +
    row.imageIds.map(id => '<p>' + e(id) + '　' + e((row.reasons[id] ?? []).join('、')) +
      (row.marks[id]?.length ? '　' + row.marks[id].length + ' 个标记' : '') +
      (row.notes[id] ? '　备注 ' + e(row.notes[id]) : '') + '</p>').join('') + '</details>').join('') + '</section>';
  return heading + filters + '<p class="result-total">当前统计 <strong>' + result.total + ' 份</strong></p>' +
    '<div class="stats-grid">' + bars('参考合集',result.groups,result.total) + bars('图形表达',result.graphics,result.total) +
    bars('界面配色',result.palettes,result.total) + '</div>' + images + rows;
}

async function loadResults() {
  const request = ++resultsRequest;
  const id = versionId;
  result = undefined;
  renderEditor();
  if (!id) return;
  try {
    const response = await api('/api/surveys/' + id + '/stats?' + resultQuery());
    if (request === resultsRequest) result = response;
  } catch (error) {
    if (request === resultsRequest) result = {error:error.message};
  }
  if (request === resultsRequest && editing && showResponses) renderEditor();
}

async function openProject(id) {
  const [project, projectVersions] = await Promise.all([
    api('/api/projects/' + id + '/draft'), api('/api/projects/' + id + '/versions')
  ]);
  projectId = project.id;
  draft = project.draft;
  config = draft;
  versions = projectVersions;
  versionId = versions[0]?.id;
  showResponses = false;
  editorStep = 0;
  renderEditor();
}

async function saveDraft() {
  await api('/api/projects/' + projectId + '/draft',json('PUT',draft));
  projects = await api('/api/projects');
}

async function publishSurvey() {
  await saveDraft();
  const version = await api('/api/projects/' + projectId + '/versions',{method:'POST'});
  versions = await api('/api/projects/' + projectId + '/versions');
  versionId = version.id;
  if (showResponses) await loadResults(); else renderEditor();
  notify('V' + version.number + ' 已生成，可打开对应试填链接。');
}

async function start() {
  try {
    ({admin} = await api('/api/session'));
    if (admin && !location.hash.startsWith('#survey/')) {
      projects = await api('/api/projects');
      await openProject(projects[0].id);
    }
    await route();
  } catch (error) {
    app.innerHTML = '<main class="survey-wrap"><h1>无法连接本机服务</h1><p class="hint">' + e(error.message) + '</p></main>';
  }
}

function renderEditor() {
  const nav = editorSteps.map((name,index) =>
    '<button type="button" data-action="edit-step" data-value="' + index + '" aria-current="' +
    (!showResponses && editorStep===index) + '"><span>0' + (index+1) + '</span>' + name + '</button>').join('');
  app.innerHTML = '<div class="author"><aside class="sidebar"><div class="brand"><span class="mark" aria-hidden="true"></span>视觉调研工作台</div>' +
    '<p class="side-label">问卷编辑</p>' + nav + '<p class="side-label">数据</p><button type="button" data-action="responses" aria-current="' +
    showResponses + '"><span>↳</span>答卷与统计</button></aside><div><header class="author-bar"><div><strong data-project-title>' +
    e(draft.title) + '</strong><span class="subtle">本地试点</span></div><div class="actions">' +
    button('保存草稿','save') + button('预览答题','launch') + button('生成试填版','publish',{className:'button primary'}) + '</div></header>' +
    projectBar() + '<main class="workspace' + (showResponses ? ' results-workspace' : '') +
    '"><section class="editor">' + editorPanel() + '</section>' +
    (showResponses ? '' : '<aside class="preview-panel">' + renderEditorPreview() + '</aside>') + '</main></div></div>';
}

async function route() {
  const request = ++routeRequest;
  const [view, second, third, flag] = location.hash.slice(1).split('/');
  const direct = view === 'survey' && /^[a-zA-Z0-9_-]+$/.test(second ?? '') && Object.hasOwn(modeNames,third);
  const nextPreview = admin && view === 'preview' && Object.hasOwn(modeNames,second);
  try {
    if (direct || nextPreview) {
      const nextMode = nextPreview ? second : third;
      const test = flag === 'test';
      const info = direct ? await api('/api/surveys/' + second + '?mode=' + nextMode + (test ? '&test=1' : '')) : null;
      if (request !== routeRequest) return;
      editing = false;
      preview = nextPreview;
      isTest = test;
      surveyInfo = info;
      config = info?.config ?? structuredClone(draft);
      mode = nextMode;
      step = 0;
      answer = newAnswer();
      pending = undefined;
      submitted = false;
      renderSurvey();
    } else if (admin) {
      if (!draft) {
        projects = await api('/api/projects');
        if (request !== routeRequest) return;
        await openProject(projects[0].id);
        if (request !== routeRequest) return;
      }
      editing = true;
      preview = false;
      config = draft;
      renderEditor();
    } else {
      throw new Error('请使用设计师提供的试填链接');
    }
  } catch (error) {
    if (request !== routeRequest) return;
    app.innerHTML = '<main class="survey-wrap"><h1>无法打开调研</h1><p class="hint">' + e(error.message) + '</p></main>';
  }
  window.scrollTo(0,0);
}

function showViewer(group, id = null, mark = false) {
  browsing = {group,id,mark};
  updateViewer();
  viewer.showModal();
}

function updateViewer() {
  const {group,id,mark} = browsing;
  const ids = group?.images.map(item => item.id) ?? [id];
  const index = ids.indexOf(id);
  document.querySelector('#viewer-title').textContent = id ? '参考图 ' + id : group.name;
  if (!id) {
    viewerContent.innerHTML = '<div class="dialog-grid">' + ids.map(imageId =>
      button(picture(imageId,config,true) + '<span>' + imageId + '</span>','detail',{value:imageId})).join('') + '</div>';
    return;
  }
  const dots = mark ? answer.marks[id] ?? [] : [];
  viewerContent.innerHTML = (mark ? '<p class="subtle" style="margin-bottom:8px">在喜欢的位置点一下，每张最多 2 个点。</p>' : '') +
    '<figure class="image-detail' + (mark ? ' marking' : '') + '">' + picture(id) + dots.map((dot,index) =>
      '<span class="image-dot" style="left:' + (dot.x*100) + '%;top:' + (dot.y*100) + '%">' + (index+1) + '</span>').join('') + '</figure>' +
    '<div class="actions dialog-controls">' + (group
      ? button('全部图片','detail',{value:''}) + button('上一张','detail',{value:ids[index-1],disabled:index<1}) +
        '<span class="subtle">' + (index+1) + ' / ' + ids.length + '</span>' +
        button('下一张','detail',{value:ids[index+1],disabled:index>=ids.length-1})
      : mark ? button('撤销最后一个点','undo-point',{disabled:!dots.length}) + button('完成','close-viewer',{className:'button primary'}) : '') + '</div>';
}

function setValue(path,value) {
  const keys = path.split('.');
  const key = keys.pop();
  const parent = keys.reduce((object,part) => object[part],draft);
  parent[key] = path === 'tags' ? [...new Set(value.split(/\r?\n/).map(tag => tag.trim()).filter(Boolean))] : value;
  document.querySelector('[data-project-title]').textContent = draft.title;
  app.querySelector('.preview-panel').innerHTML = renderEditorPreview();
}

function updateList(input) {
  const group = draft.groups.find(group => group.id === input.dataset.groupId);
  const key = input.dataset.list;
  const list = group[key];
  if (input.checked && list.length >= (key === 'cover' ? 3 : 5)) {
    input.checked = false;
    notify('请先取消一个已勾选的图片。');
    return;
  }
  const other = key === 'task' ? 'object' : 'task';
  if (input.checked && key !== 'cover' && group[other].includes(input.value)) {
    input.checked = false;
    notify('同一张图已在另一个精选子组。');
    return;
  }
  group[key] = input.checked ? [...list,input.value] : list.filter(id => id !== input.value);
  input.closest('.setting-block').querySelector('.editor-thumbs').innerHTML = groupCovers(group).map(id => picture(id,draft)).join('');
  app.querySelector('.preview-panel').innerHTML = renderEditorPreview();
}

function removeImage(id) {
  const group = draft.groups.find(group => group.images.some(item => item.id === id));
  if (!group || group.images.length <= 1) return;
  group.images = group.images.filter(item => item.id !== id);
  for (const key of ['cover','task','object']) group[key] = group[key].filter(item => item !== id);
  renderEditor();
  const details = app.querySelector('[data-group-details="' + group.id + '"]');
  if (details) {
    details.open = true;
    details.querySelector('summary').focus({preventScroll:true});
  }
  notify('已从草稿移除 ' + id + '。');
}

async function uploadImages(input) {
  const group = draft.groups.find(group => group.id === input.dataset.upload);
  let added = 0;
  for (const file of input.files) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      const scale = Math.min(1,960 / Math.max(bitmap.width,bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width*scale);
      canvas.height = Math.round(bitmap.height*scale);
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      const image = await new Promise((resolve,reject) => canvas.toBlob(blob =>
        blob ? resolve(blob) : reject(new Error('图片编码失败')),'image/webp',0.8));
      const uploaded = await api('/api/assets',{method:'POST',body:image});
      group.images.push(uploaded);
      added++;
    } catch {
      // An unreadable image should not stop other selected images from importing.
    } finally {
      bitmap?.close();
    }
  }
  if (editing) renderEditor();
  notify(added ? '已添加 ' + added + ' 张图，可将其设为封面或精选。' : '没有读到可用的图片。');
}

function nextStep(offset) {
  step += offset;
  renderSurvey();
  window.scrollTo(0,0);
  app.querySelector('h1')?.focus({preventScroll:true});
}

async function submitAnswer() {
  if (saving || submitted) return;
  const request = routeRequest;
  if (!preview) {
    const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,'0')).join('');
    const response = {mode,answers:structuredClone(answer)};
    const fingerprint = JSON.stringify(response);
    if (pending && pending.fingerprint !== fingerprint) {
      notify('上次提交尚未确认。请恢复原选择后重试，以免重复计数。');
      return;
    }
    pending ??= {fingerprint, body:{...response,submissionKey:key}};
    saving = true;
    renderSurvey();
    try {
      const url = '/api/surveys/' + surveyInfo.id + '/responses' + (isTest ? '?test=1' : '');
      const receipt = await api(url,{...json('POST',pending.body), signal:AbortSignal.timeout(12000)});
      if (routeRequest !== request) return;
      completionId = receipt.id;
    } catch (error) {
      if (routeRequest !== request) return;
      notify('暂未确认保存。保留当前答案，可重试。' + error.message);
      return;
    } finally {
      saving = false;
      if (routeRequest === request) renderSurvey();
    }
  }
  submitted = true;
  renderSurvey();
  window.scrollTo(0,0);
  app.querySelector('h1')?.focus({preventScroll:true});
}

function toggle(values,value,limit) {
  if (values.includes(value)) return values.filter(item => item !== value);
  if (values.length < limit) return [...values,value];
  notify('已达到本题选择上限。');
  return values;
}

const actions = {
  'edit-step': value => { editorStep = Number(value); showResponses = false; renderEditor(); window.scrollTo(0,0); },
  'preview-mode': value => { previewMode = value; app.querySelector('.preview-panel').innerHTML = renderEditorPreview(); },
  responses: () => { showResponses = true; loadResults(); window.scrollTo(0,0); },
  save: async () => { await saveDraft(); notify('草稿已保存到 SQLite。'); renderEditor(); },
  publish: publishSurvey,
  copy: async () => {
    const title = app.querySelector('#copy-name').value.trim();
    const data = await api('/api/projects',json('POST',{from:projectId,title}));
    projects = await api('/api/projects');
    await openProject(data.id);
    notify('已复制为新项目。');
  },
  launch: () => { location.hash = 'preview/' + previewMode; },
  editor: () => { location.hash = 'edit'; },
  'remove-image': removeImage,
  browse: value => showViewer(config.groups.find(group => group.id === value)),
  image: value => showViewer(null,value),
  mark: value => showViewer(null,value,true),
  detail: value => { browsing.id = value || null; updateViewer(); viewer.scrollTop = 0; },
  'close-viewer': () => viewer.close(),
  'undo-point': () => { answer.marks[browsing.id]?.pop(); updateViewer(); },
  'choose-group': value => {
    answer.groups = toggle(answer.groups,value,2);
    answer.noGroup = false;
    reconcileImages();
    renderSurvey();
  },
  'choose-image': value => {
    answer.skipImages = false;
    answer.images = toggle(answer.images,value,currentLimit());
    reconcileImages();
    renderSurvey();
  },
  reason: value => {
    const split = value.indexOf('|');
    const id = value.slice(0,split);
    const tag = value.slice(split+1);
    answer.reasons[id] = toggle(answer.reasons[id] ?? [],tag,2);
    renderSurvey();
  },
  graphic: value => { answer.graphic = value; renderSurvey(); },
  color: value => { answer.palette = value; renderSurvey(); },
  role: value => { answer.role = answer.role === value ? '' : value; renderSurvey(); },
  skip: () => {
    if (step === 0) {
      answer.noGroup = !answer.noGroup;
      answer.groups = [];
      reconcileImages();
      renderSurvey();
    } else if (step === 1) {
      answer.skipImages = true;
      answer.images = [];
      reconcileImages();
      nextStep(1);
    } else if (step === 2) {
      answer.graphic = 'skip';
      nextStep(1);
    } else if (step === 3) {
      answer.palette = 'skip';
      nextStep(1);
    }
  },
  back: () => nextStep(-1),
  next: () => step === 4 ? submitAnswer() : nextStep(1),
  restart: route
};

document.addEventListener('click',event => {
  const target = event.target.closest('[data-action]');
  if (target && !target.disabled) {
    const {action,value} = target.dataset;
    if (['save','publish','copy'].includes(action)) target.disabled = true;
    try {
      Promise.resolve(actions[action]?.(value)).catch(error => notify(error.message)).finally(() => {
        if (['save','publish','copy'].includes(action) && target.isConnected) target.disabled = false;
      });
      if (!viewer.open && !target.isConnected && !['save','next','back','skip','restart'].includes(action)) focusAfterRender(action,value);
    } catch (error) { notify(error.message); }
    return;
  }
  if (browsing?.mark && event.target.matches('.image-detail img')) {
    const list = answer.marks[browsing.id] ??= [];
    if (list.length >= 2) return;
    const rect = event.target.getBoundingClientRect();
    list.push({x:(event.clientX - rect.left)/rect.width,y:(event.clientY - rect.top)/rect.height});
    updateViewer();
  }
});

document.addEventListener('input',event => {
  const target = event.target;
  if (target.dataset.field) setValue(target.dataset.field,target.value);
  if (target.dataset.note) answer.notes[target.dataset.note] = target.value;
});

document.addEventListener('change',event => {
  const target = event.target;
  if (target.dataset.list) updateList(target);
  if (target.dataset.upload) uploadImages(target);
  if (target.id === 'project-choice') openProject(target.value).catch(error => notify(error.message));
  if (target.id === 'version-choice') {
    versionId = target.value;
    if (showResponses) loadResults(); else renderEditor();
  }
  if (target.id === 'mode-filter' || target.id === 'test-filter') {
    if (target.id === 'mode-filter') modeFilter = target.value;
    else includeTest = target.checked;
    loadResults();
  }
});

viewer.addEventListener('close',() => {
  if (browsing?.mark) {
    const id = browsing.id;
    renderSurvey();
    focusAfterRender('mark',id);
  }
  browsing = null;
});
window.addEventListener('hashchange',route);
start();
