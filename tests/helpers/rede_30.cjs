const m=6371000*Math.PI/180;
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
function scene({lon=-51,lat=-29,kind='valid',variant=0,pop=3,closed=true,offset=.04,records=12}={}){
 const xy=(x,y=0)=>[lon+x/(m*Math.cos(lat*Math.PI/180)),lat+y/m],tags=[{},closed?{barrier:'gate',foot:'no'}:{},{}],ids=['a','gate','b'],props={highway:'residential',osm_node_ids:ids,osm_node_tags:tags};
 if(kind==='badTags')props.osm_node_tags=[[[{},tags[1],{}]],[tags[1]],{1:tags[1]},['invalid',tags[1],{}],[{},tags[1],{},{}]][variant%5];
 if(kind==='badIds')props.osm_node_ids=[['a','gate'],[['a','gate','b']],{0:'a',1:'gate',2:'b'},['a',{},'b'],['a',1.5,'b']][variant%5];
 if(kind==='aliases')props.node_ids=['a','different','b'];
 const road=f('LineString',[xy(0),xy(150),xy(300)],props);
 if(kind==='multi')road.geometry={type:'MultiLineString',coordinates:[road.geometry.coordinates,[xy(0,200),xy(300,200)]]},props.osm_node_ids=[ids,['c','d']],props.osm_node_tags=[tags,[{},{}]];
 if(kind==='multiBad')road.geometry={type:'MultiLineString',coordinates:[road.geometry.coordinates,[xy(0,200),xy(300,200)]]},props.osm_node_ids=[ids,['c','d']],props.osm_node_tags=variant%2?[tags]:[tags,{}];
 let roads=[road];if(kind==='drift')roads=Array.from({length:records},(_,j)=>f('LineString',[xy(j*offset),xy(100+j,100)],{highway:'residential',osm_node_ids:['shared','tip'+j]}));
 return {xy,road,data:{roads:fc(roads),buildings:fc([f('Point',xy(20),{population:pop})]),destinations:fc([f('Point',xy(280),{name:'Ponto',capacity:100,occupancy:0})]),flood:fc([f('Polygon',[[xy(0,-10),xy(40,-10),xy(40,10),xy(0,10),xy(0,-10)]])])}};
}
module.exports={scene,f,fc};
