import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {newFlowAnswer,tendencyAxes,
  rejectionImages,rejectionImagesH5,rejectionReasonTags,rejectionOtherTag} from '../public/flow-rules.mjs';

async function loadAnalysis() {
  const directory = await mkdtemp(join(tmpdir(),'analysis-'));
  for (const file of ['flow-rules.mjs','survey-rules.mjs','shared.mjs','date-range.mjs','release.mjs','analysis.mjs']) {
    const source = await readFile(join(process.cwd(),'public',file),'utf8');
    await writeFile(join(directory,file),source.replace(/from '\/([\w-]+\.mjs)'/g,"from './$1'"));
  }
  const {createAnalysis} = await import(pathToFileURL(join(directory,'analysis.mjs')).href);
  return {createAnalysis,cleanup:() => rm(directory,{recursive:true,force:true})};
}

function flow(overrides = {}) {
  const base = {...newFlowAnswer(),monitoring:['A','B','A'],
    tendencies:Object.fromEntries(tendencyAxes.map(([key],i) => [key,i%2?80:20]))};
  base.visualFactors.q4={selectedCategories:['color','layout'],descriptions:{color:['color_01']},unsure:false};
  base.visualFactors.q8={selectedCategories:[],descriptions:{},unsure:true};
  return {...base,...overrides};
}
function snapshot() {
  const base = {id:'v1',versionId:'v1',versionNo:1,projectId:'p1',projectName:'视觉调研',
    mode:'remote',test:false,submittedAt:'2026-12-02T08:00:00Z',submitterName:'甲',
    styleGroups:['A','B','A'],groupIds:[],shownImageIds:[],imageIds:[],reasons:{},marks:{},notes:{}};
  const response = (id,name,answers) => ({...base,id,submitterName:name,...answers});
  return {generatedAt:'2026-12-02T09:00:00Z',includeTest:true,projects:[{id:'p1',name:'视觉调研'}],
    versions:[{id:'v1',projectId:'p1',number:1}],total:3,valid:2,test:1,
    responses:[
      response('r1','甲',{flow:flow({rejections:{
        hmi:{rejected:[rejectionImages[0].id,rejectionImages[1].id],
          tags:['老气',rejectionOtherTag],note:'图标看不懂',none:false},
        h5:{rejected:[rejectionImagesH5[0].id],tags:['花哨'],note:'',none:false}}})}),
      response('r2','乙',{submittedAt:'2026-12-01T15:59:59Z',flow:flow({rejections:{
        hmi:{rejected:[],tags:[],note:'',none:true},
        h5:{rejected:[],tags:[],note:'',none:true}}})}),
      response('r3','丙',{mode:'interview',test:true,versionId:'v1',
        shownImageIds:['A26','A27'],imageIds:['A26'],reasons:{A26:['清晰']},flow:undefined})
    ]};
}

