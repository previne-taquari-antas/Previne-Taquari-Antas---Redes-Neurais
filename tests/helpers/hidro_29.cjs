function fixture({lon=-51,lat=-29,width=17,height=17,unit=.0002,l=5,r=11,b=5,t=11,id=1,split=false,reverse=false,duplicate=false,stream=false,open=false}){
 const p=(x,y)=>({lon:lon+x*unit,lat:lat+y*unit}),ring=(w,s,e,n)=>[p(w,s),p(e,s),p(e,n),p(w,n),p(w,s)],outer=ring(1,1,width-1,height-1),inner=ring(l,b,r,t),pieces=(coords,role,base)=>{let rings=split?[coords.slice(0,3),coords.slice(2)]:[coords];if(reverse)rings=rings.map(g=>g.slice().reverse()).reverse();return rings.map((geometry,j)=>({type:'way',ref:base+j,role,geometry}));};
 const outers=pieces(outer,'outer',id*10),inners=pieces(open?inner.slice(0,-1):inner,'inner',id*10+3),relation={type:'relation',id,tags:{type:'multipolygon',natural:'water',water:'river'},members:[...outers,...inners]},elements=[relation];
 if(duplicate)elements.push(...outers.map(m=>({type:'way',id:m.ref,tags:{natural:'water',water:'river'},geometry:m.geometry})));
 if(stream)elements.push({type:'way',id:id*10+8,tags:{waterway:'stream'},geometry:[p(l-2,(b+t)/2),p(r+2,(b+t)/2)]});
 return {osm:{elements},bbox:[lon,lat,lon+width*unit,lat+height*unit],width,height,hole:{l,r,b,t},relation};
}
module.exports={fixture};
