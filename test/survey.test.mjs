import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { buildServer } from '../server.mjs';
import { getPools } from '../public/survey-rules.mjs';

async function launch(databasePath) {
  const {server} = buildServer({databasePath});
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  const request = (path, {method = 'GET', value, body, headers = {}} = {}) => fetch(url+path,{
    method, body:value ? JSON.stringify(value) : body,
    headers:value ? {'Content-Type':'application/json', ...headers} : headers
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
