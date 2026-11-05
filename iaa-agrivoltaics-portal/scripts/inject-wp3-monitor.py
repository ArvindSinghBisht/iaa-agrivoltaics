#!/usr/bin/env python3
"""Inject WP3 Monitoring into the single-file SPA (same theme as WP1/WP2)."""
from pathlib import Path

HTML = Path("/workspace/index.html")

MONITOR_CSS = """
.monitor-layout{display:grid;grid-template-columns:minmax(200px,240px) minmax(0,1fr);gap:14px;align-items:start}
.monitor-aside .monitor-nav{display:flex;flex-direction:column;gap:6px}
.monitor-aside .monitor-nav .btn{justify-content:flex-start;text-align:left}
.monitor-aside .field{display:flex;flex-direction:column;gap:4px;margin-top:8px;font-size:12px}
.monitor-aside .field select,.monitor-aside .field input,.monitor-aside .field textarea{width:100%}
.monitor-rolebar{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 12px}
.monitor-rolebar .btn{font-size:11px}
.monitor-status-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}
body.monitor-mode .workspace-pill b{letter-spacing:.04em}
body.monitor-mode #nearby-card{display:none!important}
@media(max-width:900px){.monitor-layout{grid-template-columns:1fr}}
"""

MONITOR_JS = r'''
/* ── WP3 Monitoring Tool (in-SPA route) ───────────────────────────── */
const MONITOR_ROLES=[
  {id:'beneficiary',label:'Beneficiary',short:'Submit'},
  {id:'reviewer',label:'IAA Reviewer',short:'Review'},
  {id:'management',label:'IAA Management',short:'Analytics'},
  {id:'admin',label:'System Admin',short:'Admin'}
];
const MONITOR_VIEWS={
  beneficiary:[['submit','Submit data'],['mine','My submissions']],
  reviewer:[['queue','Review queue'],['history','Decision history']],
  management:[['analytics','Programme analytics'],['approved','Approved records']],
  admin:[['access','Access & roles'],['fields','Field configuration']]
};
const MONITOR_PERIODS=[
  {id:'2025-Rabi',label:'Rabi 2025',kind:'season'},
  {id:'2025-Kharif',label:'Kharif 2025',kind:'season'},
  {id:'2025-Q4',label:'2025 Q4',kind:'quarter'},
  {id:'2026-Q1',label:'2026 Q1',kind:'quarter'}
];
const MONITOR_STORE_KEY='iaa-wp3-monitor-v1';
const MONITOR_DEFAULT_FIELDS={
  generation_kwh:'',cuf_pct:'',yield_t_ha:'',comparator_t_ha:'',
  income_agri:'',income_energy:'',women_pct:'',youth_pct:'',
  nature_practices:'',notes:''
};
let monitorState={
  role:'beneficiary',view:'submit',projectId:projects[0].id,periodId:'2025-Rabi',
  editingId:null,draft:{...MONITOR_DEFAULT_FIELDS}
};

function monitorLoad(){
  try{return JSON.parse(localStorage.getItem(MONITOR_STORE_KEY)||'{"submissions":[]}');}
  catch{return{submissions:[]};}
}
function monitorSave(db){localStorage.setItem(MONITOR_STORE_KEY,JSON.stringify(db));}
function monitorAll(){return monitorLoad().submissions||[];}
function monitorUid(){return 'MON-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,6).toUpperCase();}
function monitorPeriod(){return MONITOR_PERIODS.find(p=>p.id===monitorState.periodId)||MONITOR_PERIODS[0];}
function monitorProject(){return projects.find(p=>p.id===monitorState.projectId)||projects[0];}
function monitorStatusBadge(s){
  const kind=s==='approved'?'ok':s==='submitted'?'info':s==='returned'?'warn':s==='draft'?'gap':'gap';
  return badge(s,kind);
}
function monitorAudit(entry,action,note=''){
  entry.history=entry.history||[];
  entry.history.push({at:new Date().toISOString(),by:monitorState.role,action,note});
}

function openMonitorFromExplorer(){
  const p=currentProject();
  monitorState.projectId=p.id;
  monitorState.role='beneficiary';
  monitorState.view='submit';
  monitorState.editingId=null;
  monitorState.draft={...MONITOR_DEFAULT_FIELDS};
  navigate('monitor');
}

function monitorValidate(fields){
  const missing=[];
  if(fields.generation_kwh===''||fields.generation_kwh==null)missing.push('Generation (kWh)');
  if(fields.yield_t_ha===''||fields.yield_t_ha==null)missing.push('Crop yield (t/ha)');
  if(!fields.notes||!String(fields.notes).trim())missing.push('Submission notes');
  return missing;
}

function monitorUpsertDraft(submit){
  const db=monitorLoad();
  const p=monitorProject(),period=monitorPeriod();
  let entry=monitorState.editingId?db.submissions.find(s=>s.id===monitorState.editingId):null;
  if(!entry){
    entry={
      id:monitorUid(),projectId:p.id,projectName:p.name,district:p.district,state:p.state,
      periodId:period.id,periodLabel:period.label,periodKind:period.kind,
      status:'draft',fields:{...monitorState.draft},history:[],
      createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()
    };
    db.submissions.push(entry);
    monitorState.editingId=entry.id;
  }else{
    entry.fields={...monitorState.draft};
    entry.updatedAt=new Date().toISOString();
  }
  if(submit){
    const missing=monitorValidate(entry.fields);
    if(missing.length){
      dialog('Cannot submit', '<p>Mandatory fields still empty:</p><ul>'+missing.map(m=>'<li>'+E(m)+'</li>').join('')+'</ul><p class="small muted">Draft was saved. Complete the fields, then submit again.</p>');
      monitorSave(db);return false;
    }
    entry.status='submitted';
    entry.submittedAt=new Date().toISOString();
    entry.submittedBy='beneficiary';
    monitorAudit(entry,'submitted','Seasonal pack sent for IAA review');
  }else{
    entry.status='draft';
    monitorAudit(entry,'saved','Draft saved locally');
  }
  monitorSave(db);
  return true;
}

function monitorReview(id,decision,note){
  const db=monitorLoad();
  const entry=db.submissions.find(s=>s.id===id);
  if(!entry||entry.status!=='submitted')return;
  entry.status=decision;
  entry.reviewedAt=new Date().toISOString();
  entry.reviewedBy='reviewer';
  entry.reviewNote=note||'';
  monitorAudit(entry,decision,note||'');
  monitorSave(db);
}

function monitorApproved(){return monitorAll().filter(s=>s.status==='approved');}

function monitorAnalytics(){
  const rows=monitorApproved();
  const byDistrict={};
  let gen=0,yieldSum=0,yieldN=0,women=0,womenN=0;
  rows.forEach(r=>{
    byDistrict[r.district]=(byDistrict[r.district]||0)+1;
    const g=parseFloat(r.fields.generation_kwh);if(!isNaN(g))gen+=g;
    const y=parseFloat(r.fields.yield_t_ha);if(!isNaN(y)){yieldSum+=y;yieldN++;}
    const w=parseFloat(r.fields.women_pct);if(!isNaN(w)){women+=w;womenN++;}
  });
  return{
    projects:new Set(rows.map(r=>r.projectId)).size,
    records:rows.length,
    generation:gen,
    avgYield:yieldN?yieldSum/yieldN:null,
    avgWomen:womenN?women/womenN:null,
    byDistrict
  };
}

function monitorFormFields(){
  const f=monitorState.draft;
  const field=(id,label,type='number',step='any')=>`<label class="field">${E(label)}<input id="mon-${id}" type="${type}" step="${step}" value="${E(f[id]??'')}"></label>`;
  return `<div class="grid2 section">
    ${field('generation_kwh','Actual generation (kWh) *')}
    ${field('cuf_pct','CUF (%)')}
    ${field('yield_t_ha','Crop yield (t/ha) *')}
    ${field('comparator_t_ha','Comparator yield (t/ha)')}
    ${field('income_agri','Agri income share (%)')}
    ${field('income_energy','Energy income share (%)')}
    ${field('women_pct','Women participation (%)')}
    ${field('youth_pct','Youth participation (%)')}
  </div>
  <label class="field section">Nature-positive practices<input id="mon-nature_practices" type="text" value="${E(f.nature_practices||'')}" placeholder="e.g. drip, cover crop, managed grazing"></label>
  <label class="field">Submission notes *<textarea id="mon-notes" rows="3">${E(f.notes||'')}</textarea></label>
  <p class="small muted">* Mandatory before submit. Values stay in draft until IAA approval — they do not publish to the public explorer.</p>`;
}

function monitorReadForm(){
  const g=id=>{const el=document.getElementById('mon-'+id);return el?el.value:''};
  monitorState.draft={
    generation_kwh:g('generation_kwh'),cuf_pct:g('cuf_pct'),yield_t_ha:g('yield_t_ha'),comparator_t_ha:g('comparator_t_ha'),
    income_agri:g('income_agri'),income_energy:g('income_energy'),women_pct:g('women_pct'),youth_pct:g('youth_pct'),
    nature_practices:g('nature_practices'),notes:g('notes')
  };
}

function monitorSubmissionTable(list){
  if(!list.length)return '<p class="muted">No records in this view.</p>';
  return table(
    ['ID','Project','Period','Status','Updated'],
    list.map(s=>[
      `<button class="btn" data-mon-open="${s.id}" style="padding:2px 8px">${E(s.id)}</button>`,
      E(s.projectName),E(s.periodLabel),monitorStatusBadge(s.status),
      E((s.updatedAt||s.submittedAt||s.createdAt||'').slice(0,10))
    ])
  );
}

function monitorDetail(entry){
  if(!entry)return '';
  const f=entry.fields||{};
  return panel('Record '+entry.id,
    kv({
      'Project':entry.projectName,'Period':entry.periodLabel,'Status':entry.status,
      'Generation kWh':f.generation_kwh||'—','CUF %':f.cuf_pct||'—',
      'Yield t/ha':f.yield_t_ha||'—','Comparator t/ha':f.comparator_t_ha||'—',
      'Women %':f.women_pct||'—','Youth %':f.youth_pct||'—',
      'Nature practices':f.nature_practices||'—','Notes':f.notes||'—'
    })+
    (entry.reviewNote?`<p class="section"><strong>Reviewer note:</strong> ${E(entry.reviewNote)}</p>`:'')+
    (entry.history&&entry.history.length?`<div class="section"><div class="small muted">Audit trail</div>${table(['When','By','Action','Note'],entry.history.map(h=>[(h.at||'').replace('T',' ').slice(0,19),h.by,h.action,h.note||'—']))}</div>`:'')
  );
}

function monitorViewBody(){
  const role=monitorState.role,view=monitorState.view,p=monitorProject(),period=monitorPeriod();
  const all=monitorAll();
  const mine=all.filter(s=>s.projectId===p.id);
  const queue=all.filter(s=>s.status==='submitted');
  const decided=all.filter(s=>s.status==='approved'||s.status==='returned');
  const approved=monitorApproved();

  if(role==='beneficiary'&&view==='submit'){
    return header('Seasonal submission',p.name+' · '+period.label,
      button('Save draft','mon-save')+button('Submit for review','mon-submit',true))+
      `<div class="monitor-status-row">${badge('Restricted access','info')}${badge(period.kind,'info')}<span class="small muted">Only approved records can feed programme analytics.</span></div>`+
      panel('Reporting period & project',
        `<div class="toolbar">${select('mon-project','Project',projects.map(x=>({value:x.id,label:x.name})),p.id,false)}${select('mon-period','Period',MONITOR_PERIODS.map(x=>({value:x.id,label:x.label})),period.id,false)}</div>`)+
      panel('Indicators',monitorFormFields())+
      `<div class="actions section">${button('Save draft','mon-save')}${button('Submit for review','mon-submit',true)}</div>`;
  }

  if(role==='beneficiary'&&view==='mine'){
    return header('My submissions',p.name,'')+
      panel('Submissions for this project',monitorSubmissionTable(mine))+
      (monitorState.editingId?monitorDetail(all.find(s=>s.id===monitorState.editingId)):'');
  }

  if(role==='reviewer'&&view==='queue'){
    const open=monitorState.editingId?all.find(s=>s.id===monitorState.editingId&&s.status==='submitted'):null;
    return header('Review queue','Submitted records awaiting IAA validation','')+
      panel('Pending',monitorSubmissionTable(queue))+
      (open?monitorDetail(open)+
        `<div class="panel section"><label class="field">Reviewer note<textarea id="mon-review-note" rows="2"></textarea></label>
        <div class="actions">${button('Return for correction','mon-return')}${button('Approve & publish','mon-approve',true)}</div>
        <p class="small muted">Approval publishes into authorised analytics only — not the open Information Explorer.</p></div>`:
        '<p class="muted section">Select a submission ID to review.</p>');
  }

  if(role==='reviewer'&&view==='history'){
    return header('Decision history','Approved and returned records','')+
      panel('History',monitorSubmissionTable(decided))+
      (monitorState.editingId?monitorDetail(all.find(s=>s.id===monitorState.editingId)):'');
  }

  if(role==='management'&&view==='analytics'){
    const a=monitorAnalytics();
    return header('Programme analytics','Approved submissions only',button('Export JSON','mon-export'))+
      `<div class="metricstrip section">${[
        [String(a.projects),'Projects with approvals'],
        [String(a.records),'Approved records'],
        [a.generation?Math.round(a.generation).toLocaleString('en-IN'):'—','Generation (kWh)'],
        [a.avgYield!=null?a.avgYield.toFixed(1):'—','Avg yield t/ha']
      ].map(([n,t])=>`<div class="metric"><div class="value">${n}</div><div class="label">${t}</div></div>`).join('')}</div>`+
      panel('Geographic distribution',
        Object.keys(a.byDistrict).length
          ? table(['District','Approved records'],Object.entries(a.byDistrict).map(([d,n])=>[d,String(n)]))
          : '<p class="muted">No approved records yet. Analytics stay empty until review publishes data.</p>')+
      panel('Inclusion signal',
        kv({'Average women participation %':a.avgWomen!=null?a.avgWomen.toFixed(1):'Withheld — no approved values','Rule':'Beneficiary-level rows are not listed here; aggregates only.'}));
  }

  if(role==='management'&&view==='approved'){
    return header('Approved records','Authorised management view','')+
      panel('Approved',monitorSubmissionTable(approved))+
      (monitorState.editingId?monitorDetail(approved.find(s=>s.id===monitorState.editingId)||all.find(s=>s.id===monitorState.editingId)):'');
  }

  if(role==='admin'&&view==='access'){
    return header('Access & roles','System administration (demo)','')+
      panel('Role matrix',table(['Role','Capability'],MONITOR_ROLES.map(r=>[r.label,{
        beneficiary:'Create drafts and submit seasonal packs for assigned projects',
        reviewer:'Validate submissions; approve or return with notes',
        management:'Read approved aggregates and programme analytics',
        admin:'Configure access and field packs (demo view)'
      }[r.id]])))+
      panel('Demo note','<p>This review build uses a local browser store and a role switcher. Production WP3 requires authenticated accounts, organisation assignment and server-side audit.</p>');
  }

  if(role==='admin'&&view==='fields'){
    return header('Field configuration','Seasonal indicator pack (demo)','')+
      panel('Configured indicators',table(['Field','Required','Purpose'],[
        ['generation_kwh','Yes','Energy performance (§7.1)'],
        ['cuf_pct','No','Capacity utilisation'],
        ['yield_t_ha','Yes','Agricultural productivity (§7.2)'],
        ['comparator_t_ha','No','Control / regional baseline'],
        ['income_agri / income_energy','No','Income diversification (§7.3)'],
        ['women_pct / youth_pct','No','Inclusion (§7.6)'],
        ['nature_practices','No','Nature-positive (§7.5)'],
        ['notes','Yes','Submission context / audit']
      ]))+
      panel('Publication rule','<p>Draft and submitted values never appear as validated Information Explorer facts. Only <strong>approved</strong> records feed management analytics.</p>');
  }

  return header('Monitoring','Select a role and view','');
}

function monitor(){
  const role=MONITOR_ROLES.find(r=>r.id===monitorState.role)||MONITOR_ROLES[0];
  const views=MONITOR_VIEWS[monitorState.role]||[];
  if(!views.some(v=>v[0]===monitorState.view))monitorState.view=views[0][0];
  return `<div class="monitor-layout section">
    <aside class="panel monitor-aside">
      <div class="small muted">WP3 · Monitoring</div>
      <div class="small muted section">Act as</div>
      <div class="monitor-rolebar">${MONITOR_ROLES.map(r=>`<button class="btn ${monitorState.role===r.id?'primary':''}" data-mon-role="${r.id}">${r.short}</button>`).join('')}</div>
      <div class="small muted">Views</div>
      <div class="monitor-nav section">${views.map(([id,label])=>`<button class="btn ${monitorState.view===id?'primary':''}" data-mon-view="${id}">${label}</button>`).join('')}</div>
      <div class="small muted section">Context</div>
      <p class="small">${E(monitorProject().name)}<br><span class="muted">${E(monitorProject().district)} · ${E(monitorPeriod().label)}</span></p>
      <div class="actions section">${button('Back to explorer','mon-back')}</div>
      <p class="small muted">Restricted module. Role switcher is for this review build only.</p>
    </aside>
    <div class="monitor-main">${monitorViewBody()}</div>
  </div>`;
}

function bindMonitor(){
  document.querySelectorAll('[data-mon-role]').forEach(b=>b.onclick=()=>{monitorState.role=b.dataset.monRole;monitorState.view=(MONITOR_VIEWS[monitorState.role]||[['submit']])[0][0];monitorState.editingId=null;render()});
  document.querySelectorAll('[data-mon-view]').forEach(b=>b.onclick=()=>{monitorState.view=b.dataset.monView;monitorState.editingId=null;render()});
  document.querySelectorAll('[data-mon-open]').forEach(b=>b.onclick=()=>{
    const id=b.dataset.monOpen;monitorState.editingId=id;
    const entry=monitorAll().find(s=>s.id===id);
    if(entry&&monitorState.role==='beneficiary'&&(entry.status==='draft'||entry.status==='returned')){
      monitorState.view='submit';monitorState.draft={...MONITOR_DEFAULT_FIELDS,...entry.fields};monitorState.periodId=entry.periodId;monitorState.projectId=entry.projectId;
    }
    render();
  });
  const pj=document.getElementById('mon-project');
  if(pj)pj.onchange=()=>{monitorState.projectId=pj.value;render()};
  const pd=document.getElementById('mon-period');
  if(pd)pd.onchange=()=>{monitorState.periodId=pd.value;render()};
}

function monitorExportApproved(){
  const payload={
    title:'IAA monitoring analytics export',
    generatedAt:new Date().toISOString(),
    notice:'Approved records only. Drafts and submitted-unapproved rows are excluded.',
    analytics:monitorAnalytics(),
    records:monitorApproved()
  };
  download('IAA-monitoring-approved.json',JSON.stringify(payload,null,2),'application/json');
}
'''


