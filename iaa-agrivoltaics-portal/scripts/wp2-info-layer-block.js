const PLAN_UTILITY_SOLAR=[
  {id:'UTL-JD-01',name:'Marwar Utility Solar Yard',district:'Jodhpur',state:'Rajasthan',lat:26.32,lon:73.08,mw:40,layout:'fixed-ground',clearanceM:0.6,landAccess:'fenced-lease',agSurround:'crops within 400 m'},
  {id:'UTL-SL-01',name:'Solapur Open Field Array',district:'Solapur',state:'Maharashtra',lat:17.71,lon:75.92,mw:25,layout:'fixed-ground',clearanceM:0.45,landAccess:'developer-owned',agSurround:'fallow parcels adjacent'},
  {id:'UTL-JP-01',name:'Jaipur Discom Yard Demo',district:'Jaipur',state:'Rajasthan',lat:26.85,lon:75.82,mw:12,layout:'tracker',clearanceM:0.8,landAccess:'restricted-substation',agSurround:'limited perimeter strip'}
];
const PLAN_MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const PLAN_LOCATION_KINDS=[
  {id:'project',label:'Demo project'},
  {id:'district',label:'District profile'},
  {id:'agripv',label:'AgriPV registry site'},
  {id:'utility',label:'Utility solar (retrofit)'},
  {id:'custom',label:'Custom GPS'}
];
let infoLayer=null,infoLayerStatus='loading';
let planState={
  kind:'project',id:projects[0].id,assessment:'suitability',
  custom:{lat:26.24,lon:73.02,label:'Custom planning point',state:'Rajasthan'},
  plantType:'Elevated',
  shade:{arrayHeightM:3.5,rowPitchM:8,tiltDeg:26,arrayConfig:'1P',tracking:'fixed',monthIndex:5,hour:12,weather:'seasonal'},
  run:null
};
const planRound=(n,d=1)=>{const p=10**d;return Math.round(n*p)/p};
const planClamp01=n=>Math.max(0,Math.min(1,n));
const planKm=(a,b)=>{const rad=Math.PI/180,dLat=(b.lat-a.lat)*rad,dLon=(b.lon-a.lon)*rad,lat1=a.lat*rad,lat2=b.lat*rad,h=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;return 2*6371*Math.asin(Math.min(1,Math.sqrt(h)))};
const planPolicies=()=>resources.filter(r=>r.type==='Policy');
function ensureInfoLayer(){
  if(infoLayer||infoLayerStatus==='fetching')return;
  infoLayerStatus='fetching';
  fetch('data/information-layer.json').then(r=>{
    if(!r.ok)throw new Error('HTTP '+r.status);
    return r.json();
  }).then(data=>{
    infoLayer=data;infoLayerStatus='ready';
    if(state.route==='plan')render();
  }).catch(err=>{
    console.warn('Information Layer load failed',err);
    infoLayerStatus='error';
    if(state.route==='plan')render();
  });
}
function layerList(key){return (infoLayer&&Array.isArray(infoLayer[key]))?infoLayer[key]:[]}
function nearestShade(focus){
  if(!focus)return null;
  return [...shadeDistricts].sort((a,b)=>planKm(focus,a)-planKm(focus,b))[0]||null;
}
function layerStatePotential(stateName){
  if(!stateName)return null;
  const key=stateName.toLowerCase();
  return layerList('stateSolarPotential').find(s=>(s.state||'').trim().toLowerCase()===key)
    ||layerList('stateSolarPotential').find(s=>(s.state||'').toLowerCase().includes(key))||null;
}
function layerStatePolicy(stateName){
  if(!stateName)return null;
  const key=stateName.toLowerCase();
  return layerList('statePolicies').find(s=>(s.state||'').toLowerCase()===key)||null;
}
function layerMandis(stateName){
  if(!stateName)return [];
  const key=stateName.toLowerCase();
  return layerList('mandis').filter(m=>(m.state||'').toLowerCase()===key);
}
function layerReliability(stateName){
  if(!stateName)return [];
  const key=stateName.toLowerCase();
  return layerList('gridReliability').filter(r=>(r.state||'').toLowerCase()===key);
}
function layerUtilityCandidates(ctx){
  const fromLayer=layerList('utilitySolar').filter(u=>{
    if(ctx.districtName&&u.state===ctx.state){
      // keep statewide utility plants for the selected state
    }
    if(ctx.state)return (u.state||'').toLowerCase()===(ctx.state||'').toLowerCase();
    return true;
  });
  const near=fromLayer.map(u=>({...u,clearanceM:u.technology&&/tracker/i.test(u.technology)?0.8:0.55,layout:/tracker/i.test(u.technology||'')?'tracker':'fixed-ground',landAccess:'unknown-register',agSurround:'surrounding land use not verified',_km:planKm(ctx.focus,u)})).sort((a,b)=>a._km-b._km).slice(0,8);
  const demo=PLAN_UTILITY_SOLAR.filter(s=>!ctx.state||s.state===ctx.state).map(u=>({...u,_km:planKm(ctx.focus,u),source:'demo'}));
  return [...near,...demo.filter(d=>!near.some(n=>planKm(n,d)<2))];
}
function layerAgripvById(id){return layerList('agripvSites').find(s=>s.id===id)||null}
function layerUtilityById(id){return layerList('utilitySolar').find(s=>s.id===id)||PLAN_UTILITY_SOLAR.find(s=>s.id===id)||null}

