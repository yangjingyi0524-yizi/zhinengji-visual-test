// Read-only by default. --submit-test writes one clearly labelled test response.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadEnvFile} from 'node:process';
import {randomUUID} from 'node:crypto';
import {newFlowAnswer,tendencyAxes} from '../public/flow-rules.mjs';
try {loadEnvFile(new URL('../.env',import.meta.url));} catch(error) {if(error.code!=='ENOENT')throw error;}
const {endpoint}=JSON.parse(await readFile(new URL('../cloud-config.json',import.meta.url),'utf8'));
const url=path=>endpoint+path+(path.includes('?')?'&':'?')+'sharecode=BVKHXSR4TY';
const headers={'Content-Type':'application/json',Origin:endpoint};
const session=await fetch(url('/api/session'));
const state=await session.json();
console.log(JSON.stringify({status:session.status,release:session.headers.get('x-survey-release'),runtime:session.headers.get('x-survey-runtime'),anonymousAdmin:state.admin}));
if(process.argv.includes('--submit-test')) {
assert.equal(session.headers.get('x-survey-runtime'),'cloud','Production has not reloaded the cloud runtime');
assert.equal(state.admin,false,'Public requests must not receive local administrator access');
assert.ok(process.env.ADMIN_PASSWORD,'Set ADMIN_PASSWORD in the process environment or ignored .env');
const login=await fetch(url('/api/admin/login'),{method:'POST',headers,body:JSON.stringify({password:process.env.ADMIN_PASSWORD})});
assert.equal(login.status,200,'Admin login must succeed');
const cookie=login.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
const name='线上提交修复验证-'+Date.now();
const flow={...newFlowAnswer(),controlFactors:['信息层级与重点突出','字体与数字的清晰度','信息密度与留白'],monitoring:['A','B','A'],monitoringFactors:['配色'],tendencies:Object.fromEntries(tendencyAxes.map(([key])=>[key,50])),noRejection:true};
const body=JSON.stringify({mode:'remote',submitterName:name,submissionKey:randomUUID(),answers:{groups:['A'],noGroup:false,styleGroups:['A','B','A'],images:[],reasons:{},marks:{},notes:{},graphic:'none',palette:'none',role:'',skipImages:true,flow}});
const route='/api/front/surveys/e5cbb60c-95c9-4858-8259-03b1acee9021/responses?test=1';
const submitted=await fetch(url(route),{method:'POST',headers,body});
const receipt=await submitted.json();
assert.equal(submitted.status,201,receipt.error);
const retry=await fetch(url(route),{method:'POST',headers,body});
assert.equal(retry.status,200);assert.equal((await retry.json()).id,receipt.id);
const admin=await fetch(url('/api/admin/data?includeTest=1'),{headers:{Cookie:cookie}});
assert.equal(admin.status,200);
const snapshot=await admin.json();
const row=snapshot.responses.find(item=>item.id===receipt.id);
assert.ok(row,'The response must be visible in the admin table');assert.deepEqual(row.flow,flow);
console.log(JSON.stringify({submitStatus:submitted.status,id:receipt.id,name,test:true,retryStatus:retry.status,adminVisible:true,fullAnswersSaved:true,totalResponses:snapshot.total}));

}
