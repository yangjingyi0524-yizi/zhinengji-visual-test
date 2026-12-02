import {test} from 'node:test';
import assert from 'node:assert/strict';
import {submissionDate,dateRangeError,inSubmissionRange} from '../public/date-range.mjs';

test('提交日期按北京时间筛选，包含结束日整天与跨 UTC 日边界',()=>{
  const range={from:'2026-12-02',to:'2026-12-02'};
  assert.equal(submissionDate('2026-12-01T16:00:00Z'),'2026-12-02');
  assert.equal(inSubmissionRange('2026-12-01T15:59:59.999Z',range),false);
  assert.equal(inSubmissionRange('2026-12-01T16:00:00Z',range),true);
  assert.equal(inSubmissionRange('2026-12-02T15:59:59.999Z',range),true);
  assert.equal(inSubmissionRange('2026-12-02T16:00:00Z',range),false);
  assert.equal(inSubmissionRange('2026-12-03T00:00:00Z',{from:'2026-12-02'}),true);
  assert.equal(inSubmissionRange('2026-12-01T00:00:00Z',{to:'2026-12-02'}),true);
  assert.equal(inSubmissionRange('bad',range),false);
  assert.equal(inSubmissionRange('bad',{}),true,'未筛选时保持全部原始数据');
});

test('错误范围和不存在的日期会被拒绝，清空范围恢复全部日期',()=>{
  for(const range of [{from:'bad'},{to:'2026-13-01'},{from:'2026-02-30'},
    {from:'2026-12-03',to:'2026-12-02'}]) assert.ok(dateRangeError(range));
  assert.equal(dateRangeError({from:'2026-12-02',to:'2026-12-02'}),'');
  assert.equal(dateRangeError({}),'');
});