function resolvePlanPlace(){
  if(planState.kind==='district'&&planState.id==='solapur-mh'){
    const shade=shadeDistricts.find(s=>s.id==='solapur-mh')||shadeDistricts[1];
    return{placeLabel:shade.name+' shading point',state:shade.state,districtName:null,focus:{lat:shade.lat,lon:shade.lon},project:null,district:null,shade,agripv:null,utility:null,layerSources:['shade-point']};
  }
  if(planState.kind==='district'){
    const district=districts.find(d=>d.id===planState.id)||districts[0];
    const shade=shadeDistricts.find(s=>s.name===district.id)||null;
    const focus=shade?{lat:shade.lat,lon:shade.lon}:district.id==='Pune'?{lat:18.72,lon:74.2}:{lat:26.24,lon:73.02};
    return{placeLabel:district.id+' district',state:district.state,districtName:district.id,focus,project:null,district,shade,agripv:null,utility:null,layerSources:['district-profile']};
  }
  if(planState.kind==='shade'){
    const shade=shadeDistricts.find(s=>s.id===planState.id)||shadeDistricts[1];
    return{placeLabel:shade.name+' shading point',state:shade.state,districtName:null,focus:{lat:shade.lat,lon:shade.lon},project:null,district:null,shade,agripv:null,utility:null,layerSources:['shade-point']};
  }
  if(planState.kind==='agripv'){
    const site=layerAgripvById(planState.id)||layerList('agripvSites')[0];
    if(!site){return{placeLabel:'AgriPV registry (loading)',state:'',districtName:null,focus:{lat:planState.custom.lat,lon:planState.custom.lon},project:null,district:null,shade:null,agripv:null,utility:null,layerSources:['agripv-registry']}}
    const focus={lat:site.lat,lon:site.lon};
    const shade=nearestShade(focus);
    const district=districts.find(d=>d.state===site.state)||null;
    return{placeLabel:site.name,state:site.state,districtName:district?district.id:null,focus,project:null,district,shade,agripv:site,utility:null,layerSources:['agripv-registry','state-solar-potential','mandi-directory']};
  }
  if(planState.kind==='utility'){
    const site=layerUtilityById(planState.id)||layerList('utilitySolar')[0]||PLAN_UTILITY_SOLAR[0];
    const focus={lat:site.lat,lon:site.lon};
    const shade=nearestShade(focus);
    const district=districts.find(d=>d.state===site.state)||null;
    return{placeLabel:site.name,state:site.state,districtName:site.district||(district?district.id:null),focus,project:null,district,shade,agripv:null,utility:site,layerSources:['utility-solar-tracker','state-solar-potential']};
  }
  if(planState.kind==='custom'){
    const focus={lat:+planState.custom.lat,lon:+planState.custom.lon};
    const shade=nearestShade(focus);
    const district=districts.find(d=>d.state===planState.custom.state)||null;
    return{placeLabel:planState.custom.label||'Custom GPS point',state:planState.custom.state||(shade?shade.state:''),districtName:district?district.id:null,focus,project:null,district,shade,agripv:null,utility:null,layerSources:['custom-gps','nearest-shade-proxy']};
  }
  const project=projects.find(p=>p.id===planState.id)||projects[0];
  const district=districts.find(d=>d.id===project.district)||null;
  const shade=shadeDistricts.find(s=>s.name===project.district)||null;
  return{placeLabel:project.name,state:project.state,districtName:project.district,focus:{lat:project.lat,lon:project.lon},project,district,shade,agripv:null,utility:null,layerSources:['demo-project']};
}
const localFeeders=name=>name?feeders.filter(f=>f.district===name):[];
const localFacilities=name=>name?facilities.filter(f=>f.district===name):[];
const localSubs=name=>name?subs.filter(s=>s.district===name):[];
const localProjects=name=>name?projects.filter(p=>p.district===name):[];

function planSuitability(ctx){
  const overlays=[],rows=[];
  const pot=layerStatePotential(ctx.state);
  const ghi=ctx.district?.ghi??ctx.shade?.ghi??(pot?Math.min(6.2,4.8+(pot.solarGw||0)/80):null);
  if(ghi==null&&!ctx.district&&!ctx.shade&&!pot)return{id:'suitability',title:'Site suitability',summary:'No district, shading or state solar potential to score.',status:'blocked',rows:[],overlays:[],method:'Provisional MCDA · unsigned weights'};
  const solarScore=ghi==null?null:planClamp01((ghi-4.5)/1.5);
  rows.push({id:'solar',label:'Solar resource',value:ghi==null?null:(planRound(ghi,2)+' kWh/m²/day'+(pot?' · state potential '+(pot.solarGw??'?')+' GW':'')),status:ctx.district||ctx.shade?'data-driven':(pot?'indicative':'gap'),note:pot?'State solar potential from Information Layer (State-potential.csv). GHI may be district/shade or inferred.':'Higher GHI raises the provisional solar criterion.',weight:PLAN_WEIGHTS.solar,score:solarScore==null?null:planRound(solarScore,2)});
  const feedersHere=localFeeders(ctx.districtName);let gridScore=null;
  if(feedersHere.length){const headrooms=feedersHere.map(f=>(f.capacity-f.load)/f.capacity);gridScore=planClamp01(headrooms.reduce((a,b)=>a+b,0)/headrooms.length);rows.push({id:'grid',label:'Feeder headroom',value:planRound(gridScore*100)+'% average spare capacity',status:'indicative',note:'Proxy only. Not a hosting-capacity study.',weight:PLAN_WEIGHTS.grid,score:planRound(gridScore,2)})}
  else{
    const rel=layerReliability(ctx.state);
    if(rel.length){
      const avg=rel.filter(r=>r.saifi!=null).reduce((a,r)=>a+r.saifi,0)/Math.max(1,rel.filter(r=>r.saifi!=null).length);
      gridScore=planClamp01(1-Math.min(avg,20)/20);
      rows.push({id:'grid',label:'City reliability proxy',value:'Mean SAIFI '+planRound(avg,2)+' ('+rel.length+' city rows)',status:'indicative',note:'From Information Layer city SAIFI/SAIDI sheet. Not feeder hosting capacity.',weight:PLAN_WEIGHTS.grid,score:planRound(gridScore,2)});
    }else rows.push({id:'grid',label:'Feeder headroom',value:null,status:'gap',note:'No feeder or city reliability row for this place.',weight:PLAN_WEIGHTS.grid,score:null});
  }
  const landScore=ctx.district?planClamp01(1-ctx.district.slope/8):(ctx.agripv?0.55:null);
  rows.push({id:'land',label:'Land / slope',value:ctx.district?ctx.district.slope+'° typical slope, '+ctx.district.soil:(ctx.agripv?'AgriPV registry site · parcel attributes not attached':null),status:ctx.district?'indicative':(ctx.agripv?'indicative':'gap'),note:ctx.district?'Sample district attributes. Not a parcel contiguity layer.':(ctx.agripv?'Site is registered dual-use; LULC parcel screen still required.':'No district land profile.'),weight:PLAN_WEIGHTS.land,score:landScore==null?null:planRound(landScore,2)});
  const rain=ctx.district?.rain??ctx.shade?.rain??null,climateScore=rain==null?null:planClamp01(1-Math.abs(rain-650)/650);
  rows.push({id:'climate',label:'Agro-climate fit',value:rain==null?null:rain+' mm rain · '+(ctx.district?.zone??ctx.shade?.name??'proxy location'),status:rain==null?'gap':'indicative',note:'Distance from a mid-range rainfall band. Screening only.',weight:PLAN_WEIGHTS.climate,score:climateScore==null?null:planRound(climateScore,2)});
  const facs=localFacilities(ctx.districtName);let marketScore=null;
  if(facs.length){const nearest=Math.min(...facs.map(f=>planKm(ctx.focus,f)));marketScore=planClamp01(1-nearest/40);rows.push({id:'market',label:'Nearest market facility',value:planRound(nearest,1)+' km straight line',status:'indicative',note:'Travel time not modelled.',weight:PLAN_WEIGHTS.market,score:planRound(marketScore,2)})}
  else{
    const mandis=layerMandis(ctx.state);
    if(mandis.length){marketScore=planClamp01(0.45+Math.min(mandis.length,8)*0.04);rows.push({id:'market',label:'State mandi directory',value:mandis.length+' APMC rows in '+ctx.state,status:'indicative',note:'Information Layer mandi directory has no coordinates yet — proximity not computed.',weight:PLAN_WEIGHTS.market,score:planRound(marketScore,2)})}
    else rows.push({id:'market',label:'Nearest market facility',value:null,status:'gap',note:'No facility or mandi row for this place.',weight:PLAN_WEIGHTS.market,score:null});
  }
  const usable=rows.filter(r=>r.score!=null&&r.weight!=null),weightSum=usable.reduce((a,r)=>a+(r.weight||0),0);
  const blended=weightSum>0?usable.reduce((a,r)=>a+(r.score||0)*(r.weight||0),0)/weightSum:null;
  const color=blended==null?'#6b7280':blended>=.7?'#1f6b45':blended>=.45?'#b7791f':'#9a3412';
  overlays.push({type:'circle',id:'suitability-ring',lat:ctx.focus.lat,lon:ctx.focus.lon,radiusM:18000,color,fillOpacity:.22,label:blended==null?'Suitability withheld':'Provisional suitability '+planRound(blended*100)+'%'});
  overlays.push({type:'marker',id:'suitability-focus',lat:ctx.focus.lat,lon:ctx.focus.lon,color,kind:'focus',label:ctx.placeLabel,detail:blended==null?'Score withheld':'Provisional '+planRound(blended*100)+'%'});
  return{id:'suitability',title:'Site suitability',summary:blended==null?'Not enough criteria to blend. Gaps stay empty.':'Provisional screening score '+planRound(blended*100)+'% using unsigned weights. Not a feasibility approval.',status:usable.length>=3?'ready':usable.length?'partial':'blocked',rows,overlays,method:'Provisional MCDA · solar, grid, land, climate, market · Information Layer where loaded'};
}