def main() -> None:
    html = HTML.read_text(encoding="utf-8")

    # CSS before </style>
    if ".monitor-layout{" not in html:
        html = html.replace(
            "body.plan-mode #nearby-card{display:none!important}",
            "body.plan-mode #nearby-card{display:none!important}" + MONITOR_CSS,
            1,
        )

    # Header pill + monitoring link
    old_header = (
        '<div class="workspace-pill">IAA PORTAL <b>WP1 · WP2</b></div>'
        '<span id="breadcrumb"></span>'
        '<a class="header-end" href="#plan" data-route="plan" style="color:inherit;text-decoration:none;border-bottom:1px solid currentColor">Open planning →</a>'
    )
    new_header = (
        '<div class="workspace-pill">IAA PORTAL <b>WP1 · WP2 · WP3</b></div>'
        '<span id="breadcrumb"></span>'
        '<a class="header-end" href="#monitor" data-route="monitor" style="color:inherit;text-decoration:none;border-bottom:1px solid currentColor;margin-left:14px">Open monitoring →</a>'
        '<a class="header-end" href="#plan" data-route="plan" style="color:inherit;text-decoration:none;border-bottom:1px solid currentColor">Open planning →</a>'
    )
    if old_header not in html:
        raise SystemExit("header block not found")
    html = html.replace(old_header, new_header, 1)

    # Routes — insert monitor after plan
    old_routes = "const routes=[['home','WP1 home'],['plan','Planning Tool'],"
    new_routes = "const routes=[['home','WP1 home'],['plan','Planning Tool'],['monitor','Monitoring Tool'],"
    if old_routes not in html:
        raise SystemExit("routes not found")
    html = html.replace(old_routes, new_routes, 1)

    # handleAction monitor
    old_mon = (
        "if(a==='monitor'){dialog('Monitoring access',kv({'Selected project':currentProject().name,"
        "'Project ID':currentProject().id,'Location':state.district,'Dataset version':'2025.1'})"
        "+'<p class=\"section\">Authorised project users access monitoring after account and assignment approval.</p>');return}"
    )
    new_mon = (
        "if(a==='monitor'){openMonitorFromExplorer();return}"
        "if(a==='mon-back'){navigate('map');return}"
        "if(a==='mon-save'){monitorReadForm();monitorUpsertDraft(false);dialog('Draft saved',"
        "'<p>Saved locally for '+E(monitorProject().name)+'. Not visible as validated dashboard data.</p>');render();return}"
        "if(a==='mon-submit'){monitorReadForm();if(monitorUpsertDraft(true)){dialog('Submitted for review',"
        "'<p>IAA reviewers can approve or return this pack. It is not published yet.</p>');monitorState.view='mine';render()}return}"
        "if(a==='mon-approve'){const note=(document.getElementById('mon-review-note')||{}).value||'';"
        "if(!monitorState.editingId)return;monitorReview(monitorState.editingId,'approved',note);"
        "dialog('Approved','<p>Record published to authorised analytics only.</p>');monitorState.editingId=null;render();return}"
        "if(a==='mon-return'){const note=(document.getElementById('mon-review-note')||{}).value||'Returned for correction';"
        "if(!monitorState.editingId)return;monitorReview(monitorState.editingId,'returned',note);"
        "dialog('Returned','<p>Beneficiary can correct and resubmit.</p>');monitorState.editingId=null;render();return}"
        "if(a==='mon-export'){monitorExportApproved();return}"
    )
    if old_mon not in html:
        raise SystemExit("monitor handleAction not found")
    html = html.replace(old_mon, new_mon, 1)

    # Inject JS before render (after plan block if present)
    marker = "function render(){"
    if "function monitor(){" not in html:
        if marker not in html:
            raise SystemExit("render not found")
        html = html.replace(marker, MONITOR_JS + "\n" + marker, 1)

    # Icons / labels
    old_icons = "({home:'⌂',plan:'◇',map:'◈',"
    new_icons = "({home:'⌂',plan:'◇',monitor:'◉',map:'◈',"
    if old_icons not in html:
        raise SystemExit("icons not found")
    html = html.replace(old_icons, new_icons, 1)

    old_labels = "({home:'Home',plan:'Plan',map:'Layers',"
    new_labels = "({home:'Home',plan:'Plan',monitor:'Monitor',map:'Layers',"
    if old_labels not in html:
        raise SystemExit("labels not found")
    html = html.replace(old_labels, new_labels, 1)

    # Breadcrumb / mode class
    old_crumb = (
        "document.getElementById('breadcrumb').textContent=(state.route==='plan'?'WP2':'WP1')+' / '"
        "+routes.find(r=>r[0]===state.route)[1];document.body.classList.toggle('plan-mode',state.route==='plan');"
    )
    new_crumb = (
        "document.getElementById('breadcrumb').textContent="
        "(state.route==='plan'?'WP2':state.route==='monitor'?'WP3':'WP1')+' / '"
        "+routes.find(r=>r[0]===state.route)[1];"
        "document.body.classList.toggle('plan-mode',state.route==='plan');"
        "document.body.classList.toggle('monitor-mode',state.route==='monitor');"
    )
    if old_crumb not in html:
        raise SystemExit("crumb not found")
    html = html.replace(old_crumb, new_crumb, 1)

    # Route map + bind
    old_map = (
        "if(state.route!=='plan')clearPlanOverlays();"
        "app.innerHTML=({home,plan,shading,map,district,projects:registry,project,compare,catalogue,dataset,"
        "livestock,knowledge,resource,policy,downloads,methods,admin}[state.route]||home)();"
        "bind();if(state.route==='plan')bindPlan();"
    )
    new_map = (
        "if(state.route!=='plan')clearPlanOverlays();"
        "app.innerHTML=({home,plan,monitor,shading,map,district,projects:registry,project,compare,catalogue,dataset,"
        "livestock,knowledge,resource,policy,downloads,methods,admin}[state.route]||home)();"
        "bind();if(state.route==='plan')bindPlan();if(state.route==='monitor')bindMonitor();"
    )
    if old_map not in html:
        raise SystemExit("route map not found")
    html = html.replace(old_map, new_map, 1)

    # Map sync for monitor focus (insert before plan branch or shading)
    old_sync_plan = "else if(state.route==='plan'){"
    if old_sync_plan in html and "state.route==='monitor'" not in html[html.find("function sync()"):html.find("function sync()") + 3500]:
        mon_sync = (
            "else if(state.route==='monitor'){const p=monitorProject();coords=[[p.lat,p.lon]];"
            "title=p.name;sub='WP3 monitoring · '+monitorState.role+' · '+monitorPeriod().label;zoom=11;"
            "key+=':monitor:'+p.id+':'+monitorState.periodId;"
            "L.circleMarker(coords[0],{radius:9,color:'#3559c4',weight:3,fillColor:'#f0f3ff',fillOpacity:1})"
            ".addTo(focusGroup).bindTooltip('Monitoring focus · '+p.name)}"
        )
        html = html.replace(old_sync_plan, mon_sync + old_sync_plan, 1)

    # Home CTA
    old_home = "${go('map','Explore layers')}${go('plan','Open planning')}${go('shading','Open shading tool')}"
    new_home = (
        "${go('map','Explore layers')}${go('plan','Open planning')}"
        "${go('monitor','Open monitoring')}${go('shading','Open shading tool')}"
    )
    if old_home not in html:
        raise SystemExit("home actions not found")
    html = html.replace(old_home, new_home, 1)

    # Project page: add Monitor this site button next to Plan
    old_proj_actions = "button('Export profile','export-profile')+button('Plan this site','plan')"
    new_proj_actions = (
        "button('Export profile','export-profile')+button('Plan this site','plan')"
        "+button('Monitor this site','monitor')"
    )
    if old_proj_actions in html:
        html = html.replace(old_proj_actions, new_proj_actions, 1)

    HTML.write_text(html, encoding="utf-8")
    print(f"Updated {HTML} ({HTML.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
