// 后台系统：问卷编辑、发布、统计、全量数据总表，以及不写库的设计师预览。
import {api, json, e, button, notify, machine, progress, groupCovers, picture, selectOptions,
  modeNames, editorSteps, renderPalette, createViewer, viewerActions, bindClicks} from '/shared.mjs';
import {createSurvey} from '/survey.mjs';
import {createDataTable} from '/data-table.mjs';

export function initAdmin({app, viewer, viewerContent}) {
  let draft, projects = [], projectId, versions = [], versionId, admin = false;
  let view = 'edit';                 // edit | responses | data | preview
  let editorStep = 0, previewMode = 'remote';
  let modeFilter = '', includeTest = false, result;
  let resultsRequest = 0;
  let previewConfig = null;
  let surveyEngine = null;
  const dataTable = createDataTable({render:() => renderEditor()});
  const currentConfig = () => view === 'preview' ? previewConfig : draft;
  const viewerApi = createViewer({viewer, viewerContent, getConfig:currentConfig,
    getAnswer:() => surveyEngine?.getAnswer() ?? {marks:{}},
    onMarkDone:() => surveyEngine?.render()});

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
    if (view === 'responses') return resultPanel();
    if (view === 'data') return dataTable.panel();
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
      '<section class="setting-block"><h2>答卷存储</h2><p class="subtle">试填答卷保存到本机 SQLite，' +
        '可在「数据总表」逐字段核对，或导出 CSV。</p></section>'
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

  function projectBar() {
    const links = versionId ? Object.entries(modeNames).flatMap(([key,name]) => {
      const path = '/s/' + versionId + '/' + key;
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
    const heading = '<h1>答卷与统计</h1><p class="hint">按试填版本查看合集、精选图和配色偏好。逐字段核对请到「数据总表」。</p>';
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
    const images = '<section class="setting-block"><h2>精选图表现</h2><p class="subtle">分母为最终精选页呈现该图的已提交人数。</p>' +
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

  function renderEditor() {
    const nav = editorSteps.map((name,index) =>
      '<button type="button" data-action="edit-step" data-value="' + index + '" aria-current="' +
      (view === 'edit' && editorStep===index) + '"><span>0' + (index+1) + '</span>' + name + '</button>').join('');
    const wide = view === 'responses' || view === 'data';
    app.innerHTML = '<div class="author"><aside class="sidebar"><div class="brand"><span class="mark" aria-hidden="true"></span>视觉调研工作台</div>' +
      '<p class="side-label">问卷编辑</p>' + nav + '<p class="side-label">数据</p>' +
      '<button type="button" data-action="responses" aria-current="' + (view === 'responses') + '"><span>↳</span>答卷与统计</button>' +
      '<button type="button" data-action="data" aria-current="' + (view === 'data') + '"><span>↳</span>数据总表</button>' +
      '</aside><div><header class="author-bar"><div><strong data-project-title>' +
      e(draft.title) + '</strong><span class="subtle">后台管理</span></div><div class="actions">' +
      button('保存草稿','save') + button('预览答题','launch') + button('生成试填版','publish',{className:'button primary'}) +
      '</div></header>' + projectBar() + '<main class="workspace' + (wide ? ' results-workspace' : '') +
      '"><section class="editor">' + editorPanel() + '</section>' +
      (wide ? '' : '<aside class="preview-panel">' + renderEditorPreview() + '</aside>') + '</main></div></div>';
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
    if (request === resultsRequest && view === 'responses') renderEditor();
  }

  async function openProject(id) {
    const [project, projectVersions] = await Promise.all([
      api('/api/projects/' + id + '/draft'), api('/api/projects/' + id + '/versions')
    ]);
    projectId = project.id;
    draft = project.draft;
    versions = projectVersions;
    versionId = versions[0]?.id;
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
    if (view === 'responses') await loadResults(); else renderEditor();
    notify('V' + version.number + ' 已生成，可打开对应试填链接。');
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
    if (view === 'edit') renderEditor();
    notify(added ? '已添加 ' + added + ' 张图，可将其设为封面或精选。' : '没有读到可用的图片。');
  }

  function setView(next,hash) {
    view = next;
    if (hash) history.replaceState(null,'',hash);
    renderEditor();
    window.scrollTo(0,0);
  }

  const baseActions = {
    'edit-step': value => { editorStep = Number(value); setView('edit','#edit'); },
    'preview-mode': value => { previewMode = value; app.querySelector('.preview-panel').innerHTML = renderEditorPreview(); },
    responses: () => { setView('responses','#responses'); loadResults(); },
    data: () => {
      setView('data','#data');
      if (!dataTable.isLoaded()) dataTable.load();
    },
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
    'remove-image': removeImage
  };

  bindClicks({app, viewer,
    getActions:() => ({...viewerActions(viewerApi,currentConfig),...baseActions,
      ...(view === 'preview' ? surveyEngine.actions : {}),...dataTable.actions}),
    onCanvasClick:event => viewerApi.handleCanvasClick(event)});

  document.addEventListener('input',event => {
    if (event.target.dataset.field) setValue(event.target.dataset.field,event.target.value);
    if (view === 'preview') surveyEngine?.handleInput(event);
    dataTable.handleInput(event);
  });

  document.addEventListener('change',event => {
    const target = event.target;
    if (target.dataset.list) updateList(target);
    if (target.dataset.upload) uploadImages(target);
    if (target.id === 'project-choice') openProject(target.value).catch(error => notify(error.message));
    if (target.id === 'version-choice') {
      versionId = target.value;
      if (view === 'responses') loadResults(); else renderEditor();
    }
    if (target.id === 'mode-filter' || target.id === 'test-filter') {
      if (target.id === 'mode-filter') modeFilter = target.value;
      else includeTest = target.checked;
      loadResults();
    }
    dataTable.handleChange(event);
  });

  async function route() {
    const [name,second,third,flag] = location.hash.slice(1).split('/');
    // 旧版 #survey/{id}/{mode} 链接继续自动迁移到独立前台路由。
    if (name === 'survey' && /^[A-Za-z0-9_-]+$/.test(second ?? '') && Object.hasOwn(modeNames,third)) {
      location.replace('/s/' + second + '/' + third + (flag === 'test' ? '/test' : ''));
      return;
    }
    if (name === 'preview' && Object.hasOwn(modeNames,second)) {
      view = 'preview';
      previewMode = second;
      previewConfig = structuredClone(draft);
      surveyEngine = createSurvey({app, config:previewConfig, mode:previewMode, preview:true, front:false,
        surveyInfo:{id:versionId}, onExit:() => { location.hash = '#edit'; }});
      surveyEngine.render();
      return;
    }
    surveyEngine = null;
    previewConfig = null;
    if (name === 'data' || location.pathname === '/admin/data') {
      view = 'data';
      renderEditor();
      if (!dataTable.isLoaded()) await dataTable.load();
      return;
    }
    view = name === 'responses' ? 'responses' : 'edit';
    renderEditor();
    if (view === 'responses') loadResults();
    window.scrollTo(0,0);
  }

  window.addEventListener('hashchange',route);

  async function start() {
    try {
      ({admin} = await api('/api/session'));
      if (!admin) throw new Error('后台管理请在运行服务的电脑上使用 localhost 打开');
      projects = await api('/api/projects');
      await openProject(projects[0].id);
      await route();
    } catch (error) {
      app.innerHTML = '<main class="survey-wrap"><h1>无法打开后台</h1><p class="hint">' + e(error.message) + '</p></main>';
    }
  }

  start();
}