function planGrid(ctx){
  const feedersHere=localFeeders(ctx.districtName),subsHere=localSubs(ctx.districtName),overlays=[],rows=[];
  const rel=layerReliability(ctx.state);
  if(!feedersHere.length&&!rel.length)return{id:'grid',title:'Grid readiness',summary:'No agricultural feeder or city reliability row in this place. Hosting capacity cannot be screened.',status:'blocked',rows:[{id:'none',label:'Feeders',value:null,status:'gap',note:'A feeder from another district is not substituted.'}],overlays:[{type:'marker',id:'grid-focus',lat:ctx.focus.lat,lon:ctx.focus.lon,color:'#6b7280',kind:'focus',label:ctx.placeLabel,detail:'No feeder'}],method:'Feeder headroom proxy · not a load-curve hosting study'};
  for(const feeder of feedersHere){
    const headroom=feeder.capacity-feeder.load,ratio=headroom/feeder.capacity,color=ratio>=.35?'#1f6b45':ratio>=.2?'#b7791f':'#9a3412';
    rows.push({id:feeder.id,label:feeder.name,value:'Load '+feeder.load+' MW / capacity '+feeder.capacity+' MW · headroom '+planRound(headroom,2)+' MW',status:'indicative',note:'SAIDI '+feeder.saidi+' min · SAIFI '+feeder.saifi+'. Not approved export capacity.',score:planRound(ratio,2)});
    overlays.push({type:'circle',id:'feeder-ring-'+feeder.id,lat:feeder.lat,lon:feeder.lon,radiusM:4500+ratio*4000,color,fillOpacity:.18,label:feeder.name+': '+planRound(headroom,2)+' MW spare'});
    overlays.push({type:'marker',id:'feeder-'+feeder.id,lat:feeder.lat,lon:feeder.lon,color,kind:'feeder',label:feeder.name,detail:planRound(ratio*100)+'% spare'});
    if(ctx.project||ctx.agripv||ctx.utility)overlays.push({type:'line',id:'feeder-link-'+feeder.id,from:[ctx.focus.lat,ctx.focus.lon],to:[feeder.lat,feeder.lon],color,label:planRound(planKm(ctx.focus,feeder),1)+' km to '+feeder.name,dash:true});
  }
  for(const sub of subsHere){
    overlays.push({type:'marker',id:'sub-'+sub.id,lat:sub.lat,lon:sub.lon,color:'#7c3aed',kind:'substation',label:sub.name,detail:sub.voltage+' · '+sub.loading+'% loading'});
    rows.push({id:sub.id,label:sub.name,value:sub.voltage+', '+sub.capacity+' MVA, loading '+sub.loading+'%',status:'data-driven',note:'Substation register row. No feeder-to-substation network analysis yet.'});
  }
  if(!feedersHere.length&&rel.length){
    for(const r of rel.slice(0,6)){
      rows.push({id:'rel-'+r.city+'-'+r.discom,label:r.city+' · '+r.discom,value:'SAIFI '+r.saifi+' · SAIDI '+r.saidi,status:'indicative',note:'City reliability from Information Layer ('+r.month+' '+r.year+'). Not a feeder hosting study.'});
    }
    overlays.push({type:'marker',id:'grid-focus',lat:ctx.focus.lat,lon:ctx.focus.lon,color:'#b7791f',kind:'focus',label:ctx.placeLabel,detail:rel.length+' reliability rows'});
  }
  return{id:'grid',title:'Grid readiness',summary:feedersHere.length?feedersHere.length+' feeder(s) screened on load versus capacity.':rel.length+' city reliability row(s) from the Information Layer. Feeder GIS still pending in the Layer 1 tracker.',status:feedersHere.length?'partial':'partial',rows,overlays,method:'Feeder headroom and/or city SAIFI/SAIDI · hosting capacity still require CSTEP/TERI'};
}

