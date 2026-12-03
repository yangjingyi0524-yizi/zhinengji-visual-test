import {newFlowAnswer,tendencyAxes,rejectionImages,rejectionImagesH5} from '../public/flow-rules.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { buildServer } from '../server.mjs';
import { getPools } from '../public/survey-rules.mjs';

async function launch(databasePath) {
  const {server} = buildServer({databasePath});
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  const request = (path, {method = 'GET', value, body, headers = {}, redirect} = {}) => fetch(url+path,{
    method, body:value ? JSON.stringify(value) : body,
    headers:value ? {'Content-Type':'application/json', ...headers} : headers,
    ...(redirect ? {redirect} : {})
  });
  return {
    request,
    json: async (path,options = {},status = 200) => {
      const res = await request(path,options);
      const value = await res.json();
      assert.equal(res.status,status,JSON.stringify(value));
      return value;
    },
    close: () => new Promise(resolve => server.close(resolve))
  };
}

test('SQLite survey survives restart and isolates versions and test data', async () => {
  const directory = await mkdtemp(join(tmpdir(),'zhinengji-survey-'));
  const database = join(directory,'survey.sqlite');
  let instance = await launch(database);
  try {
    await instance.json('/api/session',{},200).then(value => assert.equal(value.admin,true));
    const original = (await instance.json('/api/projects/initial/versions'))[0];
    const endpoint = '/api/surveys/' + original.id;
    const initial = await instance.json(endpoint+'?mode=remote');
    async function submit(value, test = false, status = 201) {
      return instance.json(endpoint+'/responses'+(test ? '?test=1' : ''),{method:'POST',value},status);
    }
    function answer(mode,groups) {
      const ids = getPools(initial.config,mode,groups).flatMap(pool => pool.ids);
      const image = ids[0];
      return {mode,submissionKey:randomUUID(),answers:{
        groups,noGroup:groups.length===0,images:[image],reasons:{[image]:[initial.config.tags[0]]},
        marks:mode==='interview'?{[image]:[{x:.25,y:.5}]}:{},notes:{},
        graphic:'flat',palette:'blue',role:'设计',skipImages:false
      }};
    }
    const originalAnswer = answer('remote',['A']);
    originalAnswer.answers.styleGroups = ['A','B','A'];
    originalAnswer.answers.flow = {...newFlowAnswer(),monitoring:['A','B','A'],tendencies:Object.fromEntries(tendencyAxes.map(([key])=>[key,50])),rejections:{hmi:{rejected:[rejectionImages[0].id],tags:['重点不突出','字太小'],note:'',none:false},h5:{rejected:[rejectionImagesH5[0].id],tags:['老气'],note:'',none:false}}};
    originalAnswer.answers.flow.visualFactors.q4={selectedCategories:['color'],descriptions:{color:['color_01']},unsure:false};
    originalAnswer.answers.flow.visualFactors.q8={selectedCategories:['layout'],descriptions:{},unsure:false};
    const first = await submit(originalAnswer);
    const duplicate = await submit(originalAnswer,false,200);
    assert.deepEqual(duplicate,{id:first.id,duplicate:true});
    await submit({...originalAnswer,answers:{...originalAnswer.answers,role:'产品'}},false,409);
    await submit(answer('interview',['A','C']));
    await submit(answer('interview',[]),true);
    await submit({...answer('remote',['A']),answers:{...originalAnswer.answers,images:['fake']}},false,400);
    const active = (await instance.json('/api/projects/initial/draft')).draft;
    active.questions[0].title = 'V2 题干';
    const binary = await readFile(new URL('../public/assets/A26.webp',import.meta.url));
    const image = await instance.json('/api/assets',{method:'POST',body:binary},201);
    assert.equal((await instance.request(image.src)).status,200);
    // 题图用 ETag 重验：命中 304 时浏览器复用已解码图片，切换/放大不再闪烁。
    const bundled = '/assets/style-groups/q1-a1.png';
    const assetFirst = await instance.request(bundled);
    assert.equal(assetFirst.status,200);
    const etag = assetFirst.headers.get('etag');
    assert.ok(etag);
    assert.equal((await instance.request(bundled,{headers:{'If-None-Match':etag}})).status,304);
    active.groups[0].images.push(image);
    await instance.json('/api/projects/initial/draft',{method:'PUT',value:active});
    const next = await instance.json('/api/projects/initial/versions',{method:'POST'},201);
    assert.equal(next.number,2);
    assert.equal((await instance.json(endpoint+'?mode=remote')).config.questions[0].title,initial.config.questions[0].title);
    assert.equal((await instance.json('/api/surveys/'+next.id+'?mode=remote')).config.questions[0].title,'V2 题干');
    assert.equal((await instance.json('/api/surveys/'+next.id+'/stats')).total,0);
    const copied = await instance.json('/api/projects',{method:'POST',value:{title:'复用项目',from:'initial'}},201);
    assert.equal(copied.draft.questions[0].title,'V2 题干');
    assert.deepEqual(await instance.json('/api/projects/'+copied.id+'/versions'),[]);
    await instance.close();
    instance = await launch(database);
    const result = await instance.json(endpoint+'/stats');
    assert.equal(result.total,2);
    assert.ok(result.rows.some(row => row.id===first.id));
    assert.equal(result.groups.find(group => group.id==='A').count,2);
    assert.equal(result.images.find(row => row.id===originalAnswer.answers.images[0]).shown,2);
    assert.equal((await instance.json(endpoint+'/stats?mode=interview')).total,1);
    assert.equal((await instance.json(endpoint+'/stats?includeTest=1')).total,3);
    const data = await instance.json(endpoint+'/export?format=json');
    assert.equal(data.rows.length,2);
    assert.deepEqual(data.rows.find(row=>row.id===first.id).flow,originalAnswer.answers.flow);
    const malformed=structuredClone(originalAnswer); malformed.submissionKey=randomUUID();
    malformed.answers.flow.visualFactors.q4.selectedCategories=['配色'];
    await submit(malformed,false,400);
    const csv = await (await instance.request(endpoint+'/export')).text();
    assert.match(csv,/shownImageIds/);
    assert.ok(csv.includes(first.id));
    const outside = await instance.request('/api/projects/initial/draft',{method:'PUT',value:active,
      headers:{Origin:'http://example.test'}});
    assert.equal(outside.status,403);
  } finally {
    await instance.close();
    await rm(directory,{recursive:true,force:true});
  }
});

