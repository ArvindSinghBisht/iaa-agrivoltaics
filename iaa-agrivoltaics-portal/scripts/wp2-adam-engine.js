/* InSPIRE/ADAM-inspired techno-economic screening for WP2.
   Formulas adapted from https://openei.org/wiki/InSPIRE/ADAM (layout, GCR, farmable area, cashflow structure).
   Not a SAM/NSRDB run — India screening defaults in INR. */
const ADAM_ACRES_PER_MW=4.9;
const ADAM_SQFT_PER_ACRE=43560;
const ADAM_M2_PER_ACRE=4046.8564224;
const ADAM_ANALYSIS_YEARS=25;
const ADAM_INFLATION=0.025;
const ADAM_PPA_ESCALATOR=0.01;
const ADAM_DISCOUNT_REAL=0.064;
const ADAM_PV_LOSS=0.1408;
const ADAM_INVERTER_EFF=0.96;
const ADAM_DC_AC=1.2;
const ADAM_MODULE={lengthM:2.0,widthM:1.13,watts:550};
function adamParseConfig(code){
  const m=String(code||'1P').toUpperCase().match(/^(\d+)([PL])$/);
  if(!m)return{n:1,orient:'P',code:'1P'};
  return{n:+m[1],orient:m[2],code:m[1]+m[2]};
}
function adamDefaultInputs(seed){
  const s=seed||{};
  return{
    sizeBy:s.sizeBy||'acres',
    farmAcres:s.farmAcres??10,
    targetMw:s.targetMw??2,
    rowLengthM:s.rowLengthM??100,
    farmingBufferM:s.farmingBufferM??0.5,
    edgeBufferM:s.edgeBufferM??5,
    azimuthDeg:s.azimuthDeg??180,
    moduleLengthM:s.moduleLengthM??ADAM_MODULE.lengthM,
    moduleWidthM:s.moduleWidthM??ADAM_MODULE.widthM,
    moduleWatts:s.moduleWatts??ADAM_MODULE.watts,
    bifacial:!!s.bifacial,
    farmableOverridePct:s.farmableOverridePct??null,
    shadingYieldImpactPct:s.shadingYieldImpactPct??100,
    agProfitPerAcreYr:s.agProfitPerAcreYr??25000,
    ppaInrPerKwh:s.ppaInrPerKwh??2.5,
    capexInrPerKw:s.capexInrPerKw??40000,
    omInrPerKwYr:s.omInrPerKwYr??800,
    policyIncentiveInrPerKwh:s.policyIncentiveInrPerKwh??0,
    incentiveYears:s.incentiveYears??10
  };
}
function adamMoney(n){return '₹'+planRound(n,0).toLocaleString('en-IN')}
function adamPct(n){return planRound(n,1)+'%'}