function planModels(ctx){
  const overlays=[];
  if(!ctx.shade)return{id:'models',title:'Model selection',summary:(ctx.districtName||'This place')+' has no shading location, so crop/fodder light bands are withheld.',status:'blocked',rows:[{id:'shade',label:'Shade screening',value:null,status:'gap',note:'Attach a shade district or choose a place near Jodhpur/Solapur shade points.'}],overlays:[{type:'marker',id:'model-focus',lat:ctx.focus.lat,lon:ctx.focus.lon,color:'#6b7280',kind:'focus',label:ctx.placeLabel,detail:'Shade unavailable'}],method:'IAA-SHADE-0.1-screening'};
  const prev={...shadeInput};Object.assign(shadeInput,{districtId:ctx.shade.id,...planState.shade});
  const result=shadeCompute();Object.assign(shadeInput,prev);
  const matches=shadeMatches(result);
  const rows=matches.map(m=>({id:m.name,label:m.name,value:m.fit+' · '+m.season,status:'indicative',note:m.type+' band against '+PLAN_MONTHS[planState.shade.monthIndex]+' shade '+result.daytimeShade+'% and DLI '+planRound(result.dli,2)+'.'}));
  rows.unshift({id:'plant-type',label:'Plant type input',value:planState.plantType,status:'data-driven',note:'From planning inputs (Agrivoltaics project information sheet).'});
  const good=matches.filter(m=>m.fit==='good'||m.fit==='marginal');
  overlays.push({type:'circle',id:'model-shade',lat:ctx.focus.lat,lon:ctx.focus.lon,radiusM:9000,color:'#0f766e',fillOpacity:.16,label:result.daytimeShade+'% daytime shade · DLI '+planRound(result.dli,1)});
  good.slice(0,4).forEach((match,index)=>{const angle=(-40+index*28)*(Math.PI/180);overlays.push({type:'marker',id:'model-'+index,lat:ctx.focus.lat+Math.cos(angle)*.08,lon:ctx.focus.lon+Math.sin(angle)*.08,color:match.fit==='good'?'#0f766e':'#b7791f',kind:'model',label:match.name,detail:match.fit})});
  return{id:'models',title:'Model selection',summary:good.length?good.length+' crop/fodder bands clear marginal or better under the current array settings.':'No band cleared the marginal threshold for these array settings.',status:'ready',rows,overlays,method:'IAA-SHADE-0.1-screening · '+PLAN_MONTHS[planState.shade.monthIndex]+' · '+planState.shade.arrayConfig+'/'+planState.shade.tracking+' · '+planState.plantType};
}

function planMarket(ctx){
  const facs=localFacilities(ctx.districtName),overlays=[{type:'marker',id:'market-focus',lat:ctx.focus.lat,lon:ctx.focus.lon,color:'#1f4d3a',kind:'focus',label:ctx.placeLabel,detail:'Origin'}],rows=[];
  for(const type of PLAN_FACILITY_TYPES){
    const matches=facs.filter(f=>f.type===type);
    if(!matches.length){rows.push({id:type,label:type,value:null,status:'gap',note:'No '+type.toLowerCase()+' in the '+(ctx.districtName||'current')+' sample.'});continue}
    const nearest=[...matches].sort((a,b)=>planKm(ctx.focus,a)-planKm(ctx.focus,b))[0],km=planRound(planKm(ctx.focus,nearest),1);
    rows.push({id:type,label:type,value:nearest.name+' · '+km+' km',status:'indicative',note:nearest.capacity+'. Straight-line only. Travel time needs a licensed network.'});
    overlays.push({type:'marker',id:'fac-'+nearest.id,lat:nearest.lat,lon:nearest.lon,color:'#0f766e',kind:'facility',label:nearest.name,detail:type+' · '+km+' km'});
    overlays.push({type:'line',id:'market-line-'+nearest.id,from:[ctx.focus.lat,ctx.focus.lon],to:[nearest.lat,nearest.lon],color:'#0f766e',label:km+' km'});
    overlays.push({type:'circle',id:'market-ring-'+nearest.id,lat:nearest.lat,lon:nearest.lon,radiusM:Math.max(2500,km*180),color:'#0f766e',fillOpacity:.08,label:nearest.name});
  }
  const mandis=layerMandis(ctx.state);
  if(mandis.length){
    rows.push({id:'mandi-dir',label:'APMC mandi directory',value:mandis.slice(0,5).map(m=>m.name+' ('+m.city+')').join('; ')+(mandis.length>5?' … +'+(mandis.length-5):''),status:'data-driven',note:'Information Layer india-mandi-directory.csv · '+mandis.length+' rows in '+ctx.state+'. Coordinates not yet attached.'});
  }
  const ready=rows.filter(r=>r.status!=='gap').length;
  return{id:'market',title:'Market access',summary:ready?ready+' market signal(s) from facilities and/or mandi directory. Missing types stay empty.':'No market facilities in this place.',status:ready?'partial':'blocked',rows,overlays,method:'Haversine proximity + Information Layer mandi directory'};
}

function planSchemes(ctx){
  const policy=planPolicies().find(p=>p.state===ctx.state)||null;
  const nodal=layerStatePolicy(ctx.state);
  const overlays=[{type:'circle',id:'scheme-district',lat:ctx.focus.lat,lon:ctx.focus.lon,radiusM:22000,color:'#1d4ed8',fillOpacity:.1,label:ctx.state+' scheme geography'}];
  const rows=[
    {id:'ref',label:'Policy reference',value:policy?.title??(nodal?nodal.policy:null),status:(policy||(nodal&&nodal.policy))?'indicative':'gap',note:policy?policy.body:(nodal?'Nodal agency '+(nodal.nodal||'')+' from Information Layer tracker.':'No reference note for this state.')},
    {id:'nodal',label:'State nodal agency',value:nodal?.nodal??null,status:nodal?'data-driven':'gap',note:'From IAA Layer 1 policy tracker.'},
    {id:'kusum',label:'PM-KUSUM geography',value:null,status:'gap',note:'Programme geography overlay not in the sample register. Layer 1 tracker still lists feeder requests as Not Started.'},
    {id:'nrlm',label:'NRLM / MGNREGA convergence',value:ctx.district?ctx.district.shg+' SHGs recorded':null,status:ctx.district?'indicative':'gap',note:'SHG count is a proxy presence signal, not eligibility.'},
    {id:'eligibility',label:'Subsidy eligibility',value:null,status:'gap',note:'A reference note is not an entitlement.'}
  ];
  if(policy||nodal)overlays.push({type:'marker',id:'scheme-marker',lat:ctx.focus.lat,lon:ctx.focus.lon,color:'#1d4ed8',kind:'scheme',label:policy?.title||nodal?.nodal||ctx.state,detail:ctx.state});
  return{id:'schemes',title:'Scheme convergence',summary:(policy||nodal)?'Policy/nodal signal for '+ctx.state+' linked. Eligibility and PM-KUSUM polygons remain gaps.':'No scheme geography for this place yet.',status:(policy||nodal)?'partial':'blocked',rows,overlays,method:'Institutional layer mapping · Information Layer policy tracker + sample references'};
}

