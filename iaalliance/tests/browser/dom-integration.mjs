import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import next from 'next';
import {JSDOM,VirtualConsole} from 'jsdom';
import {embeddedDatabase} from '../embedded/database.ts';
import {importWP1} from '../../src/services/wp1-import.ts';
const fixture=await embeddedDatabase();
const app=next({dev:false,hostname:'127.0.0.1',port:4322});
const server=createServer((req,res)=>app.getRequestHandler()(req,res));
const checks=[],errors=[];let dom;
async function wait(predicate,message){for(let i=0;i<200;i++){if(predicate())return;await new Promise(r=>setTimeout(r,50));}throw new Error('Timed out: '+message);}
try{
 await importWP1();await app.prepare();await new Promise(resolve=>server.listen(4322,'127.0.0.1',resolve));
 const console=new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
 dom=new JSDOM(await readFile('public/portal/index.html','utf8'),{url:'http://127.0.0.1:4322/portal/index.html',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:console});
 const {window:w}=dom,doc=w.document;
 w.fetch=(url,options={})=>{const headers=new Headers(options.headers||{});if(!headers.has('Sec-Fetch-Site'))headers.set('Sec-Fetch-Site','same-origin');return fetch(String(url),{...options,headers});};w.ResizeObserver=class{observe(){}disconnect(){}};
 w.SVGSVGElement.prototype.createSVGRect=()=>({});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 w.eval(await readFile('public/portal/vendor/leaflet.js','utf8'));const wrapped=w.L.latLng(40.89376983155764,-279.1599403002295).wrap();assert.ok(wrapped.lng>=-180&&wrapped.lng<=180);assert.ok(Math.abs(wrapped.lng-80.8400596997705)<0.00001);checks.push('Wrapped map longitude resolves to a valid geographic coordinate');
 w.eval((await readFile('public/portal/api.js','utf8')).replaceAll('export ','')+'\nglobalThis.__api={api,escape,label,value};');
 w.eval((await readFile('public/portal/record-list.js','utf8')).replace(/^import[^\n]+\n/,'const {api,escape:e,value}=globalThis.__api;\n').replaceAll('export ','')+'\nglobalThis.__renderRecords=renderRecords;');
 w.eval((await readFile('public/portal/dashboard.js','utf8')).replace(/^(?:import[^\n]+\n)+/,'const {api,escape:e,label,value}=globalThis.__api;\nconst renderRecords=globalThis.__renderRecords;\n'));
 const text=()=>doc.getElementById('content').textContent;
 const click=sel=>{const el=doc.querySelector(sel);assert.ok(el,sel);el.click();};
 const select=async(id,value)=>{const el=doc.getElementById(id);el.value=value;el.dispatchEvent(new w.Event('change',{bubbles:true}));};
 await wait(()=>text().includes('India'),'overview');assert.match(doc.getElementById('status').textContent,/2,892 matching/);assert.equal(doc.querySelector('.welcome-card'),null);assert.ok(doc.querySelectorAll('.location-section').length===5);checks.push('India-first location sheet renders five practical questions without a welcome card');
 click('[data-view="projects"]');await wait(()=>text().includes('Adarsh Jeevan Solar Farm'),'projects');
 await fixture.pool.query("UPDATE wp1.records SET name='Database changed this project' WHERE dataset_key='agrivoltaics' AND source_row=2");click('#refresh');await wait(()=>text().includes('Database changed this project'),'database edit reflected');checks.push('Database change appears in dashboard after refresh');
 click('#content [data-open]');await wait(()=>doc.getElementById('record-dialog').open,'details');assert.match(doc.getElementById('record-content').textContent,/Capacity \(MW\)/);click('#close-dialog');checks.push('Full source record fetched on selection');click('[data-view="home"]');await wait(()=>text().includes('5,099'),'all categories restored');checks.push('Returning to Map restores agriculture and livestock after project browsing');click('[data-view="projects"]');await wait(()=>text().includes('Database changed this project'),'project filter restored');
 click('#map-toggle');assert.ok(doc.getElementById('workspace').classList.contains('floating'));const mapNode=doc.getElementById('map');assert.equal(doc.getElementById('filter-drawer').hidden,true);click('#change-location');assert.equal(doc.getElementById('filter-drawer').hidden,false);click('#close-filters');checks.push('Location filters are revealed on demand; five main tasks stay visible');
 click('[data-view="home"]');await wait(()=>!!doc.querySelector('[data-goto="explore"]'),'explore link');
 click('[data-goto="explore"]');await select('dataset','egg-production');doc.getElementById('layer-control').open=true;const eggLayer=doc.querySelector('#layer-control input[data-layer="egg-production"]');eggLayer.checked=true;eggLayer.dispatchEvent(new w.Event('change',{bubbles:true}));await wait(()=>doc.getElementById('status').textContent.includes('5,099 matching'),'egg data');await select('state','Chhattisgarh');await wait(()=>!!doc.querySelector('#district option[value="Durg"]'),'district choices');await select('district','Durg');await wait(()=>!!doc.querySelector('#year option[value="2007"]'),'period choices');await select('year','2007');await wait(()=>doc.getElementById('status').textContent.startsWith('1 matching'),'filtered record');assert.match(text(),/1404.19/);checks.push('Source-driven state, district and period filters render livestock data');
 assert.equal(doc.getElementById('map'),mapNode);checks.push('Map instance persists across screens and floating mode');
 const first=doc.querySelector('#content [data-compare]');first.checked=true;first.dispatchEvent(new w.Event('change',{bubbles:true}));click('#reset');await wait(()=>doc.getElementById('status').textContent.includes('2,892 matching'),'reset');const second=doc.querySelector('#content [data-compare]');second.checked=true;second.dispatchEvent(new w.Event('change',{bubbles:true}));click('[data-view="compare"]');await wait(()=>text().includes('Different dataset types:'),'comparison');checks.push('Comparison fetches selected IDs and rejects cross-unit ranking');
 click('[data-view="home"]');await wait(()=>!!doc.querySelector('[data-goto="catalogue"]'),'catalogue link');
 click('[data-goto="catalogue"]');await wait(()=>text().includes('Understand every source'),'catalogue');assert.match(text(),/road length/);checks.push('Catalogue renders provenance, exact source fields and quality warning');
 click('[data-view="shading"]');await wait(()=>!!doc.getElementById('shading-form'),'shading');const form=doc.getElementById('shading-form');for(const [k,v]of Object.entries({height:'2',width:'2',pitch:'6',tilt:'0',sunElevation:'45'}))form.elements[k].value=v;form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await wait(()=>doc.getElementById('shading-result').textContent.includes('4.00 m'),'backend calculation');assert.ok(doc.querySelector('#array-illustration svg'));checks.push('Combined shading form calls backend and displays computed result with layout illustration');click('[data-view="knowledge"]');await wait(()=>text().includes('Solar and farming, explained simply'),'learning');assert.ok(doc.querySelectorAll('.learning-list details').length>=5);checks.push('Learn uses expandable plain-language questions');
 w.fetch=(url,options)=>String(url).includes('/dashboard/summary')?Promise.resolve(new Response(JSON.stringify({error:{message:'Test backend outage'}}),{status:503,headers:{'Content-Type':'application/json'}})):fetch(String(url),options);click('#refresh');await wait(()=>text().includes('Unable to load records'),'error state');assert.ok(!text().includes('Adarsh'));w.fetch=(url,options)=>fetch(String(url),options);click('[data-view="home"]');await wait(()=>text().includes('India'),'recovery');checks.push('API outage shows error without sample fallback and recovers');
 assert.deepEqual(errors,[]);process.stdout.write(JSON.stringify({passed:checks.length,checks,domErrors:errors},null,2)+'\n');
}catch(error){console.error(error);process.exitCode=1;}
finally{dom?.window.close();await new Promise(resolve=>server.close(()=>resolve()));await app.close();await fixture.close();}
if(process.exitCode)process.exit(process.exitCode);
