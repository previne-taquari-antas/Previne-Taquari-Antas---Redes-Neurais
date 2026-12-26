const {test}=require('node:test'),A=require('node:assert/strict'),T=require('../assets/js/cenario_terreno.js');
test('Four million raster cells retain union and hole boundaries',()=>{
 const n=2000,bbox=[-51,-30,-50.85,-29.85],dx=(bbox[2]-bbox[0])/n,dy=(bbox[3]-bbox[1])/n,p=(x,y)=>[bbox[0]+(x+.5)*dx,bbox[3]-(y+.5)*dy],rect=(a,b,c,d)=>[p(a,b),p(c,b),p(c,d),p(a,d),p(a,b)],feature=r=>({type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:r}}),area={type:'FeatureCollection',features:[feature([rect(0,0,1999,1999),rect(500,500,1499,1499)])]},start=performance.now(),mask=T.areaMask(n,n,bbox,area);
 A.equal(mask.reduce((s,x)=>s+x,0),3000000);A.equal(mask[500*n+500],0);A.equal(mask[1499*n+1499],0);A.equal(mask[1999*n+1999],1);console.log('mask4M_ms',Math.round(performance.now()-start));
});