function planRetrofit(ctx){
  const sites=localProjects(ctx.districtName);
  const utilities=layerUtilityCandidates(ctx);
  const overlays=[],rows=[];
  rows.push({id:'method',label:'Agreed retrofit method',value:'Illustrative layout / clearance / land-access screen',status:'indicative',note:'Unsigned. CSTEP/TERI/NSEFI method register still required before evidence use.'});
  if(ctx.agripv){
    rows.push({id:ctx.agripv.id,label:ctx.agripv.name,value:'Already agrivoltaic · '+(ctx.agripv.capacityMw??'?')+' MW · '+ctx.agripv.city,status:'data-driven',note:'From AgriPV_Sites_India.kml Information Layer. Not a blank plant awaiting retrofit.'});
    overlays.push({type:'marker',id:'retro-apv',lat:ctx.agripv.lat,lon:ctx.agripv.lon,color:'#345ae8',kind:'project',label:ctx.agripv.name,detail:'AgriPV registry'});
  }
  for(const site of sites){
    rows.push({id:site.id,label:site.name,value:'Already agrivoltaic · '+site.type+' · '+site.status,status:'data-driven',note:'Existing dual-use site — not a blank solar plant awaiting retrofit.'});
    overlays.push({type:'marker',id:'retro-'+site.id,lat:site.lat,lon:site.lon,color:'#345ae8',kind:'project',label:site.name,detail:'Already agrivoltaic'});
  }
  for(const u of utilities){
    const clearanceOk=(u.clearanceM??0.5)>=0.7, accessOk=u.landAccess!=='restricted-substation', layoutOk=u.layout!=='tracker';
    const score=(clearanceOk?1:0)+(accessOk?1:0)+(layoutOk?1:0);
    const band=score>=3?'promising':score===2?'marginal':'constrained';
    const km=u._km!=null?planRound(u._km,1):planRound(planKm(ctx.focus,u),1);
    rows.push({id:u.id,label:u.name,value:(u.mw??'?')+' MW · '+(u.layout||'fixed')+' · '+km+' km · '+band,status:'indicative',note:(u.source||'Information Layer utility solar')+'. Land access: '+(u.landAccess||'unknown')+'.',score:score/3});
    overlays.push({type:'marker',id:'util-'+u.id,lat:u.lat,lon:u.lon,color:band==='promising'?'#1f6b45':band==='marginal'?'#b7791f':'#9a3412',kind:'facility',label:u.name,detail:band+' retrofit screen'});
    overlays.push({type:'circle',id:'util-ring-'+u.id,lat:u.lat,lon:u.lon,radiusM:3500+score*1200,color:band==='promising'?'#1f6b45':'#b7791f',fillOpacity:.12,label:u.name});
  }
  if(!sites.length&&!utilities.length&&!ctx.agripv){
    overlays.push({type:'marker',id:'retro-focus',lat:ctx.focus.lat,lon:ctx.focus.lon,color:'#6b7280',kind:'focus',label:ctx.placeLabel,detail:'No retrofit candidates'});
    rows.push({id:'none',label:'Utility-scale inventory',value:null,status:'gap',note:infoLayerStatus==='ready'?'No utility plant near this place in the extract.':'Information Layer still loading or unavailable.'});
  }
  const candidate=utilities.length;
  return{id:'retrofit',title:'Retrofit',summary:candidate?candidate+' utility site(s) screened (Information Layer tracker + demo yards). Existing AgriPV sites listed separately.':'No retrofit candidates in this place.',status:candidate||ctx.agripv?'partial':'blocked',rows,overlays,method:'Illustrative layout/clearance/land-access screen · Global Solar Power Tracker extract'};
}


function planInputKey(){
  return JSON.stringify({kind:planState.kind,id:planState.id,shade:planState.shade,custom:planState.custom,plantType:planState.plantType});
}
function planInputsDirty(){
  if(!planState.run)return true;
  return planState.run.inputKey!==planInputKey();
}
function runPlanAssessment(){
  const bundle=buildPlanBundle();
  planState.run={
    at:new Date().toISOString(),
    inputKey:planInputKey(),
    kind:planState.kind,
    id:planState.id,
    shade:JSON.parse(JSON.stringify(planState.shade)),
    custom:JSON.parse(JSON.stringify(planState.custom)),
    plantType:planState.plantType,
    placeLabel:bundle.placeLabel,
    state:bundle.state,
    districtName:bundle.districtName||'',
    bundle
  };
  return planState.run;
}
function planActiveBundle(){
  return planState.run&&planState.run.bundle?planState.run.bundle:buildPlanBundle();
}

function buildPlanBundle(){
  const ctx=resolvePlanPlace();
  const assessments={suitability:planSuitability(ctx),grid:planGrid(ctx),models:planModels(ctx),market:planMarket(ctx),schemes:planSchemes(ctx),retrofit:planRetrofit(ctx)};
  const lines=a=>a.rows.map(r=>r.label+': '+(r.value??'Withheld')+' ['+r.status+'] — '+r.note).join('\\n');
  const layerNote=(ctx.layerSources||[]).join(', ')||'none';
  const reportSections=[
    {title:'Location profile',body:ctx.placeLabel+', '+ctx.state+'. Focus '+planRound(ctx.focus.lat,4)+', '+planRound(ctx.focus.lon,4)+'. Location kind: '+planState.kind+'. Layer inputs: '+layerNote+'.'},
    {title:'Agricultural profile',body:ctx.project?ctx.project.crop+', '+ctx.project.season+', yield '+(ctx.project.yield??'unavailable')+' t/ha.':ctx.agripv?'Registered AgriPV site in '+ctx.agripv.city+', capacity '+(ctx.agripv.capacityMw??'unavailable')+' MW.':ctx.district?ctx.district.zone+'; irrigation '+ctx.district.irrigation+'; fodder balance '+(ctx.district.supply-ctx.district.demand)+' t.':'District agriculture profile unavailable.'},
    {title:'Energy and grid profile',body:lines(assessments.grid)},
    {title:'Existing renewable energy',body:lines(assessments.retrofit)},
    {title:'Market and value chain',body:lines(assessments.market)},
    {title:'Livelihoods',body:ctx.district?ctx.district.fpo+' FPOs, '+ctx.district.shg+' SHGs.':'Livelihood counts unavailable.'},
    {title:'Policies and schemes',body:lines(assessments.schemes)},
    {title:'Potential models',body:assessments.models.summary+'\\n'+lines(assessments.models)+'\\nArray: height '+planState.shade.arrayHeightM+' m, pitch '+planState.shade.rowPitchM+' m, tilt '+planState.shade.tiltDeg+'°, '+PLAN_MONTHS[planState.shade.monthIndex]+', plant type '+planState.plantType+'.'},
    {title:'Indicative suitability',body:assessments.suitability.summary+'\\n'+lines(assessments.suitability)},
    {title:'Retrofit opportunities',body:assessments.retrofit.summary},
    {title:'Enabling conditions',body:ctx.district?'Irrigation '+ctx.district.irrigation+'; feeders '+localFeeders(ctx.districtName).length+'; facilities '+localFacilities(ctx.districtName).length+'.':'Enabling conditions limited to registry/GPS inputs and nearest shade proxy.'},
    {title:'Data gaps',body:Object.values(assessments).flatMap(a=>a.rows.filter(r=>r.status==='gap').map(r=>a.title+': '+r.label)).join('\\n')||'No gaps recorded.'},
    {title:'Further assessment',body:'Field verification is required for every gap and every indicative proxy before design, subsidy, or investment decisions. Information Layer tracker still marks many feeder GIS requests as Not Started.'}
  ];
  return{...ctx,assessments,reportSections,plantType:planState.plantType};
}

