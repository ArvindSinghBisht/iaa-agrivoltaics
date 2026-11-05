#!/usr/bin/env python3
"""Fold WP2 planning into the WP1 SPA → single /workspace/index.html."""
from pathlib import Path

SRC = Path("/workspace/scripts/wp1-base.html")
OUT = Path("/workspace/index.html")

PLANNING_JS = r'''
/* ── WP2 Planning Tool (in-SPA route) ─────────────────────────────── */
const PLAN_META=[
  {id:'suitability',label:'Site suitability',short:'Suitability'},
  {id:'grid',label:'Grid readiness',short:'Grid'},
  {id:'models',label:'Model selection',short:'Models'},
  {id:'market',label:'Market access',short:'Market'},
  {id:'schemes',label:'Scheme convergence',short:'Schemes'},
  {id:'retrofit',label:'Retrofit',short:'Retrofit'}
];
const PLAN_WEIGHTS={solar:.3,grid:.25,land:.2,climate:.15,market:.1};
const PLAN_FACILITY_TYPES=['Mandi','Milk chilling','Fodder processing','Cold storage'];
const PLAN_MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
let planState={
  kind:'project',id:projects[0].id,assessment:'suitability',
  shade:{arrayHeightM:3.5,rowPitchM:8,tiltDeg:26,arrayConfig:'1P',tracking:'fixed',monthIndex:5,hour:12,weather:'seasonal'}
};
const planRound=(n,d=1)=>{const p=10**d;return Math.round(n*p)/p};
const planClamp01=n=>Math.max(0,Math.min(1,n));
const planKm=(a,b)=>{const rad=Math.PI/180,dLat=(b.lat-a.lat)*rad,dLon=(b.lon-a.lon)*rad,lat1=a.lat*rad,lat2=b.lat*rad,h=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;return 2*6371*Math.asin(Math.min(1,Math.sqrt(h)))};
const planPolicies=()=>resources.filter(r=>r.type==='Policy');

function resolvePlanPlace(){
  if(planState.kind==='district'){
    const district=districts.find(d=>d.id===planState.id)||districts[0];
    const shade=shadeDistricts.find(s=>s.name===district.id)||null;
    const focus=shade?{lat:shade.lat,lon:shade.lon}:district.id==='Pune'?{lat:18.72,lon:74.2}:{lat:26.24,lon:73.02};
    return{placeLabel:district.id+' district',state:district.state,districtName:district.id,focus,project:null,district,shade};
  }
  if(planState.kind==='shade'){
    const shade=shadeDistricts.find(s=>s.id===planState.id)||shadeDistricts[1];
    return{placeLabel:shade.name+' shading point',state:shade.state,districtName:null,focus:{lat:shade.lat,lon:shade.lon},project:null,district:null,shade};
  }
  const project=projects.find(p=>p.id===planState.id)||projects[0];
  const district=districts.find(d=>d.id===project.district)||null;
  const shade=shadeDistricts.find(s=>s.name===project.district)||null;
  return{placeLabel:project.name,state:project.state,districtName:project.district,focus:{lat:project.lat,lon:project.lon},project,district,shade};
}
const localFeeders=name=>name?feeders.filter(f=>f.district===name):[];
const localFacilities=name=>name?facilities.filter(f=>f.district===name):[];
const localSubs=name=>name?subs.filter(s=>s.district===name):[];
const localProjects=name=>name?projects.filter(p=>p.district===name):[];

function planSuitability(ctx){
  const overlays=[],rows=[];
  if(!ctx.district&&!ctx.shade)return{id:'suitability',title:'Site suitability',summary:'No district or shading location to score.',status:'blocked',rows:[],overlays:[],method:'Provisional MCDA · unsigned weights'};
  const ghi=ctx.district?.ghi??ctx.shade.ghi,solarScore=planClamp01((ghi-4.5)/1.5);
  rows.push({id:'solar',label:'Solar resource',value:ghi+' kWh/m²/day',status:'data-driven',note:'Higher GHI raises the provisional solar criterion.',weight:PLAN_WEIGHTS.solar,score:planRound(solarScore,2)});
  const feedersHere=localFeeders(ctx.districtName);let gridScore=null;
  if(feedersHere.length){const headrooms=feedersHere.map(f=>(f.capacity-f.load)/f.capacity);gridScore=planClamp01(headrooms.reduce((a,b)=>a+b,0)/headrooms.length);rows.push({id:'grid',label:'Feeder headroom',value:planRound(gridScore*100)+'% average spare capacity',status:'indicative',note:'Proxy only. Not a hosting-capacity study.',weight:PLAN_WEIGHTS.grid,score:planRound(gridScore,2)})}
  else rows.push({id:'grid',label:'Feeder headroom',value:null,status:'gap',note:'No feeder in this place. Criterion withheld from the blend.',weight:PLAN_WEIGHTS.grid,score:null});
  const landScore=ctx.district?planClamp01(1-ctx.district.slope/8):null;
  rows.push({id:'land',label:'Land / slope',value:ctx.district?ctx.district.slope+'° typical slope, '+ctx.district.soil:null,status:ctx.district?'indicative':'gap',note:ctx.district?'Sample district attributes. Not a parcel contiguity layer.':'No district land profile.',weight:PLAN_WEIGHTS.land,score:landScore==null?null:planRound(landScore,2)});
  const rain=ctx.district?.rain??ctx.shade?.rain??null,climateScore=rain==null?null:planClamp01(1-Math.abs(rain-650)/650);
  rows.push({id:'climate',label:'Agro-climate fit',value:rain==null?null:rain+' mm rain · '+(ctx.district?.zone??'shading location'),status:rain==null?'gap':'indicative',note:'Distance from a mid-range rainfall band. Screening only.',weight:PLAN_WEIGHTS.climate,score:climateScore==null?null:planRound(climateScore,2)});
  const facs=localFacilities(ctx.districtName);let marketScore=null;
  if(facs.length){const nearest=Math.min(...facs.map(f=>planKm(ctx.focus,f)));marketScore=planClamp01(1-nearest/40);rows.push({id:'market',label:'Nearest market facility',value:planRound(nearest,1)+' km straight line',status:'indicative',note:'Travel time not modelled.',weight:PLAN_WEIGHTS.market,score:planRound(marketScore,2)})}
  else rows.push({id:'market',label:'Nearest market facility',value:null,status:'gap',note:'No facility in this place.',weight:PLAN_WEIGHTS.market,score:null});
  const usable=rows.filter(r=>r.score!=null&&r.weight!=null),weightSum=usable.reduce((a,r)=>a+(r.weight||0),0);
  const blended=weightSum>0?usable.reduce((a,r)=>a+(r.score||0)*(r.weight||0),0)/weightSum:null;
  const color=blended==null?'#6b7280':blended>=.7?'#1f6b45':blended>=.45?'#b7791f':'#9a3412';
  overlays.push({type:'circle',id:'suitability-ring',lat:ctx.focus.lat,lon:ctx.focus.lon,radiusM:18000,color,fillOpacity:.22,label:blended==null?'Suitability withheld':'Provisional suitability '+planRound(blended*100)+'%'});
  overlays.push({type:'marker',id:'suitability-focus',lat:ctx.focus.lat,lon:ctx.focus.lon,color,kind:'focus',label:ctx.placeLabel,detail:blended==null?'Score withheld':'Provisional '+planRound(blended*100)+'%'});
  return{id:'suitability',title:'Site suitability',summary:blended==null?'Not enough criteria to blend. Gaps stay empty.':'Provisional screening score '+planRound(blended*100)+'% using unsigned weights. Not a feasibility approval.',status:usable.length>=3?'ready':usable.length?'partial':'blocked',rows,overlays,method:'Provisional MCDA · solar, grid, land, climate, market · unsigned'};
}

function planGrid(ctx){
  const feedersHere=localFeeders(ctx.districtName),subsHere=localSubs(ctx.districtName),overlays=[],rows=[];
  if(!feedersHere.length)return{id:'grid',title:'Grid readiness',summary:'No agricultural feeder in this place. Hosting capacity cannot be screened.',status:'blocked',rows:[{id:'none',label:'Feeders',value:null,status:'gap',note:'A feeder from another district is not substituted.'}],overlays:[{type:'marker',id:'grid-focus',lat:ctx.focus.lat,lon:ctx.focus.lon,color:'#6b7280',kind:'focus',label:ctx.placeLabel,detail:'No feeder'}],method:'Feeder headroom proxy · not a load-curve hosting study'};
  for(const feeder of feedersHere){
    const headroom=feeder.capacity-feeder.load,ratio=headroom/feeder.capacity,color=ratio>=.35?'#1f6b45':ratio>=.2?'#b7791f':'#9a3412';
    rows.push({id:feeder.id,label:feeder.name,value:'Load '+feeder.load+' MW / capacity '+feeder.capacity+' MW · headroom '+planRound(headroom,2)+' MW',status:'indicative',note:'SAIDI '+feeder.saidi+' min · SAIFI '+feeder.saifi+'. Not approved export capacity.',score:planRound(ratio,2)});
    overlays.push({type:'circle',id:'feeder-ring-'+feeder.id,lat:feeder.lat,lon:feeder.lon,radiusM:4500+ratio*4000,color,fillOpacity:.18,label:feeder.name+': '+planRound(headroom,2)+' MW spare'});
    overlays.push({type:'marker',id:'feeder-'+feeder.id,lat:feeder.lat,lon:feeder.lon,color,kind:'feeder',label:feeder.name,detail:planRound(ratio*100)+'% spare'});
    if(ctx.project)overlays.push({type:'line',id:'feeder-link-'+feeder.id,from:[ctx.focus.lat,ctx.focus.lon],to:[feeder.lat,feeder.lon],color,label:planRound(planKm(ctx.focus,feeder),1)+' km to '+feeder.name,dash:true});
  }
  for(const sub of subsHere){
    overlays.push({type:'marker',id:'sub-'+sub.id,lat:sub.lat,lon:sub.lon,color:'#7c3aed',kind:'substation',label:sub.name,detail:sub.voltage+' · '+sub.loading+'% loading'});
    rows.push({id:sub.id,label:sub.name,value:sub.voltage+', '+sub.capacity+' MVA, loading '+sub.loading+'%',status:'data-driven',note:'Substation register row. No feeder-to-substation network analysis yet.'});
  }
  return{id:'grid',title:'Grid readiness',summary:feedersHere.length+' feeder(s) screened on load versus capacity. Green rings have more spare capacity.',status:'partial',rows,overlays,method:'Feeder headroom proxy · load curve and hosting capacity still require CSTEP/TERI'};
}

function planModels(ctx){
  const overlays=[];
  if(!ctx.shade)return{id:'models',title:'Model selection',summary:(ctx.districtName||'This place')+' has no shading location, so crop/fodder light bands are withheld.',status:'blocked',rows:[{id:'shade',label:'Shade screening',value:null,status:'gap',note:'Jodhpur’s shade result is not copied here.'}],overlays:[{type:'marker',id:'model-focus',lat:ctx.focus.lat,lon:ctx.focus.lon,color:'#6b7280',kind:'focus',label:ctx.placeLabel,detail:'Shade unavailable'}],method:'IAA-SHADE-0.1-screening'};
  const prev={...shadeInput};Object.assign(shadeInput,{districtId:ctx.shade.id,...planState.shade});
  const result=shadeCompute();Object.assign(shadeInput,prev);
  const matches=shadeMatches(result);
  const rows=matches.map(m=>({id:m.name,label:m.name,value:m.fit+' · '+m.season,status:'indicative',note:m.type+' band against '+PLAN_MONTHS[planState.shade.monthIndex]+' shade '+result.daytimeShade+'% and DLI '+planRound(result.dli,2)+'.'}));
  const good=matches.filter(m=>m.fit==='good'||m.fit==='marginal');
  overlays.push({type:'circle',id:'model-shade',lat:ctx.focus.lat,lon:ctx.focus.lon,radiusM:9000,color:'#0f766e',fillOpacity:.16,label:result.daytimeShade+'% daytime shade · DLI '+planRound(result.dli,1)});
  good.slice(0,4).forEach((match,index)=>{const angle=(-40+index*28)*(Math.PI/180);overlays.push({type:'marker',id:'model-'+index,lat:ctx.focus.lat+Math.cos(angle)*.08,lon:ctx.focus.lon+Math.sin(angle)*.08,color:match.fit==='good'?'#0f766e':'#b7791f',kind:'model',label:match.name,detail:match.fit})});
  return{id:'models',title:'Model selection',summary:good.length?good.length+' crop/fodder bands clear marginal or better under the current array settings.':'No band cleared the marginal threshold for these array settings.',status:'ready',rows,overlays,method:'IAA-SHADE-0.1-screening · '+PLAN_MONTHS[planState.shade.monthIndex]+' · '+planState.shade.arrayConfig+'/'+planState.shade.tracking};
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
  const ready=rows.filter(r=>r.status!=='gap').length;
  return{id:'market',title:'Market access',summary:ready?ready+' facility type(s) linked by straight-line distance. Missing types stay empty.':'No market facilities in this place.',status:ready?'partial':'blocked',rows,overlays,method:'Haversine proximity · travel-time / Samunnati pending'};
}

function planSchemes(ctx){
  const policy=planPolicies().find(p=>p.state===ctx.state)||null;
  const overlays=[{type:'circle',id:'scheme-district',lat:ctx.focus.lat,lon:ctx.focus.lon,radiusM:22000,color:'#1d4ed8',fillOpacity:.1,label:ctx.state+' scheme geography'}];
  const rows=[
    {id:'ref',label:'Policy reference',value:policy?.title??null,status:policy?'indicative':'gap',note:policy?policy.body:'No reference note for this state.'},
    {id:'kusum',label:'PM-KUSUM geography',value:null,status:'gap',note:'Programme geography overlay not in the sample register.'},
    {id:'nrlm',label:'NRLM / MGNREGA convergence',value:ctx.district?ctx.district.shg+' SHGs recorded':null,status:ctx.district?'indicative':'gap',note:'SHG count is a proxy presence signal, not eligibility.'},
    {id:'eligibility',label:'Subsidy eligibility',value:null,status:'gap',note:'A reference note is not an entitlement.'}
  ];
  if(policy)overlays.push({type:'marker',id:'scheme-marker',lat:ctx.focus.lat,lon:ctx.focus.lon,color:'#1d4ed8',kind:'scheme',label:policy.title,detail:ctx.state});
  return{id:'schemes',title:'Scheme convergence',summary:policy?'Reference note for '+ctx.state+' is linked. Eligibility and PM-KUSUM polygons remain gaps.':'No scheme geography for this place yet.',status:policy?'partial':'blocked',rows,overlays,method:'Institutional layer mapping · sample references only'};
}

function planRetrofit(ctx){
  const sites=localProjects(ctx.districtName),overlays=[],rows=[
    {id:'utility',label:'Utility-scale solar inventory',value:null,status:'gap',note:'No non-agrivoltaic solar plant layer is in the WP1 sample.'},
    {id:'method',label:'Agreed retrofit method',value:null,status:'gap',note:'Requirements use surrounding agriculture; the specification uses layout and clearance. Neither is signed.'}
  ];
  for(const site of sites){
    rows.push({id:site.id,label:site.name,value:'Already agrivoltaic · '+site.type+' · '+site.status,status:'data-driven',note:'This is an existing dual-use site, not a blank solar plant awaiting retrofit.'});
    overlays.push({type:'marker',id:'retro-'+site.id,lat:site.lat,lon:site.lon,color:'#345ae8',kind:'project',label:site.name,detail:'Already agrivoltaic'});
  }
  if(!sites.length)overlays.push({type:'marker',id:'retro-focus',lat:ctx.focus.lat,lon:ctx.focus.lon,color:'#6b7280',kind:'focus',label:ctx.placeLabel,detail:'No retrofit candidates'});
  return{id:'retrofit',title:'Retrofit',summary:sites.length?sites.length+' agrivoltaic site(s) already on the map. Utility-scale retrofit screening stays blocked.':'No retrofit candidates. Utility-scale inventory and method are both gaps.',status:'blocked',rows,overlays,method:'Awaiting agreed method + existing-solar layer'};
}

function buildPlanBundle(){
  const ctx=resolvePlanPlace();
  const assessments={suitability:planSuitability(ctx),grid:planGrid(ctx),models:planModels(ctx),market:planMarket(ctx),schemes:planSchemes(ctx),retrofit:planRetrofit(ctx)};
  const lines=a=>a.rows.map(r=>r.label+': '+(r.value??'Withheld')+' ['+r.status+'] — '+r.note).join('\\n');
  const reportSections=[
    {title:'Location profile',body:ctx.placeLabel+', '+ctx.state+'. Focus '+planRound(ctx.focus.lat,4)+', '+planRound(ctx.focus.lon,4)+'.'},
    {title:'Agricultural profile',body:ctx.project?ctx.project.crop+', '+ctx.project.season+', yield '+(ctx.project.yield??'unavailable')+' t/ha.':ctx.district?ctx.district.zone+'; irrigation '+ctx.district.irrigation+'; fodder balance '+(ctx.district.supply-ctx.district.demand)+' t.':'District agriculture profile unavailable.'},
    {title:'Energy and grid profile',body:lines(assessments.grid)},
    {title:'Existing renewable energy',body:lines(assessments.retrofit)},
    {title:'Market and value chain',body:lines(assessments.market)},
    {title:'Livelihoods',body:ctx.district?ctx.district.fpo+' FPOs, '+ctx.district.shg+' SHGs.':'Livelihood counts unavailable.'},
    {title:'Policies and schemes',body:lines(assessments.schemes)},
    {title:'Potential models',body:assessments.models.summary+'\\n'+lines(assessments.models)+'\\nArray: height '+planState.shade.arrayHeightM+' m, pitch '+planState.shade.rowPitchM+' m, tilt '+planState.shade.tiltDeg+'°, '+PLAN_MONTHS[planState.shade.monthIndex]+'.'},
    {title:'Indicative suitability',body:assessments.suitability.summary+'\\n'+lines(assessments.suitability)},
    {title:'Retrofit opportunities',body:assessments.retrofit.summary},
    {title:'Enabling conditions',body:ctx.district?'Irrigation '+ctx.district.irrigation+'; feeders '+localFeeders(ctx.districtName).length+'; facilities '+localFacilities(ctx.districtName).length+'.':'Enabling conditions limited to the shading location.'},
    {title:'Data gaps',body:Object.values(assessments).flatMap(a=>a.rows.filter(r=>r.status==='gap').map(r=>a.title+': '+r.label)).join('\\n')||'No gaps recorded.'},
    {title:'Further assessment',body:'Field verification is required for every gap and every indicative proxy before design, subsidy, or investment decisions.'}
  ];
  return{...ctx,assessments,reportSections};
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
    if(d==='Solapur'){planState.kind='shade';planState.id='solapur-mh'}
    else{planState.kind='district';planState.id=d}
  }else{planState.kind='project';planState.id=p.id}
  planState.assessment='suitability';
  navigate('plan');
}

function plan(){
  const bundle=buildPlanBundle(),active=bundle.assessments[planState.assessment];
  const showShade=planState.assessment==='models'||planState.assessment==='suitability';
  const shadeDisabled=!bundle.shade;
  setTimeout(()=>drawPlanOverlays(active.overlays),40);
  return header('Planning assessments','WP2 · '+bundle.placeLabel,button('Back to explorer','plan-back')+button('Download JSON','plan-json',true))+
  `<div class="plan-layout section">
    <aside class="panel plan-aside">
      <div class="small muted">Planning assessments</div>
      <div class="plan-nav section">${PLAN_META.map(m=>`<button class="btn ${planState.assessment===m.id?'primary':''}" data-plan-assess="${m.id}">${m.label}</button>`).join('')}</div>
      <div class="small muted section">Place from explorer</div>
      <label class="field">Project
        <select id="plan-project">${projects.map(p=>`<option value="${p.id}" ${planState.kind==='project'&&planState.id===p.id?'selected':''}>${E(p.name)}</option>`).join('')}</select>
      </label>
      <label class="field">District
        <select id="plan-district"><option value="">—</option>${districts.map(d=>`<option value="${d.id}" ${planState.kind==='district'&&planState.id===d.id?'selected':''}>${E(d.id)}</option>`).join('')}<option value="solapur-mh" ${planState.kind==='shade'&&planState.id==='solapur-mh'?'selected':''}>Solapur (shade)</option></select>
      </label>
      ${showShade?`<div class="small muted section">Array parameters</div>
        <p class="small muted">${shadeDisabled?'No shading location for this place, so these stay off.':'Used by model selection and shade-aware suitability.'}</p>
        <label class="field">Array height (m)<input id="plan-h" type="range" min="1.5" max="6" step="0.1" value="${planState.shade.arrayHeightM}" ${shadeDisabled?'disabled':''}><span class="small" id="plan-h-v">${planState.shade.arrayHeightM}</span></label>
        <label class="field">Row pitch (m)<input id="plan-pitch" type="range" min="4" max="14" step="0.5" value="${planState.shade.rowPitchM}" ${shadeDisabled?'disabled':''}><span class="small" id="plan-pitch-v">${planState.shade.rowPitchM}</span></label>
        <label class="field">Tilt (°)<input id="plan-tilt" type="range" min="0" max="40" step="1" value="${planState.shade.tiltDeg}" ${shadeDisabled?'disabled':''}><span class="small" id="plan-tilt-v">${planState.shade.tiltDeg}</span></label>
        <label class="field">Month<select id="plan-month" ${shadeDisabled?'disabled':''}>${PLAN_MONTHS.map((m,i)=>`<option value="${i}" ${planState.shade.monthIndex===i?'selected':''}>${m}</option>`).join('')}</select></label>
        <label class="field">Tracking<select id="plan-track" ${shadeDisabled?'disabled':''}><option value="fixed" ${planState.shade.tracking==='fixed'?'selected':''}>Fixed tilt</option><option value="single_axis" ${planState.shade.tracking==='single_axis'?'selected':''}>Single axis</option><option value="vertical" ${planState.shade.tracking==='vertical'?'selected':''}>Vertical</option></select></label>
        <label class="field">Array<select id="plan-array" ${shadeDisabled?'disabled':''}><option value="1P">1P portrait</option><option value="2P">2P portrait</option><option value="1L">1L landscape</option><option value="2L">2L landscape</option></select></label>`:''}
    </aside>
    <div class="plan-main">
      <p class="small muted">${E(bundle.state)}${bundle.districtName?' / '+E(bundle.districtName):''}</p>
      <h2 style="margin:0 0 6px">${E(bundle.placeLabel)}</h2>
      <p class="muted">WP2 assessments on the WP1 sample register. Overlays draw on the persistent map.</p>
      <div class="panel section">
        <div class="panelhead"><h2>${E(active.title)}</h2><span class="badge ${planStatusClass(active.status)}">${E(active.status)}</span></div>
        <p>${E(active.summary)}</p>
        <p class="small muted">${E(active.method)}</p>
        ${table(['Criterion','Result','Status'],active.rows.map(r=>[E(r.label),E((r.value??'Withheld')+' — '+r.note),E(r.status)]))}
        <div class="actions section">${button('Print report','print')}${button('Download JSON','plan-json',true)}</div>
      </div>
    </div>
  </div>`;
}

function bindPlan(){
  document.querySelectorAll('[data-plan-assess]').forEach(b=>b.onclick=()=>{planState.assessment=b.dataset.planAssess;render()});
  const pj=document.getElementById('plan-project');
  if(pj)pj.onchange=()=>{planState.kind='project';planState.id=pj.value;const d=document.getElementById('plan-district');if(d)d.value='';render()};
  const pd=document.getElementById('plan-district');
  if(pd)pd.onchange=()=>{if(!pd.value)return;if(pd.value==='solapur-mh'){planState.kind='shade';planState.id='solapur-mh'}else{planState.kind='district';planState.id=pd.value}render()};
  const h=document.getElementById('plan-h');if(h){h.oninput=()=>{planState.shade.arrayHeightM=+h.value;document.getElementById('plan-h-v').textContent=h.value};h.onchange=()=>render()}
  const pitch=document.getElementById('plan-pitch');if(pitch){pitch.oninput=()=>{planState.shade.rowPitchM=+pitch.value;document.getElementById('plan-pitch-v').textContent=pitch.value};pitch.onchange=()=>render()}
  const tilt=document.getElementById('plan-tilt');if(tilt){tilt.oninput=()=>{planState.shade.tiltDeg=+tilt.value;document.getElementById('plan-tilt-v').textContent=tilt.value};tilt.onchange=()=>render()}
  const month=document.getElementById('plan-month');if(month)month.onchange=()=>{planState.shade.monthIndex=+month.value;render()};
  const track=document.getElementById('plan-track');if(track){track.value=planState.shade.tracking;track.onchange=()=>{planState.shade.tracking=track.value;render()}};
  const arr=document.getElementById('plan-array');if(arr){arr.value=planState.shade.arrayConfig;arr.onchange=()=>{planState.shade.arrayConfig=arr.value;render()}};
}

function downloadPlanJson(){
  const bundle=buildPlanBundle();
  const payload={title:'IAA agrivoltaics planning report',place:bundle.placeLabel,state:bundle.state,generatedAt:new Date().toISOString(),screeningNotice:'Decision-support screening only. Provisional weights are unsigned. Gaps are not filled with guesses.',weights:PLAN_WEIGHTS,shade:planState.shade,source:'WP1 Information Explorer · single file',assessments:bundle.assessments,sections:bundle.reportSections};
  download('IAA-planning-'+bundle.placeLabel.replace(/\s+/g,'-').toLowerCase()+'.json',JSON.stringify(payload,null,2),'application/json');
}
'''

