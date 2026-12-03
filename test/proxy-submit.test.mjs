import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {buildServer} from '../server.mjs';
import {newFlowAnswer,tendencyAxes} from '../public/flow-rules.mjs';

test('代理内部地址与正式域名不同时可提交并在后台读取，外部Origin仍拒绝',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'survey-proxy-'));
 const {server}=buildServer({databasePath:join(dir,'test.sqlite'),cloud:true,publicOrigin:'https://visual-direction-survey.app.workbuddy.host'});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const headers={'Content-Type':'application/json',Origin:'https://visual-direction-survey.app.workbuddy.host','X-Forwarded-Proto':'http'};
 try {
  const versions=await (await fetch(base+'/api/projects/initial/versions')).json();
  const id=versions[0].id;
  const flow={...newFlowAnswer(),monitoring:['A','B','A'],tendencies:Object.fromEntries(tendencyAxes.map(([key])=>[key,50])),rejections:{hmi:{rejected:[],tags:[],note:'',none:true},h5:{rejected:[],tags:[],note:'',none:true}}};
  flow.visualFactors.q4={selectedCategories:['color'],descriptions:{},unsure:false};
  flow.visualFactors.q8={selectedCategories:['layout'],descriptions:{},unsure:false};
  const answers={groups:['A'],noGroup:false,styleGroups:['A','B','A'],images:[],reasons:{},marks:{},notes:{},graphic:'none',palette:'none',role:'',skipImages:true,flow};
  const body=JSON.stringify({mode:'remote',submitterName:'代理提交验证',submissionKey:randomUUID(),answers});
  const endpoint=base+'/api/front/surveys/'+id+'/responses?test=1';
  const blocked=await fetch(endpoint,{method:'POST',headers:{...headers,Origin:'https://untrusted.example'},body});assert.equal(blocked.status,403);
  const forged=await fetch(endpoint,{method:'POST',headers:{...headers,Origin:'https://untrusted.example','X-Forwarded-Host':'untrusted.example'},body});assert.equal(forged.status,403);
  const result=await fetch(endpoint,{method:'POST',headers,body});assert.equal(result.status,201);
  const receipt=await result.json();
  const retry=await fetch(endpoint,{method:'POST',headers,body});assert.equal(retry.status,200);assert.equal((await retry.json()).id,receipt.id);
  const snapshot=await (await fetch(base+'/api/admin/data')).json();
  assert.equal(snapshot.responses.length,1);assert.equal(snapshot.responses[0].id,receipt.id);assert.deepEqual(snapshot.responses[0].flow,answers.flow);
 } finally {await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
});
