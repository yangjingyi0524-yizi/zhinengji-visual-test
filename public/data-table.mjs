// 后台「数据总表」：把 SQLite 中的全部答卷按原始字段铺成一张可筛选、可导出的表格。
// 列由 answers_json 的键自动生成，后续新增字段无需改前端。
import {api, e, button, selectOptions, modeNames, notify} from '/shared.mjs';
import {dateRangeError,inSubmissionRange} from '/date-range.mjs';
import {defaultVersion,versionLabel,personOptions} from '/release.mjs';
import {personalAnswer} from '/personal-answer.mjs';

const PREFERRED = ['id','projectName','versionNo','versionId','projectId','mode','test','submitterName','submittedAt',
  'submissionKey','role','groupIds','noGroupPreference','shownImageIds','shownPools','imageIds',
  'skippedImages','reasons','marks','notes','graphic','palette','flowRejectionReason','flowRejectionReasonH5','flowFactorsQ4','flowFactorsQ8','styleGroups','flow'];
const LABELS = {
  id:'答卷编号', projectName:'项目', versionNo:'版本', versionId:'版本 ID', projectId:'项目 ID',
  mode:'模式', test:'演练',
  submitterName:'提交者', submittedAt:'提交时间', submissionKey:'提交键', role:'角色',
  groupIds:'选组', noGroupPreference:'无组偏好', shownImageIds:'呈现图', shownPools:'候选池',
  imageIds:'选图', skippedImages:'跳过选图', reasons:'理由', marks:'点位', notes:'备注',
  graphic:'图形表达', palette:'界面配色', flowRejectionReason:'第10题(HMI)不接受原因',
  flowRejectionReasonH5:'第11题(H5)不接受原因',
  flowFactorsQ4:'第4题关键要素', flowFactorsQ8:'第8题关键要素',
  styleGroups:'前三题选组', flow:'十一题测试答案'
};

