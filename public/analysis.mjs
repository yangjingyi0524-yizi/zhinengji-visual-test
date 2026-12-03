// 后台「题目分析」：从 /api/admin/data 的全量答卷按题聚合，
// 用零依赖的 SVG 饼图 / 条形图展示每题分布与图片喜好率。
import {api, e, button, selectOptions, modeNames} from '/shared.mjs';
import {dateRangeError,inSubmissionRange} from '/date-range.mjs';
import {defaultVersion,versionLabel,personOptions} from '/release.mjs';
import {controlImages,monitoringImages,rejectionImages,tendencyAxes,controlFactors,monitoringFactors,
  rejectionReasonTags,rejectionOtherTag,visualFactorGroups,visualFactorsUnsureLabel,
  rejectionScenes,rejectionImagesForScene,rejectionAnswer,flowQuestionCount,rejectionLimit} from '/flow-rules.mjs';

const BLUE = '#2f64f7';
const PALETTE = ['#2f64f7','#7aa2fa','#f5a524','#e2606a','#41b3a3','#9b7bf0','#5c6bc0','#ff8a65'];
const pct = (value,total) => total ? Math.round(value/total*100) : 0;
const rate = (value,total) => total ? (value/total*100).toFixed(1) : '0.0';

function pie(items,{size = 132,empty = '暂无数据'} = {}) {
  const total = items.reduce((sum,item) => sum+item.value,0);
  if (!total) return '<p class="subtle">'+empty+'</p>';
  const cx = size/2, cy = size/2, radius = size/2-4;
  const active = items.filter(item => item.value>0);
  // 单一选项占 100% 时圆弧首尾重合，SVG 规范会跳过整段弧；改用整圆绘制。
  let paths;
  if (active.length === 1) {
    paths = '<circle cx="'+cx+'" cy="'+cy+'" r="'+radius+'" fill="'+active[0].color+'"></circle>';
  } else {
    let angle = -Math.PI/2;
    paths = active.map(item => {
      const sweep = item.value/total*Math.PI*2;
      const start = angle, end = angle+sweep;
      angle = end;
      const x1 = (cx+radius*Math.cos(start)).toFixed(2), y1 = (cy+radius*Math.sin(start)).toFixed(2);
      const x2 = (cx+radius*Math.cos(end)).toFixed(2), y2 = (cy+radius*Math.sin(end)).toFixed(2);
      return '<path d="M '+cx+' '+cy+' L '+x1+' '+y1+' A '+radius+' '+radius+' 0 '+
        (sweep>Math.PI?1:0)+' 1 '+x2+' '+y2+' Z" fill="'+item.color+'"></path>';
    }).join('');
  }
  const legend = items.map(item => '<li><i style="background:'+item.color+'"></i>'+e(item.label)+
    '<strong>'+item.value+' 人 · '+pct(item.value,total)+'%</strong></li>').join('');
  return '<div class="chart-pie-wrap"><svg class="chart-pie" viewBox="0 0 '+size+' '+size+
    '" role="img" aria-label="选项占比饼图">'+paths+'<circle cx="'+cx+'" cy="'+cy+'" r="'+
    (radius*0.55).toFixed(2)+'" fill="#fff"></circle></svg><ul class="chart-legend">'+legend+'</ul></div>';
}

function bars(items,{max,unit = '人',showRate = true,total = 0,color = BLUE,empty = '暂无数据'} = {}) {
  if (!items.length) return '<p class="subtle">'+empty+'</p>';
  const ceiling = max ?? Math.max(1,...items.map(item => item.value));
  return '<div class="chart-bars">'+items.map(item =>
    '<div class="chart-row">'+(item.src ? '<img class="chart-thumb" loading="lazy" src="'+e(item.src)+
      '" alt="'+e(item.label)+'">' : '')+
      '<span class="chart-label" title="'+e(item.label)+'">'+e(item.label)+'</span>'+
      '<span class="chart-track"><i style="width:'+Math.max(0,item.value/ceiling*100).toFixed(1)+
        '%;background:'+(item.color ?? color)+'"></i></span>'+
      '<span class="chart-value">'+item.value+' '+unit+(showRate&&total ? ' · '+rate(item.value,total)+'%' : '')+'</span></div>'
  ).join('')+'</div>';
}

function axisBars(items) {
  return '<div class="chart-axes">'+items.map(item =>
    '<div class="chart-axis"><span class="chart-axis-name">'+e(item.name)+'</span>'+
    '<span class="chart-axis-left">'+e(item.left)+'</span>'+
    '<span class="chart-axis-track"><i style="left:'+item.value+'%"></i></span>'+
    '<span class="chart-axis-right">'+e(item.right)+'</span>'+
    '<strong>'+item.value+'</strong></div>').join('')+'</div>';
}

