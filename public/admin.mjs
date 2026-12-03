// 后台系统：答卷统计、全量数据总表、试填版本与前台链接，以及不写库的设计师预览。
// 题目与素材不再通过后台编辑，题库统一由 scripts/sync-question-bank.mjs 维护。
import {api, json, e, button, notify, selectOptions, modeNames, bindClicks} from '/shared.mjs';
import {createSurvey} from '/survey.mjs';
import {createDataTable} from '/data-table.mjs';
import {createAnalysis} from '/analysis.mjs';
import {dateRangeError} from '/date-range.mjs';
import {officialRelease,versionLabel,defaultVersion} from '/release.mjs';

export function initAdmin({app}) {
  let draft, projects = [], projectId, versions = [], versionId;
  let view = 'data';                 // data | responses | analysis | preview
  let previewMode = 'remote';
  let modeFilter = '', includeTest = false, result;
  const dateRange = {from:'',to:''};
  let resultsRequest = 0;
  let previewConfig = null;
  let surveyEngine = null;
  const redraw = () => { if (view !== 'preview') renderAdmin(); };
  const dataTable = createDataTable({render:redraw});
  const analysis = createAnalysis({render:redraw});

  function projectBar() {
    const links = versionId ? Object.entries(modeNames).flatMap(([key,name]) => {
      const path = '/s/' + versionId + '/' + key;
      return ['<a class="button" target="_blank" rel="noopener" href="' + path + '">' +
        (versionId===officialRelease.id?'正式问卷 · ':'')+name+'</a>',
        ...(versionId===officialRelease.id?[]:['<a class="plain" target="_blank" rel="noopener" href="' + path + '/test">测试' + name + '</a>'])];
    }).join('') : '<span class="subtle">生成试填版后可打开答题链接。</span>';
    return '<div class="project-bar"><div class="actions"><label class="inline-field">项目<select id="project-choice">' +
      selectOptions(projects.map(item => [item.id,item.name]),projectId) + '</select></label>' +
      '<details><summary>复制项目</summary><div class="actions"><input id="copy-name" maxlength="100" aria-label="新项目名称" placeholder="新项目名称">' +
      button('复制','copy') + '</div></details>' + (versions.length ?
        '<label class="inline-field">问卷版本<select id="version-choice">' +
        selectOptions(versions.map(item => [item.id,versionLabel(item)]),versionId) + '</select></label>' : '') +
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
    if (dateRange.from) query.set('from',dateRange.from);
    if (dateRange.to) query.set('to',dateRange.to);
    return query;
  }

  function resultPanel() {
    const heading = '<h1>答卷与统计</h1><p class="hint">按试填版本查看合集、精选图和配色偏好。逐字段核对请到「数据总表」。</p>';
    if (!versionId) return heading + '<p>请先生成一个试填版本。</p>';
    const url = '/api/surveys/' + versionId + '/export?';
    const query = resultQuery().toString();
    const filters = '<section class="setting-block"><div class="actions"><label class="inline-field">模式<select id="mode-filter">' +
      selectOptions([['','全部模式'], ...Object.entries(modeNames)],modeFilter) + '</select></label>' +
      '<label class="inline-field">提交开始日期<input type="date" id="results-from" value="'+e(dateRange.from)+'"></label>'+
      '<label class="inline-field">提交结束日期<input type="date" id="results-to" value="'+e(dateRange.to)+'"></label>'+
      '<label><input type="checkbox" id="test-filter"' + (includeTest ? ' checked' : '') + '> 包含测试答卷</label>' +
      button('清除时间','results-clear-dates')+
      '<a class="button" href="' + url + query + '">导出 CSV</a><a class="button" href="' + url + query +
      (query ? '&' : '') + 'format=json">导出 JSON</a></div><p class="subtle">按北京时间筛选提交日期，包含结束日期当天。</p></section>';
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

  function renderAdmin() {
    const nav = '<p class="side-label">数据</p>' +
      '<button type="button" data-action="responses" aria-current="' + (view === 'responses') + '"><span>↳</span>答卷与统计</button>' +
      '<button type="button" data-action="data" aria-current="' + (view === 'data') + '"><span>↳</span>数据总表</button>' +
      '<button type="button" data-action="analysis" aria-current="' + (view === 'analysis') + '"><span>↳</span>题目分析</button>' +
      '<p class="side-label">答题</p>' +
      '<button type="button" data-action="launch"><span>↳</span>预览答题</button>';
    app.innerHTML = '<div class="author"><aside class="sidebar"><div class="brand"><span class="mark" aria-hidden="true"></span>视觉调研工作台</div>' +
      nav + '</aside><div><header class="author-bar"><div><strong data-project-title>' +
      e(draft?.title ?? '视觉方向调研') + '</strong><span class="subtle">后台管理</span></div><div class="actions">' +
      button('生成试填版','publish',{className:'button primary'}) +
      '</div></header>' + projectBar() + '<main class="workspace results-workspace"><section class="editor">' +
      (view === 'responses' ? resultPanel() : view === 'analysis' ? analysis.panel() : dataTable.panel()) +
      '</section></main></div></div>';
  }

  async function loadResults() {
    const request = ++resultsRequest;
    const id = versionId;
    result = undefined;
    renderAdmin();
    if (!id) return;
    const rangeError = dateRangeError(dateRange);
    if (rangeError) {result={error:rangeError};renderAdmin();return;}
    try {
      const response = await api('/api/surveys/' + id + '/stats?' + resultQuery());
      if (request === resultsRequest) result = response;
    } catch (error) {
      if (request === resultsRequest) result = {error:error.message};
    }
    if (request === resultsRequest && view === 'responses') renderAdmin();
  }

  async function openProject(id) {
    const [project, projectVersions] = await Promise.all([
      api('/api/projects/' + id + '/draft'), api('/api/projects/' + id + '/versions')
    ]);
    projectId = project.id;
    draft = project.draft;
    versions = projectVersions;
    versionId = defaultVersion(versions) || versions[0]?.id;
    renderAdmin();
  }

  async function publishSurvey() {
    const version = await api('/api/projects/' + projectId + '/versions',{method:'POST'});
    versions = await api('/api/projects/' + projectId + '/versions');
    versionId = version.id;
    if (view === 'responses') await loadResults(); else renderAdmin();
    notify('V' + version.number + ' 已生成，可打开对应试填链接。');
  }

  function setView(next,hash) {
    view = next;
    if (hash) history.replaceState(null,'',hash);
    renderAdmin();
    window.scrollTo(0,0);
  }

  const baseActions = {
    'results-clear-dates': () => {dateRange.from='';dateRange.to='';loadResults();},
    responses: () => { setView('responses','#responses'); loadResults(); },
    data: () => {
      setView('data','#data');
      if (!dataTable.isLoaded()) dataTable.load();
    },
    analysis: () => {
      setView('analysis','#analysis');
      if (!analysis.isLoaded()) analysis.load();
    },
    publish: publishSurvey,
    copy: async () => {
      const title = app.querySelector('#copy-name').value.trim();
      const data = await api('/api/projects',json('POST',{from:projectId,title}));
      projects = await api('/api/projects');
      await openProject(data.id);
      notify('已复制为新项目。');
    },
    launch: () => { location.hash = 'preview/' + previewMode; }
  };

  bindClicks({app, viewer:{open:false},
    getActions:() => ({...baseActions,
      ...(view === 'preview' ? surveyEngine?.actions ?? {} : {}),...dataTable.actions,...analysis.actions})});

  document.addEventListener('input',event => {
    if (view === 'preview') surveyEngine?.handleInput(event);
    dataTable.handleInput(event);
  });

  document.addEventListener('change',event => {
    const target = event.target;
    if (target.id === 'project-choice') openProject(target.value).catch(error => notify(error.message));
    if (target.id === 'version-choice') {
      versionId = target.value;
      if (view === 'responses') loadResults(); else renderAdmin();
    }
    if (target.id === 'mode-filter' || target.id === 'test-filter') {
      if (target.id === 'mode-filter') modeFilter = target.value;
      else includeTest = target.checked;
      loadResults();
    }
    if (target.id === 'results-from' || target.id === 'results-to') {
      dateRange[target.id === 'results-from' ? 'from' : 'to'] = target.value;
      loadResults();
    }
    dataTable.handleChange(event);
    analysis.handleChange(event);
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
        surveyInfo:{id:versionId}, onExit:() => { location.hash = '#data'; }});
      surveyEngine.render();
      return;
    }
    surveyEngine = null;
    previewConfig = null;
    view = name === 'responses' ? 'responses' : name === 'analysis' ? 'analysis' : 'data';
    renderAdmin();
    if (view === 'responses') loadResults();
    else if (view === 'analysis') { if (!analysis.isLoaded()) await analysis.load(); }
    else if (!dataTable.isLoaded()) await dataTable.load();
    window.scrollTo(0,0);
  }

  window.addEventListener('hashchange',route);

  async function start() {
    try {
      const session = await api('/api/session');
      if (!session.admin) throw new Error('后台管理请在运行服务的电脑上使用 localhost 打开');
      projects = await api('/api/projects');
      await openProject(projects[0].id);
      await route();
    } catch (error) {
      app.innerHTML = '<main class="survey-wrap"><h1>无法打开后台</h1><p class="hint">' + e(error.message) + '</p></main>';
    }
  }

  start();
}
