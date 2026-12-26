// Small automatic-point hypothesis: cycling topology + elevated chords cannot
// change lexicographic coverage/fewest sites/population-weighted walking time.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),E=require('../assets/js/cenario_engine.js');
const out=process.argv[2]||'/workspace/scratch/revisao_32/rotas';fs.mkdirSync(out,{recursive:true});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
function distance(a,b){const r=Math.PI/180,z=Math.sin((b[1]-a[1])*r/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin((b[0]-a[0])*r/2)**2;return 12742000*Math.atan2(Math.sqrt(z),Math.sqrt(1-z));}
let state=32092026;const seed=state,rnd=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296),ri=n=>Math.floor(rnd()*n),failures=[];
for(let trial=0;trial<48;trial++){
 const lat=-60+120*rnd(),lon=-150+300*rnd(),m=6371000*Math.PI/180,radius=40+ri(21),angle=rnd()*Math.PI,xy=(x,y)=>[lon+x/(m*Math.cos(lat*Math.PI/180)),lat+y/m],points=Array.from({length:10},(_,i)=>xy(radius*Math.cos(angle+i*Math.PI/5),radius*Math.sin(angle+i*Math.PI/5))),homes=[0,3,7],sites=[1,2,4,5,6,8,9],pop=[1+ri(3),10+ri(30),100+ri(200)],edges=[];
 for(let i=0;i<10;i++){edges.push({a:i,b:(i+1)%10,bridge:false});if(rnd()<.45)edges.push({a:i,b:(i+2)%10,bridge:true});}
 const roads=fc(edges.map(e=>f('LineString',[points[e.a],points[e.b]],{highway:'residential',osm_node_ids:['v'+e.a,'v'+e.b],...(e.bridge?{bridge:'yes',layer:1}:{})}))),d=Array.from({length:10},(_,a)=>Array.from({length:10},(_,b)=>a===b?0:Infinity));
 for(const {a,b}of edges)d[a][b]=d[b][a]=Math.min(d[a][b],distance(points[a],points[b]));for(let k=0;k<10;k++)for(let a=0;a<10;a++)for(let b=0;b<10;b++)d[a][b]=Math.min(d[a][b],d[a][k]+d[k][b]);
 const flood=fc(homes.map(h=>{const p=points[h],dx=.8/(m*Math.cos(lat*Math.PI/180)),dy=.8/m;return f('Polygon',[[[p[0]-dx,p[1]-dy],[p[0]+dx,p[1]-dy],[p[0]+dx,p[1]+dy],[p[0]-dx,p[1]+dy],[p[0]-dx,p[1]-dy]]]);}));
 const data={roads,flood,buildings:fc([...homes.map((h,i)=>f('Point',points[h],{population:pop[i]})),f('Point',points[5],{population:999999})])},options={mode:'automatico',allBuildings:false,speed:.6+rnd()*1.2,minutes:.15+rnd()*2,margin:0,snapMax:0,floodPenalty:1,enforceCapacity:false,pointObjective:'balanced',destinationPriority:'coverage'};
 let best={people:0,sites:0,total:0};for(let mask=0;mask<128;mask++){const selected=sites.filter((_,i)=>mask>>i&1);let people=0,total=0;for(let i=0;i<3;i++){const seconds=Math.min(...selected.map(j=>d[homes[i]][j]/options.speed));if(seconds<=options.minutes*60+1e-7){people+=pop[i];total+=pop[i]*seconds;}}if(people>best.people||people===best.people&&(selected.length<best.sites||selected.length===best.sites&&total<best.total))best={people,sites:selected.length,total};}
 try{const r=E.plan(data,options);A.equal(r.summary.people,pop.reduce((s,n)=>s+n,0));A.equal(r.summary.required,3);A.equal(r.buildings[3].required,false);A.equal(r.summary.served,best.people);A.equal(r.destinations.length,best.sites);if(best.people)A(Math.abs(r.summary.meanWalkSeconds*best.people-best.total)<.003);}
 catch(error){failures.push({trial,error:error.message,data,options,expected:best});}
}
const report={seed,cases:48,passed:48-failures.length,failed:failures.length,description:'New independent cycle/elevated-chord fixtures, complete subsets; three contrasting population weights and one dry high-population decoy.',failures};fs.writeFileSync(path.join(out,'pontos_report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,failures:failures.map(({data,options,...x})=>x)},null,2));if(report.failed)process.exitCode=1;