test('题目分析覆盖十一题、图表与图片喜好率排行', async() => {
  const {createAnalysis,cleanup} = await loadAnalysis();
  const original = globalThis.fetch;
  let renders = 0, calls = 0;
  try {
    globalThis.fetch = async () => { calls++; return {ok:true,json:async () => snapshot()}; };
    const analysis = createAnalysis({render:() => { renders++; }});
    await analysis.load();
    assert.ok(renders >= 1);
    assert.equal(analysis.isLoaded(),true);
    const html = analysis.panel();
    assert.match(html,/题目分析/);
    assert.match(html,/图片喜好率排行/);
    assert.match(html,/最受欢迎 Top 10/);
    assert.match(html,/最不受欢迎 Top 10/);
    for (const title of ['第 1 题','第 2 题','第 3 题','第 4 题','第 5 题','第 6 题','第 7 题',
      '第 8 题','第 9 题','第 10 题','第 11 题']) assert.ok(html.includes(title),'缺少 '+title);
    assert.ok(html.includes('传统工业 HMI') && html.includes('Web / H5 交互风格'),'两题场景应分别展示');
    assert.ok(html.includes('本题统一原因标签分布'));
    assert.ok(html.includes('具体描述被选次数'),'第4/8题应展示具体描述统计');
    assert.ok(html.includes('颜色搭配') && html.includes('颜色克制'),'英文 ID 应翻译为中文展示');
    assert.ok(html.includes('整体感觉喜欢，说不清具体哪里'),'说不清应单独计入统计');
    assert.ok(html.includes('老气') && html.includes('图标看不懂'));
    assert.ok(html.includes('手写补充说明'));
    assert.ok(html.includes('<svg class="chart-pie"'));
    assert.ok(html.includes('<circle cx="66" cy="66" r="62"'),'单一选项占 100% 时饼图应画整圆');
    assert.ok((html.match(/class="chart-bars"/g) ?? []).length >= 10);
    assert.ok(html.includes('chart-axis-track'));
    assert.ok(html.includes('/assets/style-groups/'),'条形图应带图片缩略图');
    assert.ok(html.includes('2 份答卷'),'默认不含演练答卷');
    // 筛选即时生效，不需要重新请求接口。
    analysis.handleChange({target:{id:'analysis-test',value:'',checked:true}});
    const withTest = analysis.panel();
    assert.ok(withTest.includes('3 份答卷'));
    assert.ok(withTest.includes('旧版五步问卷'),'演练答卷含旧版五步选图');
    analysis.handleChange({target:{id:'analysis-test',value:'',checked:false}});
    analysis.handleChange({target:{id:'analysis-mode',value:'interview'}});
    assert.ok(analysis.panel().includes('暂无答卷'),'只保留访谈模式且不含演练时应为空');
    assert.equal(calls,1,'筛选只在客户端重算，不应重复请求接口');
    analysis.handleChange({target:{id:'analysis-mode',value:''}});
    analysis.handleChange({target:{id:'analysis-from',value:'2026-12-02'}});
    analysis.handleChange({target:{id:'analysis-to',value:'2026-12-02'}});
    const dated = analysis.panel();
    assert.ok(dated.includes('当前统计 1 份答卷'),'时间筛选应更新统计分母');
    assert.ok(dated.includes('作答 1 人'),'每题图表应使用筛选后的答卷');
    assert.ok(!dated.includes('当前统计 2 份答卷'));
    analysis.handleChange({target:{id:'analysis-from',value:'2026-12-03'}});
    assert.ok(analysis.panel().includes('开始日期不能晚于结束日期'));
    analysis.actions['analysis-clear-dates']();
    assert.ok(analysis.panel().includes('当前统计 2 份答卷'),'清除时间后恢复统计');
  } finally { globalThis.fetch = original; await cleanup(); }
});

test('都不太符合单独统计、占比包含有效答卷，跳过关键要素与漏答区分',async()=>{
  const {createAnalysis,cleanup}=await loadAnalysis();
  const original=globalThis.fetch;
  try {
    const data=snapshot();data.responses=data.responses.slice(0,2);
    for(const row of data.responses) {
      row.styleGroups=['none','none','none'];row.flow.monitoring=['none','none','none'];
      for(const key of ['q4','q8']) row.flow.visualFactors[key]={selectedCategories:[],descriptions:{},unsure:false,skipped:true};
    }
    globalThis.fetch=async()=>({ok:true,json:async()=>data});
    const analysis=createAnalysis({render:()=>{}});await analysis.load();
    const html=analysis.panel();
    assert.match(html,/当前统计 2 份答卷/);
    assert.match(html,/都不太符合<strong>2 人 · 100%/);
    assert.match(html,/因三轮均不符合而跳过 2 人/);
    assert.match(html,/分母包含“都不太符合”/);
  } finally {globalThis.fetch=original;await cleanup();}
});

test('后台入口、静态白名单与样式已接入题目分析', async() => {
  const [admin,server,css] = await Promise.all([
    readFile(join(process.cwd(),'public','admin.mjs'),'utf8'),
    readFile(join(process.cwd(),'server.mjs'),'utf8'),
    readFile(join(process.cwd(),'public','styles.css'),'utf8')
  ]);
  assert.match(admin,/import \{createAnalysis\} from '\/analysis\.mjs'/);
  assert.match(admin,/data-action="analysis"/);
  assert.match(admin,/analysis\.panel\(\)/);
  assert.match(admin,/name === 'analysis' \? 'analysis'/);
  assert.match(admin,/analysis\.handleChange\(event\)/);
  assert.match(server,/\['\/analysis\.mjs','text\/javascript; charset=utf-8'\]/);
  assert.match(css,/\.analysis-grid \{/);
  assert.match(css,/\.chart-pie-wrap \{/);
});

test('分析口径与题库配置一致', () => {
  assert.equal(rejectionImages.length,16,'第10题 HMI 场景素材');
  assert.equal(rejectionImagesH5.length,16,'第11题 H5 场景素材');
  assert.equal(rejectionReasonTags.length,36);
  assert.equal(tendencyAxes.length,7);
  assert.ok(rejectionReasonTags.includes(rejectionOtherTag));
});
