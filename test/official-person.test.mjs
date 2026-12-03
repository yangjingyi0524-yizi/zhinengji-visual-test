import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {openStore} from '../store.mjs';
import {officialRelease} from '../public/release.mjs';
import {newFlowAnswer,tendencyAxes,syncComparisonSkips} from '../public/flow-rules.mjs';
import {buildServer} from '../server.mjs';

function body(name) {
  const flow={...newFlowAnswer(),monitoring:['A','B','A'],
    tendencies:Object.fromEntries(tendencyAxes.map(([key])=>[key,50])),
    rejections:{hmi:{rejected:[],tags:[],note:'',none:true},h5:{rejected:[],tags:[],note:'',none:true}}};
  for(const key of ['q4','q8']) flow.visualFactors[key]={selectedCategories:['color'],descriptions:{color:['color_01']},unsure:false};
  return {mode:'remote',submitterName:name,submissionKey:randomUUID(),answers:{
    groups:['A'],noGroup:false,styleGroups:['A','B','A'],images:[],reasons:{},marks:{},notes:{},
    graphic:'none',palette:'none',role:'设计',skipImages:true,flow}};
}

test('都不太符合及自动跳题可作为有效答卷提交，后台与导出区分跳过和漏答',()=>{
  const store=openStore(':memory:',{release:officialRelease});
  try {
    const value=body('都不符合验证');
    value.answers.styleGroups=['none','none','none'];
    value.answers.groups=[];value.answers.noGroup=true;
    value.answers.flow.monitoring=['none','none','none'];
    syncComparisonSkips(value.answers);
    store.submit(officialRelease.id,value,false,true);
    const row=store.dataSnapshot(false).responses[0];
    assert.equal(row.test,false);
    assert.deepEqual(row.styleGroups,['none','none','none']);
    assert.deepEqual(row.flow.monitoring,['none','none','none']);
    assert.match(row.flowFactorsQ4,/已跳过.*都不太符合/);
    assert.match(row.flowFactorsQ8,/已跳过.*都不太符合/);
  } finally {store.db.close();}
});

test('正式版本ID固定，重启不重复建版，正式答卷与旧演练按版本隔离且历史保留',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'official-'));
  const path=join(dir,'survey.sqlite');
  let store=openStore(path,{release:officialRelease});
  try {
    const versions=store.versions('initial');
    assert.equal(versions[0].id,officialRelease.id);
    const old=versions.find(version=>version.id!==officialRelease.id);
    store.submit(old.id,body('旧演练'),true,true);
    store.submit(officialRelease.id,body('正式答题人'),false,true);
    assert.equal(store.responses(officialRelease.id,'',false).length,1);
    assert.equal(store.responses(officialRelease.id,'',false)[0].test,false);
    const count=versions.length;
    store.db.close();store=openStore(path,{release:officialRelease});
    assert.equal(store.versions('initial').length,count);
    assert.equal(store.responses(officialRelease.id,'',false)[0].submitterName,'正式答题人');
    assert.equal(store.dataSnapshot(true).total,2,'旧演练没有被删除');
  } finally {store.db.close();await rm(dir,{recursive:true,force:true});}
});

test('正式发布后的根链接指向固定正式版本，普通答题链接不进入演练模式',async()=>{
  const {server}=buildServer({databasePath:':memory:',release:officialRelease,cloud:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  try {
    const response=await fetch(base+'/',{redirect:'manual'});
    assert.equal(response.headers.get('location'),'/s/'+officialRelease.id+'/remote');
    const submitted=await fetch(base+'/api/front/surveys/'+officialRelease.id+'/responses',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body('正式链接提交'))});
    assert.equal(submitted.status,201,await submitted.text());
    const snapshot=await (await fetch(base+'/api/admin/data?includeTest=0')).json();
    assert.equal(snapshot.responses[0].versionId,officialRelease.id);
    assert.equal(snapshot.responses[0].test,false);
  } finally {await new Promise(resolve=>server.close(resolve));}
});

test('姓名筛选精确区分相似姓名，个人答案按题展示，默认统计仅正式有效答卷',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'personal-ui-'));
  const original=globalThis.fetch;
  try {
    for(const file of ['data-table.mjs','personal-answer.mjs','analysis.mjs','shared.mjs','survey-rules.mjs','date-range.mjs','flow-rules.mjs','release.mjs']) {
      const text=await readFile(join(process.cwd(),'public',file),'utf8');
      await writeFile(join(dir,file),text.replace(/from '\/([\w-]+\.mjs)'/g,"from './$1'"));
    }
    const answer=body('张三').answers;
    const row={...answer,id:'r1',submitterName:'张三',versionId:officialRelease.id,versionNo:2,projectId:'initial',test:false,submittedAt:'2026-12-03T03:00:00Z'};
    const snapshot={total:4,generatedAt:'2026-12-03T04:00:00Z',projects:[{id:'initial',name:'视觉调研'}],
      versions:[{id:'old',number:1,projectId:'initial'},{id:officialRelease.id,number:2,projectId:'initial'}],
      responses:[row,{...row,id:'r2',submitterName:'张三丰'}, {...row,id:'r3',submitterName:'演练',test:true},
        {...row,id:'r4',versionId:'old',submitterName:'旧版本'}]};
    globalThis.fetch=async()=>({ok:true,json:async()=>snapshot});
    const {createDataTable}=await import(pathToFileURL(join(dir,'data-table.mjs')).href);
    const table=createDataTable({render:()=>{}});await table.load();
    assert.match(table.panel(),/当前显示 2 \/ 4 行/);
    table.handleChange({target:{id:'data-person',value:'张三'}});
    const html=table.panel();
    assert.match(html,/当前显示 1 \/ 4 行/);
    assert.match(html,/张三的答卷/);assert.ok(!html.includes('张三丰的答卷'));
    assert.match(html,/第4题 · 操作界面关键要素/);assert.match(html,/颜色克制/);
    assert.match(html,/第10题 · 传统工业 HMI · 不接受的图片/);
    assert.match(html,/第11题 · Web \/ H5 交互风格 · 不接受的图片/);
    assert.match(html,/没有无法接受的风格/);
    const {createAnalysis}=await import(pathToFileURL(join(dir,'analysis.mjs')).href);
    const analysis=createAnalysis({render:()=>{}});await analysis.load();
    assert.match(analysis.panel(),/当前统计 2 份答卷/);
    analysis.handleChange({target:{id:'analysis-person',value:'张三'}});
    assert.match(analysis.panel(),/当前统计 1 份答卷/);
    assert.match(analysis.panel(),/作答 1 人/);
  } finally {globalThis.fetch=original;await rm(dir,{recursive:true,force:true});}
});