function planStatusClass(s){return s==='data-driven'||s==='ready'?'ok':s==='indicative'||s==='partial'?'warn':'gap'}

function drawPlanOverlays(overlays){
  if(!window.mapEngine)return;
  if(!window.planOverlayGroup){window.planOverlayGroup=L.layerGroup().addTo(window.mapEngine.map)}
  window.planOverlayGroup.clearLayers();
  (overlays||[]).forEach(o=>{
    if(o.type==='circle')L.circle([o.lat,o.lon],{radius:o.radiusM,color:o.color,weight:2,fillColor:o.color,fillOpacity:o.fillOpacity||.15}).addTo(window.planOverlayGroup).bindTooltip(o.label);
    else if(o.type==='line')L.polyline([o.from,o.to],{color:o.color,weight:2,dashArray:o.dash?'6 6':null}).addTo(window.planOverlayGroup).bindTooltip(o.label);
    else if(o.type==='marker'){
      const icon=L.divIcon({className:'custom-pin',html:'<div style="background:'+o.color+'">'+(o.kind==='feeder'?'F':o.kind==='substation'?'S':o.kind==='facility'?'●':o.kind==='project'?'P':'◈')+'</div>',iconSize:[30,30],iconAnchor:[15,15]});
      L.marker([o.lat,o.lon],{icon,title:o.label}).addTo(window.planOverlayGroup).bindTooltip(o.label+(o.detail?' · '+o.detail:''),{direction:'top'});
    }
  });
}

function clearPlanOverlays(){if(window.planOverlayGroup)window.planOverlayGroup.clearLayers()}

function openPlanFromExplorer(){
  const p=currentProject();
  if(state.route==='district'||state.route==='livestock'||state.route==='map'){
    const d=state.district||p.district;
    if(d==='Solapur'){planState.kind='district';planState.id='solapur-mh'}
    else{planState.kind='district';planState.id=d}
  }else{planState.kind='project';planState.id=p.id}
  planState.assessment='suitability';
  planState.run=null;
  navigate('plan');
}

function planLocationInputsHtml(){
  const agripv=layerList('agripvSites');
  const utilities=[...layerList('utilitySolar'),...PLAN_UTILITY_SOLAR];
  const layerBadge=infoLayerStatus==='ready'
    ?`<span class="badge ok">Information Layer loaded · ${agripv.length} AgriPV · ${layerList('utilitySolar').length} utility · ${layerList('mandis').length} mandis</span>`
    :(infoLayerStatus==='error'?`<span class="badge gap">Information Layer missing — demo inputs only</span>`:`<span class="badge warn">Loading Information Layer…</span>`);
  let placeFields='';
  if(planState.kind==='project'){
    placeFields=`<label class="field">Project<select id="plan-project">${projects.map(p=>`<option value="${p.id}" ${planState.id===p.id?'selected':''}>${E(p.name)}</option>`).join('')}</select></label>`;
  }else if(planState.kind==='district'){
    placeFields=`<label class="field">District<select id="plan-district">${districts.map(d=>`<option value="${d.id}" ${planState.id===d.id?'selected':''}>${E(d.id)} · ${E(d.state)}</option>`).join('')}<option value="solapur-mh" ${planState.id==='solapur-mh'?'selected':''}>Solapur (shade)</option></select></label>`;
  }else if(planState.kind==='agripv'){
    placeFields=agripv.length
      ?`<label class="field">AgriPV registry site<select id="plan-agripv">${agripv.map(s=>`<option value="${s.id}" ${planState.id===s.id?'selected':''}>${E(s.name)} · ${E(s.state)}${s.capacityMw!=null?' · '+s.capacityMw+' MW':''}</option>`).join('')}</select></label>`
      :`<p class="small muted">Waiting for AgriPV_Sites_India.kml extract…</p>`;
  }else if(planState.kind==='utility'){
    placeFields=utilities.length
      ?`<label class="field">Utility solar site<select id="plan-utility">${utilities.map(s=>`<option value="${s.id}" ${planState.id===s.id?'selected':''}>${E(s.name)} · ${E(s.state)}${s.mw!=null?' · '+s.mw+' MW':''}</option>`).join('')}</select></label>`
      :`<p class="small muted">Waiting for utility solar extract…</p>`;
  }else if(planState.kind==='custom'){
    placeFields=`
      <label class="field">Point label<input id="plan-custom-label" type="text" value="${E(planState.custom.label)}"></label>
      <label class="field">State<input id="plan-custom-state" type="text" value="${E(planState.custom.state)}"></label>
      <div class="formgrid" style="grid-template-columns:1fr 1fr;gap:10px">
        <label class="field">Latitude<input id="plan-custom-lat" type="number" step="0.0001" value="${planState.custom.lat}"></label>
        <label class="field">Longitude<input id="plan-custom-lon" type="number" step="0.0001" value="${planState.custom.lon}"></label>
      </div>`;
  }
  return `${layerBadge}
      <label class="field section">Location input
        <select id="plan-kind">${PLAN_LOCATION_KINDS.map(k=>`<option value="${k.id}" ${planState.kind===k.id?'selected':''}>${k.label}</option>`).join('')}</select>
      </label>
      ${placeFields}
      <label class="field">Plant type
        <select id="plan-plant-type">
          ${['Elevated','Vertical','Greenhouse-integrated','Interspace / ground','Other'].map(t=>`<option value="${t}" ${planState.plantType===t?'selected':''}>${t}</option>`).join('')}
        </select>
      </label>`;
}