function planAdamCompute(ctx,raw){
  const shade=planState.shade;
  const adam=adamDefaultInputs(raw||planState.adam);
  const cfg=adamParseConfig(shade.arrayConfig);
  const tracking=shade.tracking||'fixed';
  let tilt=tracking==='vertical'?90:tracking==='single_axis'?0:+shade.tiltDeg;
  let azimuth=tracking==='vertical'?90:+adam.azimuthDeg;
  const pitch=Math.max(3,+shade.rowPitchM||8);
  const height=Math.max(0.1,+shade.arrayHeightM||3.5);
  const rad=Math.PI/180;
  // Collector footprint along the pitch axis (ADAM GCR definition, metric)
  const collectorAlongPitch=cfg.orient==='P'?(cfg.n*adam.moduleWidthM):(cfg.n*adam.moduleLengthM);
  const pvFootprintM=tracking==='vertical'?Math.max(0.4,adam.moduleWidthM*0.35):(collectorAlongPitch*Math.cos(tilt*rad));
  const gcr=planClamp01(pvFootprintM/pitch);
  const farmingBuffer=Math.max(-pvFootprintM/2,Math.min((pitch-pvFootprintM)/2,+adam.farmingBufferM));
  const equipmentClearanceM=Math.max(0,pitch-pvFootprintM-2*Math.max(0,farmingBuffer));
  const farmAcres=adam.sizeBy==='capacity'?Math.max(0.1,(+adam.targetMw)*ADAM_ACRES_PER_MW):Math.max(0.1,+adam.farmAcres);
  const siteM2=farmAcres*ADAM_M2_PER_ACRE;
  const edge=Math.max(0,+adam.edgeBufferM);
  const rowLength=Math.min(152.4,Math.max(10,+adam.rowLengthM)); // ADAM max 500 ft
  const usableLength=Math.max(rowLength,Math.sqrt(Math.max(siteM2,1))-2*edge);
  const tablesPerRow=Math.max(1,Math.floor(rowLength/(cfg.orient==='P'?adam.moduleLengthM:adam.moduleWidthM)));
  const rowPitchArea=pitch*rowLength;
  const nRows=Math.max(1,Math.floor(Math.max(0,Math.sqrt(siteM2)-2*edge)/pitch));
  // Farmable area (ADAM-adapted): inter-row crop strip × (rows-1) × row length
  const cropSpan=Math.max(0,pitch-pvFootprintM-2*Math.max(0,farmingBuffer));
  const farmableM2=nRows>1?(usableLength*cropSpan*(nRows-1)):usableLength*cropSpan;
  const farmableAcresCalc=farmableM2/ADAM_M2_PER_ACRE;
  const farmablePctCalc=planClamp01(farmableAcresCalc/farmAcres)*100;
  const farmablePct=adam.farmableOverridePct==null?farmablePctCalc:planClamp01(+adam.farmableOverridePct/100)*100;
  const farmableAcres=farmAcres*(farmablePct/100);
  // Capacity: layout packing, floored by acres/MW ADAM rule as cross-check
  const panelsPerTable=cfg.n;
  const panels=Math.max(1,nRows*tablesPerRow*panelsPerTable);
  const capacityFromLayoutKw=panels*adam.moduleWatts/1000;
  const capacityFromAcresKw=farmAcres/ADAM_ACRES_PER_MW*1000;
  const capacityKw=adam.sizeBy==='capacity'?Math.max(50,+adam.targetMw*1000):Math.min(capacityFromLayoutKw,capacityFromAcresKw*1.15)||capacityFromAcresKw;
  const capacityMw=capacityKw/1000;
  // Energy screening (ADAM uses SAM; here GHI×PR×tracking factor)
  const ghi=ctx.district?.ghi??ctx.shade?.ghi??5.2;
  const trackFactor=tracking==='single_axis'?1.18:tracking==='vertical'?0.85:1;
  const bifacialGain=adam.bifacial?(tracking==='vertical'?0.12:0.06):0;
  const performanceRatio=(1-ADAM_PV_LOSS)*ADAM_INVERTER_EFF*trackFactor*(1+bifacialGain);
  const specificYield=ghi*365*performanceRatio; // kWh/kWp/yr
  const annualKwh=capacityKw*specificYield;
  const capacityFactor=annualKwh/(capacityKw*8760)*100;
  // Agriculture + solar revenue
  const shadeImpact=Math.max(0,Math.min(200,+adam.shadingYieldImpactPct))/100;
  const agFarmOnly=farmAcres*adam.agProfitPerAcreYr;
  const agAgrivoltaics=farmableAcres*adam.agProfitPerAcreYr*shadeImpact;
  const solarRevenue=annualKwh*adam.ppaInrPerKwh;
  const incentiveY1=annualKwh*adam.policyIncentiveInrPerKwh;
  const omY1=capacityKw*adam.omInrPerKwYr;
  const capex=capacityKw*adam.capexInrPerKw;
  const totalRevAgriY1=agAgrivoltaics+solarRevenue+incentiveY1;
  const totalRevFarmY1=agFarmOnly;
  // 25-year cashflow NPV (ADAM structure; real discount)
  let npv=-capex,cum=-capex,breakEven=null,irrGuess=null;
  const cashflows=[-capex];
  for(let y=1;y<=ADAM_ANALYSIS_YEARS;y++){
    const solar=solarRevenue*Math.pow(1+ADAM_PPA_ESCALATOR,y-1);
    const ag=agAgrivoltaics*Math.pow(1+ADAM_INFLATION,y-1);
    const om=omY1*Math.pow(1+ADAM_INFLATION,y-1);
    const pbi=y<=adam.incentiveYears?incentiveY1*Math.pow(1+ADAM_INFLATION,y-1):0;
    const cf=solar+ag+pbi-om;
    cashflows.push(cf);
    npv+=cf/Math.pow(1+ADAM_DISCOUNT_REAL,y);
    cum+=cf;
    if(breakEven==null&&cum>=0)breakEven=y;
  }
  // Simple IRR via bisection on after-tax-ignored project CF
  let lo=-0.5,hi=1.5;
  for(let i=0;i<40;i++){
    const mid=(lo+hi)/2;
    let pv=0;for(let y=0;y<cashflows.length;y++)pv+=cashflows[y]/Math.pow(1+mid,y);
    if(pv>0)lo=mid;else hi=mid;
  }
  irrGuess=(lo+hi)/2;
  const warnings=[];
  if(nRows<2)warnings.push('Few rows fit — increase acreage or reduce pitch/edge buffer.');
  if(equipmentClearanceM<1.5)warnings.push('Equipment clearance under 1.5 m may block tractors/implements.');
  if(gcr>0.55&&tracking!=='vertical')warnings.push('High GCR — check crop light and ADAM shading yield impact.');
  if(farmablePct<15)warnings.push('Farmable fraction is low; dual-use benefit may be weak.');
  return{
    method:'InSPIRE/ADAM-inspired screening · layout + cashflow (not SAM)',
    citation:'https://openei.org/wiki/InSPIRE/ADAM',
    inputs:{...adam,tiltDeg:tilt,azimuthDeg:azimuth,tracking,arrayConfig:cfg.code,arrayHeightM:height,rowPitchM:pitch,plantType:planState.plantType,ghi},
    geometry:{
      pvFootprintM:planRound(pvFootprintM,2),
      gcr:planRound(gcr,3),
      equipmentClearanceM:planRound(equipmentClearanceM,2),
      farmingBufferM:planRound(farmingBuffer,2),
      nRows,tablesPerRow,panels,
      farmAcres:planRound(farmAcres,2),
      farmableAcresCalc:planRound(farmableAcresCalc,2),
      farmablePctCalc:planRound(farmablePctCalc,1),
      farmablePct:planRound(farmablePct,1),
      farmableAcres:planRound(farmableAcres,2),
      rowLengthM:planRound(rowLength,1)
    },
    energy:{
      capacityKw:planRound(capacityKw,1),
      capacityMw:planRound(capacityMw,3),
      capacityFromLayoutKw:planRound(capacityFromLayoutKw,1),
      capacityFromAcresKw:planRound(capacityFromAcresKw,1),
      specificYield:planRound(specificYield,0),
      annualKwh:planRound(annualKwh,0),
      capacityFactor:planRound(capacityFactor,1),
      performanceRatio:planRound(performanceRatio,3),
      dcAcRatio:ADAM_DC_AC
    },
    finance:{
      currency:'INR',
      capex:planRound(capex,0),
      omY1:planRound(omY1,0),
      agFarmOnly:planRound(agFarmOnly,0),
      agAgrivoltaics:planRound(agAgrivoltaics,0),
      solarRevenueY1:planRound(solarRevenue,0),
      incentiveY1:planRound(incentiveY1,0),
      totalRevFarmY1:planRound(totalRevFarmY1,0),
      totalRevAgriY1:planRound(totalRevAgriY1,0),
      npv:planRound(npv,0),
      irrPct:planRound(irrGuess*100,1),
      breakEvenYear:breakEven,
      analysisYears:ADAM_ANALYSIS_YEARS,
      discountRate:ADAM_DISCOUNT_REAL,
      inflation:ADAM_INFLATION
    },
    warnings,
    status:capacityKw>0?'ready':'blocked'
  };
}