PLAN_CSS = """
.plan-layout{display:grid;grid-template-columns:minmax(200px,240px) minmax(0,1fr);gap:14px;align-items:start}
.plan-aside .plan-nav{display:flex;flex-direction:column;gap:6px}
.plan-aside .plan-nav .btn{justify-content:flex-start;text-align:left}
.plan-aside .field{display:flex;flex-direction:column;gap:4px;margin-top:8px;font-size:12px}
.plan-aside .field select,.plan-aside .field input{width:100%}
.badge.ok{background:#1f6b4518;color:#1f6b45}
.badge.warn{background:#b7791f18;color:#8a5a10}
.badge.gap{background:#6b728018;color:#4b5563}
body.plan-mode .workspace-pill b{letter-spacing:.04em}
body.plan-mode #nearby-card{display:none!important}
@media(max-width:900px){.plan-layout{grid-template-columns:1fr}}
"""


def main() -> None:
    html = SRC.read_text(encoding="utf-8")

    # CSS
    html = html.replace(
        "</style></head>",
        PLAN_CSS + "</style></head>",
        1,
    )

    # Header: single-file branding + in-SPA plan link
    html = html.replace(
        '<div class="workspace-pill">INFORMATION EXPLORER <b>WP1</b></div><span id="breadcrumb"></span><a class="header-end" href="/plan" style="color:inherit;text-decoration:none;border-bottom:1px solid currentColor">Open WP2 planning →</a>',
        '<div class="workspace-pill">IAA PORTAL <b>WP1 · WP2</b></div><span id="breadcrumb"></span><a class="header-end" href="#plan" data-route="plan" style="color:inherit;text-decoration:none;border-bottom:1px solid currentColor">Open planning →</a>',
        1,
    )

    # Routes
    old_routes = "const routes=[['home','WP1 home'],['shading','Shading Tool'],['map','GIS Explorer'],['district','District profile'],['projects','Projects'],['project','Site detail'],['compare','Compare'],['catalogue','Data catalogue'],['dataset','Dataset detail'],['livestock','Livestock & fodder'],['knowledge','Knowledge'],['resource','Resource detail'],['policy','Policy detail'],['downloads','Downloads'],['methods','Data & methods'],['admin','Data administration']];"
    new_routes = "const routes=[['home','WP1 home'],['plan','Planning Tool'],['shading','Shading Tool'],['map','GIS Explorer'],['district','District profile'],['projects','Projects'],['project','Site detail'],['compare','Compare'],['catalogue','Data catalogue'],['dataset','Dataset detail'],['livestock','Livestock & fodder'],['knowledge','Knowledge'],['resource','Resource detail'],['policy','Policy detail'],['downloads','Downloads'],['methods','Data & methods'],['admin','Data administration']];"
    if old_routes not in html:
        raise SystemExit("routes block not found")
    html = html.replace(old_routes, new_routes, 1)

    # handleAction plan → in-SPA
    old_plan = "if(a==='plan'){const p=currentProject(),q=new URLSearchParams({from:'wp1'});if(state.route==='district'||state.route==='livestock'||state.route==='map'){q.set('district',state.district||p.district)}else{q.set('project',p.id);q.set('district',state.district||p.district)}location.href='/plan?'+q.toString();return}"
    new_plan = "if(a==='plan'){openPlanFromExplorer();return}if(a==='plan-back'){clearPlanOverlays();navigate('map');return}if(a==='plan-json'){downloadPlanJson();return}"
    if old_plan not in html:
        raise SystemExit("handleAction plan branch not found")
    html = html.replace(old_plan, new_plan, 1)

    # Inject planning module before render()
    marker = "function render(){"
    if marker not in html:
        raise SystemExit("render() not found")
    html = html.replace(marker, PLANNING_JS + "\n" + marker, 1)

    # Patch render() — icons, labels, route map, plan bind, breadcrumb, clear overlays
    old_render_icons = "({home:'⌂',map:'◈',district:'◎',projects:'▦',project:'▤',compare:'⇄',catalogue:'▥',dataset:'≡',livestock:'♧',knowledge:'▧',resource:'▱',policy:'§',downloads:'↓',methods:'ⓘ',admin:'⚙',shading:'☀'})[r]||'•'"
    new_render_icons = "({home:'⌂',plan:'◇',map:'◈',district:'◎',projects:'▦',project:'▤',compare:'⇄',catalogue:'▥',dataset:'≡',livestock:'♧',knowledge:'▧',resource:'▱',policy:'§',downloads:'↓',methods:'ⓘ',admin:'⚙',shading:'☀'})[r]||'•'"
    if old_render_icons not in html:
        raise SystemExit("render icons not found")
    html = html.replace(old_render_icons, new_render_icons, 1)

    old_render_labels = "({home:'Home',map:'Layers',district:'District',projects:'Projects',project:'Site detail',compare:'Compare',catalogue:'Catalogue',dataset:'Dataset',livestock:'Livestock',knowledge:'Library',resource:'Resource',policy:'Policy',downloads:'Downloads',methods:'Methods',admin:'Admin',shading:'Shading'})[r]"
    new_render_labels = "({home:'Home',plan:'Plan',map:'Layers',district:'District',projects:'Projects',project:'Site detail',compare:'Compare',catalogue:'Catalogue',dataset:'Dataset',livestock:'Livestock',knowledge:'Library',resource:'Resource',policy:'Policy',downloads:'Downloads',methods:'Methods',admin:'Admin',shading:'Shading'})[r]"
    if old_render_labels not in html:
        raise SystemExit("render labels not found")
    html = html.replace(old_render_labels, new_render_labels, 1)

    old_crumb = "document.getElementById('breadcrumb').textContent='WP1 / '+routes.find(r=>r[0]===state.route)[1];"
    new_crumb = "document.getElementById('breadcrumb').textContent=(state.route==='plan'?'WP2':'WP1')+' / '+routes.find(r=>r[0]===state.route)[1];document.body.classList.toggle('plan-mode',state.route==='plan');"
    if old_crumb not in html:
        raise SystemExit("breadcrumb line not found")
    html = html.replace(old_crumb, new_crumb, 1)

    old_route_map = "app.innerHTML=({home,shading,map,district,projects:registry,project,compare,catalogue,dataset,livestock,knowledge,resource,policy,downloads,methods,admin}[state.route]||home)();bind();"
    new_route_map = "if(state.route!=='plan')clearPlanOverlays();app.innerHTML=({home,plan,shading,map,district,projects:registry,project,compare,catalogue,dataset,livestock,knowledge,resource,policy,downloads,methods,admin}[state.route]||home)();bind();if(state.route==='plan')bindPlan();"
    if old_route_map not in html:
        raise SystemExit("route map not found")
    html = html.replace(old_route_map, new_route_map, 1)

    # mapEngine sync: focus plan place
    old_sync_shading = "else if(state.route==='shading'){const d=shadeDistricts.find(d=>d.id===shadeInput.districtId);coords=[[d.lat,d.lon]];title=d.name;sub='Shading & crop planning · selected district';zoom=10;key+=':'+d.id;L.circleMarker(coords[0],{radius:9,color:'#345ae8',weight:3,fillColor:'white',fillOpacity:1}).addTo(focusGroup).bindTooltip('Shading analysis location · '+d.name)}"
    new_sync_plan = "else if(state.route==='plan'){const ctx=resolvePlanPlace();coords=[[ctx.focus.lat,ctx.focus.lon]];title=ctx.placeLabel;sub='WP2 planning overlay · '+planState.assessment;zoom=10;key+=':plan:'+planState.kind+':'+planState.id+':'+planState.assessment;L.circleMarker(coords[0],{radius:9,color:'#1f3d32',weight:3,fillColor:'#d7e2d4',fillOpacity:1}).addTo(focusGroup).bindTooltip('Planning focus · '+ctx.placeLabel);const active=buildPlanBundle().assessments[planState.assessment];drawPlanOverlays(active.overlays)}"
    if old_sync_shading not in html:
        raise SystemExit("sync shading branch not found")
    html = html.replace(old_sync_shading, new_sync_plan + old_sync_shading, 1)

    # Home CTA for planning
    old_home_actions = "${go('map','Explore layers')}${go('shading','Open shading tool')}"
    new_home_actions = "${go('map','Explore layers')}${go('plan','Open planning')}${go('shading','Open shading tool')}"
    if old_home_actions not in html:
        raise SystemExit("home actions not found")
    html = html.replace(old_home_actions, new_home_actions, 1)

    # Title tag
    html = html.replace("<title>", "<title>IAA Agrivoltaics Portal · ", 1) if "<title>IAA" not in html[:500] else html
    # Fix if we double-prefixed — check
    if html.count("IAA Agrivoltaics Portal · IAA") > 0:
        html = html.replace("IAA Agrivoltaics Portal · IAA", "IAA", 1)

    OUT.write_text(html, encoding="utf-8")
    print(f"Wrote {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