function display(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (Array.isArray(value)) return value.length ? value.map(item =>
    item && typeof item === 'object' ? JSON.stringify(item) : String(item)).join('、') : '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function createDataTable({render}) {
  let snapshot;
  let error = '';
  const filters = {version:'', mode:'', includeTest:false, query:'',from:'',to:'',person:''};
  let defaultsApplied=false;

  function columns() {
    const keys = [...PREFERRED];
    for (const row of snapshot?.responses ?? []) {
      for (const key of Object.keys(row)) {
        if (key !== 'raw' && !keys.includes(key)) keys.push(key);
      }
    }
    return keys;
  }

  function rows() {
    const query = filters.query.trim().toLowerCase();
    return (snapshot?.responses ?? []).filter(row => {
      if (filters.version && row.versionId !== filters.version) return false;
      if (filters.mode && row.mode !== filters.mode) return false;
      if (!filters.includeTest && row.test) return false;
      if (filters.person && row.submitterName !== filters.person) return false;
      if (filters.query && !JSON.stringify(row).toLowerCase().includes(query)) return false;
      if (!inSubmissionRange(row.submittedAt,filters)) return false;
      return true;
    });
  }

  async function load() {
    try {
      snapshot = await api('/api/admin/data?includeTest=' + (filters.includeTest ? '1' : '0'));
      if (!defaultsApplied) {filters.version=defaultVersion(snapshot.versions);defaultsApplied=true;}
      error = '';
    } catch (cause) {
      error = cause.message;
    }
    render();
  }

  function bodyHtml(list, keys) {
    return list.map(row => '<tr>' + keys.map(key => '<td>' + e(display(row[key])) + '</td>').join('') +
      '<td><details><summary>查看</summary><pre class="data-raw">' +
      e(JSON.stringify(JSON.parse(row.raw ?? '{}'),null,2)) + '</pre></details></td></tr>').join('');
  }

  function refreshRows() {
    const body = document.querySelector('#data-table-body');
    if (body) body.innerHTML = bodyHtml(rows(),columns());
    const count = document.querySelector('#data-count');
    if (count) count.textContent = '当前显示 ' + rows().length + ' / ' + (snapshot?.total ?? 0) + ' 行';
    const stats = document.querySelector('#data-summary');
    if (stats) stats.innerHTML = cards();
    const personal=document.querySelector('#personal-answers');
    if (personal) personal.innerHTML=filters.person ? rows().map(personalAnswer).join('') : '';
  }

  function cards() {
    const list = rows();
    const items = [
      ['筛选答卷',list.length],['有效答卷',list.filter(row=>!row.test).length],['演练答卷',list.filter(row=>row.test).length],
      ['项目',new Set(list.map(row=>row.projectId)).size],['试填版本',new Set(list.map(row=>row.versionId)).size]
    ];
    return '<div class="data-cards">' + items.map(([label,value]) =>
      '<div class="data-card"><span>' + label + '</span><strong>' + value + '</strong></div>').join('') + '</div>';
  }

  function versionOptions() {
    const names = new Map(snapshot.projects.map(item => [item.id,item.name]));
    return [['','全部版本'], ...snapshot.versions.map(item =>
      [item.id,versionLabel(item) + ' · ' + (names.get(item.projectId) ?? item.projectId) + ' · ' + item.id.slice(0,8)])];
  }

  function panel() {
    const heading = '<h1>数据总表</h1><p class="hint">默认查看12月3日正式发布版的有效答卷。选择答题人可阅读个人答案；历史与演练记录可通过筛选查看。</p>';
    if (error) return heading + '<p role="status" class="data-error">' + e(error) + '</p>';
    if (!snapshot) return heading + '<p role="status">正在读取数据库…</p>';
    const keys = columns();
    const list = rows();
    const filtersHtml = '<div class="data-filters">' +
      '<label class="inline-field">版本<select id="data-version">' + selectOptions(versionOptions(),filters.version) + '</select></label>' +
      '<label class="inline-field">模式<select id="data-mode">' +
      selectOptions([['','全部模式'], ...Object.entries(modeNames)],filters.mode) + '</select></label>' +
      '<label class="inline-field">答题人<select id="data-person">'+selectOptions(personOptions(snapshot.responses.filter(row=>(!filters.version||row.versionId===filters.version)&&(filters.includeTest||!row.test))),filters.person)+'</select></label>'+
      '<label class="inline-field">提交开始日期<input type="date" id="data-from" value="'+e(filters.from)+'"></label>'+
      '<label class="inline-field">提交结束日期<input type="date" id="data-to" value="'+e(filters.to)+'"></label>'+
      '<label><input type="checkbox" id="data-test"' + (filters.includeTest ? ' checked' : '') + '> 包含演练答卷</label>' +
      '<label class="inline-field">搜索<input id="data-query" type="search" placeholder="姓名 / 图片 / 任意字段" value="' +
      e(filters.query) + '"></label>' + button('清除时间','data-clear-dates')+button('刷新','refresh') + button('导出当前 CSV','export-data') + '</div><p class="subtle">按北京时间筛选提交日期，包含结束日期当天。</p>';
    const table = '<div class="data-table-wrap"><table class="data-table"><thead><tr>' +
      keys.map(key => '<th>' + e(LABELS[key] ?? key) + '</th>').join('') + '<th>原始 JSON</th></tr></thead>' +
      '<tbody id="data-table-body">' + bodyHtml(list,keys) + '</tbody></table></div>';
    const versions = '<section class="setting-block"><h2>项目与版本</h2><div class="data-table-wrap">' +
      '<table class="data-table compact"><thead><tr><th>项目</th><th>版本</th><th>发布时间</th><th>答卷数</th></tr></thead><tbody>' +
      snapshot.versions.map(item => '<tr><td>' + e(snapshot.projects.find(p => p.id === item.projectId)?.name ?? item.projectId) +
        '</td><td>V' + item.number + '</td><td>' + e(item.createdAt) + '</td><td>' +
      list.filter(row => row.versionId === item.id).length + '</td></tr>').join('') +
      '</tbody></table></div></section>';
    const rangeError = dateRangeError(filters);
    return heading + '<section class="setting-block"><div id="data-summary">' + cards() + '</div>'+filtersHtml +
      '<div id="personal-answers">'+(filters.person ? list.map(personalAnswer).join('') : '')+'</div>'+
      (rangeError?'<p role="alert" class="data-error">'+e(rangeError)+'</p>':'')+
      '<p class="subtle" id="data-count">当前显示 ' + list.length + ' / ' + snapshot.total + ' 行</p>' +
      '<p class="subtle">读取时间 ' + e(snapshot.generatedAt) + ' · 共 ' + keys.length + ' 个字段（随数据结构自动扩展）</p>' +
      table + '</section>' + versions;
  }

  function exportCsv() {
    if (!snapshot) return;
    const rangeError = dateRangeError(filters);
    if (rangeError) return notify(rangeError);
    const keys = columns();
    const cell = value => {
      const text = typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value);
      const safe = /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
      return '"' + safe.replaceAll('"','""') + '"';
    };
    const csv = '\uFEFF' + [keys.map(cell).join(','),
      ...rows().map(row => keys.map(key => cell(row[key])).join(','))].join('\r\n') + '\r\n';
    const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'survey-data-' + new Date().toISOString().slice(0,10) + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
    notify('已导出 ' + rows().length + ' 行数据。');
  }

  function handleInput(event) {
    if (event.target.id === 'data-query') {
      filters.query = event.target.value;
      refreshRows();
    }
  }

  function handleChange(event) {
    const target = event.target;
    if (target.id === 'data-version') { filters.version = target.value;filters.person=''; render(); }
    else if (target.id === 'data-mode') { filters.mode = target.value; render(); }
    else if (target.id === 'data-person') { filters.person=target.value;render(); }
    else if (target.id === 'data-test') { filters.includeTest = target.checked;filters.person=''; load(); }
    else if (target.id === 'data-from' || target.id === 'data-to') {
      filters[target.id === 'data-from' ? 'from' : 'to'] = target.value;
      render();
    }
  }

  return {panel, load, handleInput, handleChange, isLoaded:() => Boolean(snapshot),
    actions:{refresh:load, 'export-data':exportCsv,'data-clear-dates':() => {filters.from='';filters.to='';render();}}};
}