function planTechno(ctx){
  const r=planAdamCompute(ctx);
  const overlays=[{type:'marker',id:'adam-focus',lat:ctx.focus.lat,lon:ctx.focus.lon,color:'#0f766e',kind:'focus',label:ctx.placeLabel,detail:r.energy.capacityMw+' MWp screen'}];
  overlays.push({type:'circle',id:'adam-farm',lat:ctx.focus.lat,lon:ctx.focus.lon,radiusM:Math.sqrt(r.geometry.farmAcres*ADAM_M2_PER_ACRE/Math.PI),color:'#0f766e',fillOpacity:.12,label:r.geometry.farmAcres+' acres site'});
  const rows=[
    {id:'capacity',label:'Solar capacity',value:r.energy.capacityMw+' MWp ('+r.energy.capacityKw+' kW-dc)',status:'indicative',note:'Sized from acres/MW (ADAM 4.9) and layout packing. Not a bill of materials.'},
    {id:'gcr',label:'Ground coverage ratio',value:String(r.geometry.gcr),status:'data-driven',note:'GCR = PV footprint / row pitch (ADAM definition).'},
    {id:'clearance',label:'Equipment clearance',value:r.geometry.equipmentClearanceM+' m',status:'data-driven',note:'Inter-row gap after PV footprint and farming buffers (ADAM spacing).'},
    {id:'farmable',label:'Farmable area',value:r.geometry.farmableAcres+' acres · '+r.geometry.farmablePct+'% of site',status:'indicative',note:'Calculated farmable strip; override available in techno inputs.'},
    {id:'energy',label:'Annual energy',value:r.energy.annualKwh.toLocaleString('en-IN')+' kWh/yr',status:'indicative',note:'GHI × performance ratio × tracking factor. ADAM uses SAM/NSRDB; this is a screening proxy.'},
    {id:'cf',label:'Capacity factor',value:r.energy.capacityFactor+'%',status:'indicative',note:'Year-1 CF from the energy screen.'},
    {id:'solar-rev',label:'Solar revenue (yr 1)',value:adamMoney(r.finance.solarRevenueY1),status:'indicative',note:'Annual energy × PPA (INR/kWh).'},
    {id:'ag-rev',label:'Agriculture revenue (yr 1)',value:adamMoney(r.finance.agAgrivoltaics)+' vs farm-only '+adamMoney(r.finance.agFarmOnly),status:'indicative',note:'Farmable acres × pre-solar profit × shading yield impact.'},
    {id:'npv',label:'Project NPV (25 yr)',value:adamMoney(r.finance.npv),status:'indicative',note:'Real discount '+adamPct(r.finance.discountRate*100)+'. Rough screen only.'},
    {id:'be',label:'Break-even year',value:r.finance.breakEvenYear==null?'Beyond analysis period':('Year '+r.finance.breakEvenYear),status:'indicative',note:'First year cumulative undiscounted cashflow turns non-negative.'},
    {id:'irr',label:'Project IRR',value:r.finance.irrPct+'%',status:'indicative',note:'Pre-tax project IRR on the simplified cashflows.'}
  ];
  r.warnings.forEach((w,i)=>rows.push({id:'warn-'+i,label:'Design check',value:w,status:'gap',note:'Adjust pitch, buffers, acreage or shading impact.'}));
  const summary=r.energy.capacityMw+' MWp · GCR '+r.geometry.gcr+' · farmable '+r.geometry.farmablePct+'% · NPV '+adamMoney(r.finance.npv)+'. Inspired by NREL InSPIRE/ADAM; not a SAM feasibility run.';
  return{id:'techno',title:'Techno-economics (ADAM-inspired)',summary,status:r.status,rows,overlays,method:r.method,adam:r};
}