function plan(){
  ensureInfoLayer();
  const draft=buildPlanBundle();
  const hasRun=!!planState.run;
  const dirty=planInputsDirty();
  const bundle=hasRun?planState.run.bundle:draft;
  if(planState.assessment!=='report'&&!bundle.assessments[planState.assessment])planState.assessment='suitability';
  const isReport=planState.assessment==='report';
  const active=isReport?null:bundle.assessments[planState.assessment];
  const shadeDisabled=!draft.shade;
  const generated=hasRun?planState.run.at:null;
  if(!isReport&&active)setTimeout(()=>drawPlanOverlays(active.overlays),40);
  else setTimeout(()=>drawPlanOverlays([]),40);
  const reportHtml=bundle.reportSections.map(s=>`<section class="plan-report-section"><h3>${E(s.title)}</h3><p>${E(s.body).split('\\n').join('<br>')}</p></section>`).join('');
  const datasetLines=Object.values(bundle.assessments).map(a=>{
    const used=a.rows.filter(r=>r.status!=='gap').map(r=>r.label).join(', ')||'None with usable values';
    const gaps=a.rows.filter(r=>r.status==='gap').map(r=>r.label).join(', ')||'None recorded';
    return `<tr><td>${E(a.title)}</td><td class="small">${E(a.method||'')}</td><td class="small">${E(used)}</td><td class="small">${E(gaps)}</td></tr>`;
  }).join('');
  const statusBanner=!hasRun
    ?`<div class="plan-run-banner warn">Set location and array inputs on the left, then click <strong>Run assessment</strong>. Downloads use that run only.</div>`
    :(dirty?`<div class="plan-run-banner warn">Inputs changed since the last run (${E(planState.run.at)}). Click <strong>Run assessment</strong> again before downloading.</div>`
      :`<div class="plan-run-banner ok">Showing results from run at ${E(planState.run.at)} for ${E(planState.run.placeLabel)}. Downloads use this run.</div>`);
  const main=isReport?`
      <div class="panel section plan-report" id="plan-report-doc">
        <div class="panelhead"><h2>Planning report</h2><span class="badge warn">indicative</span></div>
        <p class="small muted">${hasRun?('Generated '+E(generated)+' · '+E(bundle.placeLabel)+' · '+E(bundle.state)):'No run yet — report will fill after you run an assessment.'}</p>
        <p><strong>Screening notice.</strong> Decision-support only. Provisional weights are unsigned. Gaps are not filled with guesses. This does not replace field checks, engineering studies, grid approvals or feasibility work.</p>
        <p class="small muted">Weights in force: solar ${PLAN_WEIGHTS.solar}, grid ${PLAN_WEIGHTS.grid}, land ${PLAN_WEIGHTS.land}, climate ${PLAN_WEIGHTS.climate}, market ${PLAN_WEIGHTS.market}.</p>
        ${hasRun?reportHtml+'<h3>Datasets used and limitations</h3><div class="tablewrap"><table><thead><tr><th>Assessment</th><th>Method</th><th>Inputs used</th><th>Gaps / limitations</th></tr></thead><tbody>'+datasetLines+'</tbody></table></div>':'<p class="muted">Run an assessment to build the dated district report.</p>'}
        <div class="actions section">${button('Run assessment','plan-run')}${button('Download HTML report','plan-report-html',false,!hasRun||dirty)}${button('Download JSON','plan-json',false,!hasRun||dirty)}${button('Print report','plan-report-print',false,!hasRun)}</div>
      </div>`:`
      <div class="panel section">
        <div class="panelhead"><h2>${E(active?active.title:'Assessment')}</h2><span class="badge ${active?planStatusClass(active.status):'gap'}">${E(active?active.status:(hasRun?'ready':'pending'))}</span></div>
        ${hasRun&&active?`<p>${E(active.summary)}</p><p class="small muted">${E(active.method)}</p>${table(['Criterion','Result','Status'],active.rows.map(r=>[E(r.label),E((r.value??'Withheld')+' — '+r.note),E(r.status)]))}`:`<p class="muted">Choose location input and array parameters, then run the assessment to see criterion results for this view.</p>`}
        <div class="actions section">${button('Run assessment','plan-run')}${button('Open district report','plan-open-report')}${button('Download JSON','plan-json',false,!hasRun||dirty)}</div>
      </div>`;
  return header('Planning assessments',draft.placeLabel,button('Back to explorer','plan-back')+button('Run assessment','plan-run',true)+button('District report','plan-open-report'))+
  `<div class="plan-layout section">
    <aside class="panel plan-aside">
      <div class="small muted">Inputs</div>
      <p class="small muted">Select a place from the Information Layer or enter GPS, set array parameters, then run. Downloads use the last successful run.</p>
      ${planLocationInputsHtml()}
      <div class="small muted section">Array parameters</div>
      <p class="small muted">${shadeDisabled?'No shading proxy for this place, so shade-linked model criteria stay limited.':'Used by model selection and shade-aware suitability when you run.'}</p>
      <label class="field">Array height (m)<input id="plan-h" type="range" min="1.5" max="6" step="0.1" value="${planState.shade.arrayHeightM}"><span class="small" id="plan-h-v">${planState.shade.arrayHeightM}</span></label>
      <label class="field">Row pitch (m)<input id="plan-pitch" type="range" min="4" max="14" step="0.5" value="${planState.shade.rowPitchM}"><span class="small" id="plan-pitch-v">${planState.shade.rowPitchM}</span></label>
      <label class="field">Tilt (°)<input id="plan-tilt" type="range" min="0" max="40" step="1" value="${planState.shade.tiltDeg}"><span class="small" id="plan-tilt-v">${planState.shade.tiltDeg}</span></label>
      <label class="field">Month<select id="plan-month">${PLAN_MONTHS.map((m,i)=>`<option value="${i}" ${planState.shade.monthIndex===i?'selected':''}>${m}</option>`).join('')}</select></label>
      <label class="field">Tracking<select id="plan-track"><option value="fixed" ${planState.shade.tracking==='fixed'?'selected':''}>Fixed tilt</option><option value="single_axis" ${planState.shade.tracking==='single_axis'?'selected':''}>Single axis</option><option value="vertical" ${planState.shade.tracking==='vertical'?'selected':''}>Vertical</option></select></label>
      <label class="field">Array<select id="plan-array"><option value="1P" ${planState.shade.arrayConfig==='1P'?'selected':''}>1P portrait</option><option value="2P" ${planState.shade.arrayConfig==='2P'?'selected':''}>2P portrait</option><option value="1L" ${planState.shade.arrayConfig==='1L'?'selected':''}>1L landscape</option><option value="2L" ${planState.shade.arrayConfig==='2L'?'selected':''}>2L landscape</option></select></label>
      <div class="actions section">${button('Run assessment','plan-run',true)}</div>
      <div class="small muted section">Assessment views</div>
      <div class="plan-nav section">${PLAN_META.map(m=>`<button class="btn ${planState.assessment===m.id?'primary':''}" data-plan-assess="${m.id}">${m.label}</button>`).join('')}</div>
    </aside>
    <div class="plan-main">
      ${statusBanner}
      <p class="small muted">${E(draft.state)}${draft.districtName?' / '+E(draft.districtName):''} · input ${E(planState.kind)}</p>
      <h2 style="margin:0 0 6px">${E(draft.placeLabel)}</h2>
      <p class="muted">Indicative screening from Information Explorer + Information Layer extracts. Results and downloads follow the inputs from the last run.</p>
      ${main}
    </div>
  </div>`;
}

