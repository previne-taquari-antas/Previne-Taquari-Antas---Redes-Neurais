// Deliberately small eligible sites on an asymmetric radial tree. The oracle
// enumerates every site subset and uses only the known tree's edge lengths.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),E=require('../assets/js/cenario_engine.js');
const out=process.argv[2]||'/workspace/scratch/revisao_33/rotas';fs.mkdirSync(out,{recursive:true});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
function distance(a,b){const r=Math.PI/180,h=Math.sin((b[1]-a[1])*r/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin((b[0]-a[0])*r/2)**2;return 12742000*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));}
let state=33270526;const seed=state,rnd=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296),ri=n=>Math.floor(rnd()*n),results=[],failures=[];
for(let trial=0;trial<36;trial++){
 const lat=-58+rnd()*116,lon=-150+rnd()*300,m=6371000*Math.PI/180,theta=rnd()*Math.PI,
   xy=(x,y)=>[lon+x/(m*Math.cos(lat*Math.PI/180)),lat+y/m],center=xy(0,0),
   arms=Array.from({length:4},(_,i)=>{const angle=theta+i*Math.PI/2,inner=22+ri(9),outer=54+ri(12);return {site:xy(inner*Math.cos(angle),inner*Math.sin(angle)),home:xy(outer*Math.cos(angle),outer*Math.sin(angle))};}),
   sites=[center,...arms.map(a=>a.site)],pop=trial%3===0?[1,3,11,120]:trial%3===1?[150,1,2,3]:[7,19,43,2],
   square=(p,size)=>{const dx=size/(m*Math.cos(lat*Math.PI/180)),dy=size/m;return f('Polygon',[[[p[0]-dx,p[1]-dy],[p[0]+dx,p[1]-dy],[p[0]+dx,p[1]+dy],[p[0]-dx,p[1]+dy],[p[0]-dx,p[1]-dy]]]);},
   data={roads:fc(arms.map((a,i)=>f('LineString',[center,a.site,a.home],{highway:'footway',foot:'designated',osm_node_ids:['center','site'+i,'home'+i]}))),
     buildings:fc([...arms.map((a,i)=>f('Point',a.home,{population:pop[i]})),f('Point',xy(120,120),{population:999999})]),
     flood:fc(arms.map(a=>square(a.home,.4))),eligible:fc(sites.map(p=>square(p,.2)))},
   speed=.7+rnd()*1.2,budget=trial%2?140:72,
   options={mode:'automatico',allBuildings:false,enforceCapacity:false,pointObjective:'balanced',destinationPriority:'coverage',speed,minutes:budget/speed/60,margin:0,snapMax:0,floodPenalty:1},
   inner=arms.map(a=>distance(center,a.site)),outer=arms.map(a=>distance(a.site,a.home)),
   durations=arms.map((a,i)=>sites.map((_,j)=>j===0?(inner[i]+outer[i])/speed:j===i+1?outer[i]/speed:(inner[i]+outer[i]+inner[j-1])/speed));
 function evaluate(mask){let people=0,total=0,count=0;for(let j=0;j<sites.length;j++)if(mask>>j&1)count++;for(let i=0;i<arms.length;i++){const sec=Math.min(...sites.map((_,j)=>mask>>j&1?durations[i][j]:Infinity));if(sec<=options.minutes*60+1e-7){people+=pop[i];total+=pop[i]*sec;}}return {mask,people,total,count};}
 const all=Array.from({length:32},(_,mask)=>evaluate(mask)).sort((a,b)=>b.people-a.people||a.count-b.count||a.total-b.total),base=all[0];
 const alternatives=[];
 for(let extra=0;extra<=2;extra++){
   const best=all.filter(a=>a.people===base.people&&a.count===base.count+extra).sort((a,b)=>a.total-b.total)[0];
   // Only request a useful additional-site alternative; the product omits any
   // alternative whose extra point cannot reduce walking.
   if(!best||extra&&best.total>=alternatives.at(-1).total-1e-6)break;
   alternatives.push(best);
 }
 try{
   const baseResult=E.plan(data,options);
   A.equal(baseResult.buildings[4].required,false);A.equal(baseResult.summary.people,pop.reduce((s,n)=>s+n,0));
   A.equal(baseResult.alternatives.length,alternatives.length);
   for(let extra=0;extra<alternatives.length;extra++){
     const expected=alternatives[extra],r=extra?E.plan(data,{...options,pointAlternative:extra}):baseResult;
     A.equal(r.summary.served,expected.people);A.equal(r.destinations.length,expected.count);A.equal(r.summary.selectedAlternative,extra);
     A(Math.abs(r.summary.meanWalkSeconds*expected.people-expected.total)<.003,'mean must weight each person rather than each building');
     for(const d of r.destinations)A(sites.some(s=>distance(d.p,s)<.01),'chosen point must lie inside an eligible micro-area');
   }
   results.push({trial,passed:true,latitude:lat,longitude:lon,population:pop,budgetMeters:budget,alternatives});
 }catch(e){results.push({trial,passed:false,error:e.message});failures.push({trial,error:e.message,alternatives,data,options});}
}
const report={seed,cases:36,failed:failures.length,description:'36 asymmetric four-arm trees with five tiny eligible areas; complete 32-subset oracle, contrasting household weights, a dry population decoy, and useful +1/+2 alternatives. Alternatives are checks within the same scenario, not extra cases.',results,failures};
fs.writeFileSync(path.join(out,'pontos_report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({seed,cases:report.cases,failed:report.failed,failures:failures.map(({data,options,...x})=>x)},null,2));if(failures.length)process.exitCode=1;