function card(title,subtitle,body,note = '') {
  return '<section class="analysis-card"><header><h2>'+e(title)+'</h2><p>'+e(subtitle)+'</p></header>'+
    body+(note ? '<p class="subtle">'+e(note)+'</p>' : '')+'</section>';
}
function subBlock(title,body) {
  return '<div class="analysis-sub"><h3>'+e(title)+'</h3>'+body+'</div>';
}

function countBy(rows,pick,allowed) {
  const counts = new Map(allowed.map(key => [key,0]));
  for (const row of rows) for (const value of pick(row) ?? []) {
    if (counts.has(value)) counts.set(value,counts.get(value)+1);
  }
  return [...counts].map(([key,value]) => ({label:key,value})).sort((a,b) => b.value-a.value);
}

export function createAnalysis({render}) {
  let snapshot;
  let error = '';
  const filters = {version:'',mode:'',includeTest:false,from:'',to:'',person:''};
  let defaultsApplied=false;

  function rows() {
    return (snapshot?.responses ?? []).filter(row =>
      (!filters.version || row.versionId === filters.version) &&
      (!filters.mode || row.mode === filters.mode) &&
      (!filters.person || row.submitterName === filters.person) &&
      (filters.includeTest || !row.test) && inSubmissionRange(row.submittedAt,filters));
  }

  async function load() {
    try {
      snapshot = await api('/api/admin/data?includeTest=1'); error = '';
      if (!defaultsApplied) {filters.version=defaultVersion(snapshot.versions);defaultsApplied=true;}
    }
    catch (cause) { error = cause.message; }
    render();
  }

  function versionOptions() {
    const names = new Map((snapshot?.projects ?? []).map(item => [item.id,item.name]));
    return [['','全部版本'],...(snapshot?.versions ?? []).map(item =>
      [item.id,versionLabel(item)+' · '+(names.get(item.projectId) ?? item.projectId)+' · '+item.id.slice(0,8)])];
  }

  function filtersHtml() {
    return '<div class="data-filters">'+
      '<label class="inline-field">版本<select id="analysis-version">'+
      selectOptions(versionOptions(),filters.version)+'</select></label>'+
      '<label class="inline-field">模式<select id="analysis-mode">'+
      selectOptions([['','全部模式'],...Object.entries(modeNames)],filters.mode)+'</select></label>'+
      '<label class="inline-field">答题人<select id="analysis-person">'+selectOptions(personOptions(snapshot.responses.filter(row=>(!filters.version||row.versionId===filters.version)&&(filters.includeTest||!row.test))),filters.person)+'</select></label>'+
      '<label class="inline-field">提交开始日期<input type="date" id="analysis-from" value="'+e(filters.from)+'"></label>'+
      '<label class="inline-field">提交结束日期<input type="date" id="analysis-to" value="'+e(filters.to)+'"></label>'+
      '<label><input type="checkbox" id="analysis-test"'+(filters.includeTest?' checked':'')+'> 包含演练答卷</label>'+
      button('清除时间','analysis-clear-dates')+button('刷新','analysis-refresh')+'</div><p class="subtle">按北京时间筛选提交日期，包含结束日期当天。</p>';
  }

  function summary(list,flowRows) {
    const slots = controlImages.reduce((sum,set) => sum+set.A.length+set.B.length,0) +
      monitoringImages.flat().length + tendencyAxes.length*2 + rejectionImages.length +
      rejectionImagesForScene('h5').length;
    const values = [['全部答卷',list.length],['有效答卷',list.filter(row => !row.test).length],
      ['十一题答卷',flowRows.length],['图片槽位',slots]];
    return '<div class="data-cards analysis-cards">'+values.map(([label,value]) =>
      '<div class="data-card"><span>'+label+'</span><strong>'+value+'</strong></div>').join('')+'</div>';
  }

  function styleQuestions(flowRows) {
    return controlImages.map((set,index) => {
      const answered = flowRows.filter(row => ['A','B','none'].includes(row.styleGroups?.[index]));
      const counts = {A:answered.filter(row => row.styleGroups[index]==='A').length,
        B:answered.filter(row => row.styleGroups[index]==='B').length,
        none:answered.filter(row=>row.styleGroups[index]==='none').length};
      const slices = [['A','组 A',BLUE],['B','组 B','#a8c2fb'],['none','都不太符合','#9aa5b5']].map(([key,label,color]) =>
        ({label,value:counts[key],color}));
      const images = ['A','B'].flatMap(group => set[group].map((file,i) => ({
        label:'第'+(index+1)+'题 · 组'+group+' · 图'+(i+1),
        src:'/assets/style-groups/'+file,value:counts[group],color:group==='A'?BLUE:'#a8c2fb'
      })));
      return card('第 '+(index+1)+' 题 · 视觉风格选组','作答 '+answered.length+' 人，组 A / 组 B / 都不太符合占比与图片喜好率',
        pie(slices,{empty:'该题暂无作答'})+
        subBlock('图片喜好率（同组图片按组选择计）',bars(images,{max:Math.max(1,answered.length),
          total:answered.length,unit:'人'})),'图片喜好率 = 选择该组的人数 / 该题作答人数；分母包含“都不太符合”，该选项不归入A或B。');
    });
  }

  function factorCard(title,subtitle,rows,allowed) {
    const list = countBy(rows,row => row.flow?.[allowed.field],allowed.options);
    return card(title,subtitle,bars(list,{max:Math.max(1,rows.length),total:rows.length,
      color:'#7aa2fa'}),'可多选，比例分母为作答人数；选择越多说明该要素越受关注。');
  }

  // 第4/8题：v2 按稳定英文 ID 统计大类与具体描述，v1 旧答卷保留中文分类统计。
  function visualFactorCard(title,key,legacyField,flowRows) {
    const newRows = flowRows.filter(row => [2,3].includes(row.flow?.version));
    const skipped=newRows.filter(row=>row.flow.visualFactors?.[key]?.skipped).length;
    const answered = newRows.filter(row => {
      const value = row.flow.visualFactors?.[key];
      return value && (value.unsure || value.selectedCategories?.length>0);
    });
    const legacyRows = flowRows.filter(row => ![2,3].includes(row.flow?.version) && row.flow?.[legacyField]?.length);
    const labels = new Map(visualFactorGroups.map(group => [group.id,group.label]));
    const categories = countBy(newRows,row => row.flow.visualFactors?.[key]?.selectedCategories,
      visualFactorGroups.map(group => group.id))
      .map(item => ({...item,label:labels.get(item.label) ?? item.label}));
    const unsure = newRows.filter(row => row.flow.visualFactors?.[key]?.unsure).length;
    if (unsure) categories.push({label:visualFactorsUnsureLabel,value:unsure});
    const legacy = legacyRows.length
      ? countBy(legacyRows,row => row.flow[legacyField],controlFactors.concat(monitoringFactors))
          .filter(item => item.value>0).map(item => ({...item,label:'旧版 · '+item.label}))
      : [];
    const descriptions = visualFactorGroups.flatMap(group => {
      const picked = newRows.filter(row =>
        row.flow.visualFactors?.[key]?.selectedCategories?.includes(group.id));
      return countBy(picked,row => row.flow.visualFactors[key].descriptions?.[group.id],
        group.descriptions.map(item => item.id))
        .filter(item => item.value>0)
        .map(item => ({label:group.label+' · '+
          (group.descriptions.find(description => description.id===item.label)?.label ?? item.label),
          value:item.value}));
    });
    const max = Math.max(1,...categories.map(item => item.value),...legacy.map(item => item.value));
    return card(title,'作答 '+(answered.length+legacyRows.length)+' 人；因三轮均不符合而跳过 '+skipped+' 人；大类与具体描述均可多选',
      subBlock('大类分布',bars([...categories,...legacy],{max,total:answered.length+legacyRows.length,unit:'人'}))+
      (descriptions.length ? subBlock('具体描述被选次数（在选中该大类的人中统计）',
        bars(descriptions,{max:Math.max(1,...descriptions.map(item => item.value)),
          total:answered.length,unit:'人'})) : ''),
      '可多选，比例分母为作答人数；同一回答可贡献多个大类与描述。');
  }

  function monitoringQuestions(flowRows) {
    return monitoringImages.map((pair,index) => {
      const answered = flowRows.filter(row => ['A','B','none'].includes(row.flow?.monitoring?.[index]));
      const counts = {A:answered.filter(row => row.flow.monitoring[index]==='A').length,
        B:answered.filter(row => row.flow.monitoring[index]==='B').length,
        none:answered.filter(row=>row.flow.monitoring[index]==='none').length};
      const slices = [['A','方案 A',BLUE],['B','方案 B','#a8c2fb'],['none','都不太符合','#9aa5b5']].map(([key,label,color]) =>
        ({label,value:counts[key],color}));
      const images = pair.map(item => ({label:item.label,src:item.src,
        value:counts[item.id.endsWith('A')?'A':'B'],color:item.id.endsWith('A')?BLUE:'#a8c2fb'}));
      return card('第 '+(index+5)+' 题 · 监控看板方案','作答 '+answered.length+' 人，方案 A / B / 都不太符合占比与图片喜好率',
        pie(slices,{empty:'该题暂无作答'})+bars(images,{max:Math.max(1,answered.length),
          total:answered.length,unit:'人'}));
    });
  }

  function tendencies(flowRows) {
    const answered = flowRows.filter(row => row.flow?.tendencies && Object.keys(row.flow.tendencies).length===7);
    const items = tendencyAxes.map(([key,name,left,right]) => {
      const values = answered.map(row => row.flow.tendencies[key]).filter(Number.isFinite);
      const average = values.length ? Math.round(values.reduce((sum,value) => sum+value,0)/values.length) : 50;
      return {name,left,right,value:average};
    });
    return card('第 9 题 · 七轴视觉倾向','作答 '+answered.length+' 人，0 = 完全偏左，100 = 完全偏右，50 为居中',
      axisBars(items),'数值为全部答卷的平均分；越接近两端说明倾向越明确。');
  }

  // 第10题（传统工业 HMI）/ 第11题（Web / H5）各自独立统计，旧答卷只有第10题。
  function rejectionQuestion(scene,flowRows) {
    const images = rejectionImagesForScene(scene.id);
    const answered = flowRows.filter(row => row.flow && (scene.id==='hmi' || row.flow.version===3));
    const data = row => rejectionAnswer(row.flow,scene.id);
    const yes = answered.filter(row => !data(row).none);
    const no = answered.length-yes.length;
    const imageList = images.map(item => ({label:item.label,src:item.src,
      value:yes.filter(row => data(row).rejected.includes(item.id)).length,
      color:'#e2606a'})).sort((a,b) => b.value-a.value);
    const tagList = countBy(yes,row => data(row).tags,rejectionReasonTags)
      .map(item => ({...item,color:item.label===rejectionOtherTag?'#f5a524':'#7aa2fa'}));
    const notes = yes.map(row => data(row).note.trim()).filter(Boolean);
    return card('第 '+scene.number+' 题 · '+scene.label+'：无法接受的风格',
      '作答 '+answered.length+' 人，其中 '+no+' 人选择「没有无法接受的风格」',
      pie([{label:'有无法接受的风格',value:yes.length,color:'#e2606a'},
        {label:'没有无法接受的风格',value:no,color:'#c9cdd4'}],{empty:'该题暂无作答'})+
      subBlock('图片被判定「无法接受」的次数（越高越不受欢迎）',
        bars(imageList,{max:Math.max(1,yes.length),total:yes.length,unit:'人'}))+
      subBlock('本题统一原因标签分布',
        bars(tagList,{max:Math.max(1,yes.length),total:yes.length,unit:'人'}))+
      (notes.length ? '<details class="analysis-notes"><summary>手写补充说明（'+notes.length+' 条）</summary>'+
        notes.map(text => '<p>'+e(text)+'</p>').join('')+'</details>' : ''),
      '图片为多选题（最多 '+rejectionLimit+' 张），标签为本题统一回答，比例分母为选择了无法接受风格的人数。');
  }

  function legacyImages(list) {
    const counts = new Map(), shown = new Map();
    for (const row of list) {
      for (const id of row.shownImageIds ?? []) shown.set(id,(shown.get(id) ?? 0)+1);
      for (const id of row.imageIds ?? []) counts.set(id,(counts.get(id) ?? 0)+1);
    }
    if (!counts.size) return '';
    const items = [...counts].map(([id,value]) => ({label:id,value,
      rate:shown.get(id) ? value/shown.get(id) : 0})).sort((a,b) => b.rate-a.rate || b.value-a.value);
    return card('旧版五步问卷 · 精选图喜好率','按「精选人数 / 呈现人数」排序，用于对照十一题版结论',
      bars(items.map(item => ({...item,color:'#41b3a3',label:item.label+' · '+rate(item.value,shown.get(item.label) ?? 1)+'%'})),
        {max:Math.max(1,...items.map(item => item.value)),unit:'人',showRate:false}),
      '分母为该图片在最终精选页呈现的人数。');
  }

  function imageRanking(flowRows) {
    const items = [];
    const total = flowRows.length;
    for (let i=0;i<controlImages.length;i++) {
      const answered = flowRows.filter(row => ['A','B','none'].includes(row.styleGroups?.[i]));
      for (const group of ['A','B']) {
        const chosen = answered.filter(row => row.styleGroups?.[i]===group).length;
        for (const file of controlImages[i][group]) items.push({
          label:'Q'+(i+1)+' · 组'+group+' · '+file,src:'/assets/style-groups/'+file,
          value:chosen,total:answered.length,rate:answered.length?chosen/answered.length:0,color:BLUE});
      }
    }
    monitoringImages.forEach((pair,index) => {
      const answered = flowRows.filter(row => ['A','B','none'].includes(row.flow?.monitoring?.[index]));
      pair.forEach(item => {
        const chosen = answered.filter(row => row.flow.monitoring[index]===item.id.slice(-1)).length;
        items.push({label:item.label,src:item.src,value:chosen,total:answered.length,
          rate:answered.length?chosen/answered.length:0,color:'#7aa2fa'});
      });
    });
    const ranked = items.filter(item => item.total).sort((a,b) => b.rate-a.rate || b.value-a.value);
    const top = ranked.slice(0,10), bottom = ranked.slice(-10).reverse().filter(item => !top.includes(item));
    return card('图片喜好率排行','所有可选题图的「选择人数 / 该题作答人数」，越高表示越受欢迎（共 '+total+' 份十一题答卷）',
      '<h3>最受欢迎 Top 10</h3>'+bars(top.map(item => ({label:item.label+' · '+rate(item.value,item.total)+'%',
        src:item.src,value:item.value,color:'#41b3a3'})),{max:Math.max(1,...top.map(item => item.value)),
        unit:'人',showRate:false})+
      '<h3>最不受欢迎 Top 10</h3>'+bars(bottom.map(item => ({label:item.label+' · '+rate(item.value,item.total)+'%',
        src:item.src,value:item.value,color:'#e2606a'})),{max:Math.max(1,...bottom.map(item => item.value)),
        unit:'人',showRate:false}),
      '同组图片共享组级选择结果，因此同组图片的喜好率相同；Q10 / Q11 为「不接受」口径，单独列在第 10 / 11 题。');
  }

  function panel() {
    const heading = '<h1>题目分析</h1><p class="hint">默认统计12月3日正式发布版的有效答卷。可按答题人查看个人选择分布；筛选条件即时生效。</p>';
    if (error) return heading+'<p role="status" class="data-error">'+e(error)+'</p>';
    if (!snapshot) return heading+'<p role="status">正在读取数据库…</p>';
    const rangeError = dateRangeError(filters);
    if (rangeError) return heading+filtersHtml()+'<p role="alert" class="data-error">'+e(rangeError)+'</p>';
    const list = rows(), flowRows = list.filter(row => [1,2,3].includes(row.flow?.version));
    if (!list.length) return heading+'<section class="setting-block">'+summary(list,flowRows)+filtersHtml()+'</section><p role="status">当前筛选下暂无答卷。</p>';
    return heading+'<section class="setting-block">'+summary(list,flowRows)+filtersHtml()+
      '<p class="subtle">当前统计 '+list.length+' 份答卷，其中 '+flowRows.length+' 份包含十一题答案。'+
      '读取时间 '+e(snapshot.generatedAt)+'</p></section>'+
      '<div class="analysis-grid">'+imageRanking(flowRows)+
      styleQuestions(flowRows).join('')+
      visualFactorCard('第 4 题 · 操作界面关键要素','q4','controlFactors',flowRows)+
      monitoringQuestions(flowRows).join('')+
      visualFactorCard('第 8 题 · 监控看板关键要素','q8','monitoringFactors',flowRows)+
      tendencies(flowRows)+rejectionScenes.map(scene=>rejectionQuestion(scene,flowRows)).join('')+
      legacyImages(list)+'</div>';
  }

  function handleChange(event) {
    const target = event.target;
    if (target.id === 'analysis-version') { filters.version = target.value;filters.person=''; render(); }
    else if (target.id === 'analysis-mode') { filters.mode = target.value; render(); }
    else if (target.id === 'analysis-person') {filters.person=target.value;render();}
    else if (target.id === 'analysis-test') { filters.includeTest = target.checked;filters.person=''; render(); }
    else if (target.id === 'analysis-from' || target.id === 'analysis-to') {
      filters[target.id === 'analysis-from' ? 'from' : 'to'] = target.value;
      render();
    }
  }

  return {panel,load,handleChange,isLoaded:() => Boolean(snapshot),
    actions:{'analysis-refresh':load,'analysis-clear-dates':() => {filters.from='';filters.to='';render();}}};
}