test('后台 /admin 与前台 /s/* 路由独立，后台数据总表返回全量字段', async () => {
  const directory = await mkdtemp(join(tmpdir(),'zhinengji-routes-'));
  const instance = await launch(join(directory,'survey.sqlite'));
  try {
    const root = await instance.request('/',{redirect:'manual'});
    assert.equal(root.status,302);
    assert.equal(root.headers.get('location'),'/admin');
    for (const path of ['/admin','/admin/data','/admin.html']) {
      const page = await instance.request(path);
      assert.equal(page.status,200,path);
      const html = await page.text();
      assert.match(html,/admin\.js/);
      assert.doesNotMatch(html,/survey\.js/);
      assert.match(html,/后台管理/);
    }
    const version = (await instance.json('/api/projects/initial/versions'))[0];
    const front = await instance.request('/s/' + version.id + '/remote/test');
    assert.equal(front.status,200);
    const frontHtml = await front.text();
    assert.match(frontHtml,/survey\.js/);
    assert.doesNotMatch(frontHtml,/admin\.js/);
    for (const asset of ['/admin.js','/survey.js','/shared.mjs','/survey.mjs',
      '/admin.mjs','/data-table.mjs','/styles.css','/survey-rules.mjs','/flow-rules.mjs','/survey-flow.mjs']) {
      assert.equal((await instance.request(asset)).status,200,asset);
    }
    // 题库换图后由 flow-rules.mjs 动态取槽位，避免测试里硬编码旧文件名。
    const {controlImages,monitoringImages,tendencyImages,rejectionImages,rejectionImagesH5} = await import('../public/flow-rules.mjs');
    const bundled = [
      ...controlImages.flatMap(set => ['A','B'].flatMap(group => set[group].map(file => 'style-groups/' + file))),
      'style-groups/radio-selected.svg','style-groups/radio-default.svg',
      ...monitoringImages.flat().map(item => item.src.replace('/assets/','')),
      ...Object.values(tendencyImages).flatMap(pair => [pair.left.src,pair.right.src]).map(src => src.replace('/assets/','')),
      ...rejectionImages.map(item => item.src.replace('/assets/','')),
      ...rejectionImagesH5.map(item => item.src.replace('/assets/',''))
    ];
    const mime = {'.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg'};
    for (const file of bundled) {
      const asset = await instance.request('/assets/' + file);
      assert.equal(asset.status,200,file);
      assert.equal(asset.headers.get('content-type'),mime[extname(file)],file);
      assert.ok((await asset.arrayBuffer()).byteLength > 0,file);
    }
    assert.equal((await instance.request('/assets/style-groups/missing.png')).status,404);
    const config = (await instance.json('/api/front/surveys/' + version.id + '?mode=remote')).config;
    const image = getPools(config,'remote',['A']).flatMap(pool => pool.ids)[0];
    const answers = {groups:['A'],noGroup:false,images:[image],reasons:{[image]:[config.tags[0]]},
      marks:{},notes:{},graphic:'flat',palette:config.palettes[0].id,role:'',skipImages:false};
    const endpoint = '/api/front/surveys/' + version.id + '/responses';
    await instance.json(endpoint + '?test=1',
      {method:'POST',value:{mode:'remote',submitterName:'演练甲',submissionKey:randomUUID(),answers}},201);
    await instance.json(endpoint,
      {method:'POST',value:{mode:'remote',submitterName:'正式乙',submissionKey:randomUUID(),answers}},201);
    const data = await instance.json('/api/admin/data');
    assert.equal(data.total,2);
    assert.equal(data.valid,1);
    assert.equal(data.test,1);
    assert.equal(data.responses.length,2);
    assert.equal(data.projects.length,1);
    assert.equal(data.versions.length,1);
    const row = data.responses.find(item => item.submitterName === '正式乙');
    assert.equal(row.test,false);
    assert.equal(row.versionNo,1);
    assert.equal(row.projectName,(await instance.json('/api/projects'))[0].name);
    assert.deepEqual(row.imageIds,[image]);
    assert.ok(row.reasons[image].includes(config.tags[0]));
    assert.ok(row.raw.includes('groupIds'));
    assert.equal((await instance.json('/api/admin/data?includeTest=0')).total,1);
  } finally {
    await instance.close();
    await rm(directory,{recursive:true,force:true});
  }
});