function bindPlan(){
  document.querySelectorAll('[data-plan-assess]').forEach(b=>b.onclick=()=>{planState.assessment=b.dataset.planAssess;render()});
  const markDirty=()=>{render()};
  const kind=document.getElementById('plan-kind');
  if(kind)kind.onchange=()=>{
    planState.kind=kind.value;
    if(planState.kind==='project')planState.id=projects[0].id;
    else if(planState.kind==='district')planState.id=districts[0].id;
    else if(planState.kind==='agripv')planState.id=(layerList('agripvSites')[0]||{}).id||'';
    else if(planState.kind==='utility')planState.id=(layerList('utilitySolar')[0]||PLAN_UTILITY_SOLAR[0]).id;
    else if(planState.kind==='custom')planState.id='custom';
    markDirty();
  };
  const pj=document.getElementById('plan-project');
  if(pj)pj.onchange=()=>{planState.kind='project';planState.id=pj.value;markDirty()};
  const pd=document.getElementById('plan-district');
  if(pd)pd.onchange=()=>{if(!pd.value)return;planState.kind='district';planState.id=pd.value;markDirty()};
  const pa=document.getElementById('plan-agripv');
  if(pa)pa.onchange=()=>{planState.kind='agripv';planState.id=pa.value;markDirty()};
  const pu=document.getElementById('plan-utility');
  if(pu)pu.onchange=()=>{planState.kind='utility';planState.id=pu.value;markDirty()};
  const pt=document.getElementById('plan-plant-type');
  if(pt)pt.onchange=()=>{planState.plantType=pt.value;markDirty()};
  const cl=document.getElementById('plan-custom-label');
  if(cl)cl.onchange=()=>{planState.custom.label=cl.value;markDirty()};
  const cs=document.getElementById('plan-custom-state');
  if(cs)cs.onchange=()=>{planState.custom.state=cs.value;markDirty()};
  const clat=document.getElementById('plan-custom-lat');
  if(clat)clat.onchange=()=>{planState.custom.lat=+clat.value;markDirty()};
  const clon=document.getElementById('plan-custom-lon');
  if(clon)clon.onchange=()=>{planState.custom.lon=+clon.value;markDirty()};
  const h=document.getElementById('plan-h');if(h){h.oninput=()=>{planState.shade.arrayHeightM=+h.value;document.getElementById('plan-h-v').textContent=h.value};h.onchange=markDirty}
  const pitch=document.getElementById('plan-pitch');if(pitch){pitch.oninput=()=>{planState.shade.rowPitchM=+pitch.value;document.getElementById('plan-pitch-v').textContent=pitch.value};pitch.onchange=markDirty}
  const tilt=document.getElementById('plan-tilt');if(tilt){tilt.oninput=()=>{planState.shade.tiltDeg=+tilt.value;document.getElementById('plan-tilt-v').textContent=tilt.value};tilt.onchange=markDirty}
  const month=document.getElementById('plan-month');if(month)month.onchange=()=>{planState.shade.monthIndex=+month.value;markDirty()};
  const track=document.getElementById('plan-track');if(track)track.onchange=()=>{planState.shade.tracking=track.value;markDirty()};
  const arr=document.getElementById('plan-array');if(arr){arr.value=planState.shade.arrayConfig;arr.onchange=()=>{planState.shade.arrayConfig=arr.value;markDirty()}}
}

function downloadPlanJson(){
  if(!planState.run||planInputsDirty()){dialog('Run assessment first','<p>Confirm inputs and click <strong>Run assessment</strong>. The download always uses that run, not unconfirmed edits.</p>');return}
  const bundle=planState.run.bundle;
  const payload={title:'IAA agrivoltaics planning report',place:bundle.placeLabel,state:bundle.state,generatedAt:planState.run.at,inputs:{kind:planState.run.kind,id:planState.run.id,shade:planState.run.shade,custom:planState.run.custom,plantType:planState.run.plantType},layerSources:bundle.layerSources||[],screeningNotice:'Decision-support screening only. Provisional weights are unsigned. Gaps are not filled with guesses.',weights:PLAN_WEIGHTS,source:'IAA Agrivoltaics Portal · Information Layer extract',assessments:bundle.assessments,sections:bundle.reportSections};
  download('IAA-planning-'+bundle.placeLabel.replace(/\s+/g,'-').toLowerCase()+'.json',JSON.stringify(payload,null,2),'application/json');
}

function downloadPlanReportHtml(){
  if(!planState.run||planInputsDirty()){dialog('Run assessment first','<p>Confirm inputs and click <strong>Run assessment</strong>. The HTML report is generated from that run.</p>');return}
  const bundle=planState.run.bundle;
  const generated=planState.run.at;
  const sections=bundle.reportSections.map(s=>'<section><h2>'+E(s.title)+'</h2><p>'+E(s.body).split('\\n').join('<br>')+'</p></section>').join('');
  const rows=Object.values(bundle.assessments).map(a=>{
    const used=a.rows.filter(r=>r.status!=='gap').map(r=>r.label).join(', ')||'None';
    const gaps=a.rows.filter(r=>r.status==='gap').map(r=>r.label).join(', ')||'None';
    return '<tr><td>'+E(a.title)+'</td><td>'+E(a.method||'')+'</td><td>'+E(used)+'</td><td>'+E(gaps)+'</td></tr>';
  }).join('');
  const doc='<!DOCTYPE html><html><head><meta charset="utf-8"><title>IAA planning report — '+E(bundle.placeLabel)+'</title><style>body{font-family:Georgia,serif;max-width:860px;margin:32px auto;padding:0 20px;color:#1a2433;line-height:1.5}h1{font-size:28px}h2{font-size:18px;margin-top:28px;border-top:1px solid #d7dee8;padding-top:14px}.muted{color:#667689;font-size:13px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #d7dee8;padding:8px;text-align:left;vertical-align:top}th{background:#f4f7fb}.notice{background:#fff7e8;border:1px solid #efd39a;padding:12px 14px;border-radius:8px}</style></head><body>'+
    '<p class="muted">IAA Agrivoltaics Portal · Planning report</p>'+
    '<h1>'+E(bundle.placeLabel)+'</h1>'+
    '<p class="muted">Generated '+E(generated)+' · '+E(bundle.state)+' · input '+E(planState.run.kind)+'</p>'+
    '<div class="notice"><strong>Indicative screening only.</strong> Provisional weights are unsigned. Gaps are not filled with guesses. Does not replace field checks, engineering studies, grid approvals or feasibility work.</div>'+
    '<p class="muted">Weights: solar '+PLAN_WEIGHTS.solar+', grid '+PLAN_WEIGHTS.grid+', land '+PLAN_WEIGHTS.land+', climate '+PLAN_WEIGHTS.climate+', market '+PLAN_WEIGHTS.market+'.</p>'+
    sections+
    '<h2>Datasets used and limitations</h2><table><thead><tr><th>Assessment</th><th>Method</th><th>Inputs used</th><th>Gaps / limitations</th></tr></thead><tbody>'+rows+'</tbody></table>'+
    '</body></html>';
  download('IAA-planning-report-'+bundle.placeLabel.replace(/\s+/g,'-').toLowerCase()+'.html',doc,'text/html');
}
