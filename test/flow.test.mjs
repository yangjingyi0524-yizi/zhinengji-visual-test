import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newFlowAnswer,validFlow,flowReady,tendencyAxes,controlFactors,monitoringFactors} from '../public/flow-rules.mjs';

test('十题流程校验覆盖多选上限、滑块完成与排斥原因',()=>{
 const f=newFlowAnswer();
 assert.equal(validFlow(f),false);
 assert.equal(flowReady(3,f),false);
 f.controlFactors=controlFactors.slice(0,3);
 f.monitoring=['A','B','A'];
 f.monitoringFactors=monitoringFactors.slice(0,3);
 assert.equal(flowReady(8,f),false);
 f.tendencies=Object.fromEntries(tendencyAxes.map(([key])=>[key,50]));
 f.rejected=['R01']; f.rejectionReasons={R01:'不喜欢这种视觉表达'};
 assert.equal(validFlow(f),true);
 for(const step of [3,4,5,6,7,8,9]) assert.ok(flowReady(step,f));
 const invalid=structuredClone(f);invalid.controlFactors.push(controlFactors[3]);assert.equal(validFlow(invalid),false);
 const missing=structuredClone(f);delete missing.tendencies.density;assert.equal(validFlow(missing),false);
 const range=structuredClone(f);range.tendencies.density=101;assert.equal(validFlow(range),false);
 const reason=structuredClone(f);reason.rejectionReasons.R01=' ';assert.equal(validFlow(reason),false);
 const stale=structuredClone(f);stale.rejectionReasons.R02='多余原因';assert.equal(validFlow(stale),false);
 const none=structuredClone(f);none.noRejection=true;none.rejected=[];none.rejectionReasons={};assert.equal(validFlow(none),true);
});