test('前台入口与接口要求必填且不重名的提交者姓名，并写入 SQLite', async () => {
  const directory = await mkdtemp(join(tmpdir(),'zhinengji-front-'));
  const database = join(directory,'survey.sqlite');
  const instance = await launch(database);
  try {
    const original = (await instance.json('/api/projects/initial/versions'))[0];
    const front = '/api/front/surveys/' + original.id;
    const survey = await instance.json(front + '?mode=remote&test=1');
    assert.equal(survey.number,1);
    const page = await instance.request('/s/' + original.id + '/remote/test');
    assert.equal(page.status,200);
    assert.match(await page.text(), /视觉方向调研/);
    const ids = getPools(survey.config,'remote',['A']).flatMap(pool => pool.ids);
    const image = ids[0];
    const answers = {groups:['A'], noGroup:false, images:[image],
      reasons:{[image]:[survey.config.tags[0]]}, marks:{}, notes:{},
      graphic:'flat', palette:survey.config.palettes[0].id, role:'', skipImages:false};
    const body = {mode:'remote', submitterName:'张三', submissionKey:randomUUID(), answers};
    await instance.json(front + '/responses?test=1', {method:'POST', value:{...body, submitterName:''}}, 400);
    await instance.json(front + '/responses?test=1', {method:'POST', value:{...body, submitterName:'   '}}, 400);
    const first = await instance.json(front + '/responses?test=1', {method:'POST', value:body}, 201);
    const retry = await instance.json(front + '/responses?test=1', {method:'POST', value:body}, 200);
    assert.deepEqual(retry, {id:first.id, duplicate:true});
    await instance.json(front + '/responses?test=1',
      {method:'POST', value:{...body, submissionKey:randomUUID()}}, 409);
    const stats = await instance.json('/api/surveys/' + original.id + '/stats?includeTest=1');
    assert.equal(stats.total,1);
    assert.equal(stats.rows[0].submitterName,'张三');
    const csv = await (await instance.request('/api/surveys/' + original.id + '/export?includeTest=1')).text();
    assert.match(csv,/submitterName/);
    assert.ok(csv.includes('张三'));
    const db = new DatabaseSync(database);
    const row = db.prepare('SELECT submitter_name, is_test FROM responses WHERE id = ?').get(first.id);
    assert.equal(row.submitter_name,'张三');
    assert.equal(row.is_test,1);
    db.close();
    const draft = (await instance.json('/api/projects/initial/draft')).draft;
    draft.questions[0].title = '新版题干';
    await instance.json('/api/projects/initial/draft',{method:'PUT',value:draft});
    const next = await instance.json('/api/projects/initial/versions',{method:'POST'},201);
    const another = await instance.json('/api/front/surveys/' + next.id + '?mode=remote');
    const nextIds = getPools(another.config,'remote',['A']).flatMap(pool => pool.ids);
    const nextImage = nextIds[0];
    await instance.json('/api/front/surveys/' + next.id + '/responses', {method:'POST', value:{
      ...body, submissionKey:randomUUID(),
      answers:{...answers, images:[nextImage], reasons:{[nextImage]:[another.config.tags[0]]}}
    }}, 201);
  } finally {
    await instance.close();
    await rm(directory,{recursive:true,force:true});
  }
});
