import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openStore} from '../store.mjs';
import {newFlowAnswer,tendencyAxes} from '../public/flow-rules.mjs';

test('云数据库 JSONB 调整字段顺序后，同一答卷重试仍返回原编号',async()=>{
 const rows=[];
 const reorder=value=>Array.isArray(value)?value.map(reorder):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().reverse().map(key=>[key,reorder(value[key])])):value;
 const cloudClient={database:{from(){return {
  filters:[],select(){return this;},eq(key,value){this.filters.push([key,value]);return this;},limit(){return this;},insert(row){this.inserted=row;return this;},
  then(resolve,reject){
   if(this.inserted)rows.push(reorder(this.inserted));
   const data=this.inserted?[rows.at(-1)]:rows.filter(row=>this.filters.every(([key,value])=>row[key]===value));
   return Promise.resolve({data,error:null}).then(resolve,reject);
  }
 };}}};
 const store=openStore(':memory:',{cloudClient});
 const version=store.versions('initial')[0];
 const flow={...newFlowAnswer(),monitoring:['A','B','A'],tendencies:Object.fromEntries(tendencyAxes.map(([key])=>[key,50])),rejections:{hmi:{rejected:[],tags:[],note:'',none:true},h5:{rejected:[],tags:[],note:'',none:true}}};
 flow.visualFactors.q4={selectedCategories:['color'],descriptions:{color:['color_01']},unsure:false};
 flow.visualFactors.q8={selectedCategories:[],descriptions:{},unsure:true};
 const body={mode:'remote',submitterName:'JSONB重试验证',submissionKey:randomUUID(),answers:{groups:['A'],noGroup:false,styleGroups:['A','B','A'],images:[],reasons:{},marks:{},notes:{},graphic:'none',palette:'none',role:'',skipImages:true,flow}};
 const first=await store.submitAsync(version.id,body,true,true);
 assert.deepEqual(await store.submitAsync(version.id,body,true,true),{id:first.id,duplicate:true});
 assert.equal(rows.length,1);
 const changed=structuredClone(body);changed.answers.flow.tendencies.density=80;
 await assert.rejects(()=>store.submitAsync(version.id,changed,true,true),error=>error.status===409);
});
