// Input-contract regression: quantities must not coerce booleans or arrays.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const E=require('../assets/js/cenario_engine.js');
const out=process.argv[2]||'/workspace/scratch/revisao_32/rotas';fs.mkdirSync(out,{recursive:true});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties});
const fc=features=>({type:'FeatureCollection',features}),xy=x=>[-51+x/111320,-29];
const options={mode:'manual',allBuildings:true,speed:1,minutes:10,margin:0,snapMax:0,enforceCapacity:true,pointObjective:'balanced'};
const results=[],validResults=[];
for(const key of ['capacity','capacidade','occupancy','ocupacao','CAPACITY','CAPACIDADE','OCCUPANCY','OCUPACAO'])for(const enforceCapacity of [true,false])for(const value of [true,false,[],[0],[7],['7'],{}]){
 const normalized=key.toLowerCase(),portuguese=['capacidade','ocupacao'].includes(normalized),properties=portuguese?{capacidade:8,ocupacao:0}:{capacity:8,occupancy:0};delete properties[normalized];properties[key]=value;
 const data={roads:fc([f('LineString',[xy(0),xy(50)])]),buildings:fc([f('Point',xy(0),{population:1})]),destinations:fc([f('Point',xy(50),properties)])};
 let error=null,actual=null;try{const r=E.plan(data,{...options,enforceCapacity});actual={served:r.summary.served,destinations:r.destinations.map(d=>({capacity:d.capacity,occupancy:d.occupancy}))};}catch(e){error=e.message;}
 results.push({key,enforceCapacity,value,passed:!!error,error,actual});
}
for(const key of ['capacity','capacidade','occupancy','ocupacao','CAPACITY','CAPACIDADE','OCCUPANCY','OCUPACAO'])for(const enforceCapacity of [true,false,undefined])for(const value of [0,'0',7,' 7 ',null,'','   ']){
 const normalized=key.toLowerCase(),isCapacity=['capacity','capacidade'].includes(normalized),portuguese=['capacidade','ocupacao'].includes(normalized),properties=portuguese?{capacidade:8,ocupacao:0}:{capacity:8,occupancy:0};delete properties[normalized];properties[key]=value;
 const unknown=value==null||typeof value==='string'&&!value.trim(),expectedValue=unknown?null:Number(value),expectedServed=unknown&&enforceCapacity?0:isCapacity&&expectedValue===0?0:1;
 const data={roads:fc([f('LineString',[xy(0),xy(50)])]),buildings:fc([f('Point',xy(0),{population:1})]),destinations:fc([f('Point',xy(50),properties)])};
 let error=null;try{const o={...options};if(enforceCapacity===undefined)delete o.enforceCapacity;else o.enforceCapacity=enforceCapacity;const r=E.plan(data,o);A.equal(r.summary.served,expectedServed);A.equal(r.destinations[0][isCapacity?'capacity':'occupancy'],expectedValue);A.equal(r.summary.capacityVerified,!unknown);}catch(e){error=e.message;}
 validResults.push({key,enforceCapacity:enforceCapacity??'default',value,passed:!error,error});
}
const report={description:'One validation regression: 112 invalid-value variants and 168 valid/default controls; variants are not independent scientific planning scenarios.',results,validResults,failed:results.filter(r=>!r.passed).length+validResults.filter(r=>!r.passed).length};
fs.writeFileSync(path.join(out,'capacidade_report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
A.equal(report.failed,0,'Boolean/array quantities must be rejected');
