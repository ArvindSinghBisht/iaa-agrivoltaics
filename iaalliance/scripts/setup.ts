import {config} from 'dotenv';
import {readFile,writeFile,access} from 'node:fs/promises';
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {bootstrapAdministrator} from '../src/services/accounts';
import {hasLocalAdministrator} from '../src/repositories/accounts.repository';
import {pool} from '../src/infrastructure/database/connection';
import {authenticationMode} from '../src/config/authentication';
config({path:['.env.local','.env'],quiet:true});
const interactive=!!stdin.isTTY;
async function question(label:string){if(!interactive)throw new Error('SETUP_INPUT_REQUIRED');const rl=createInterface({input:stdin,output:stdout});try{return (await rl.question(label)).trim();}finally{rl.close();}}
async function secret(label:string){if(!interactive)throw new Error('SETUP_INPUT_REQUIRED');stdout.write(label);stdin.setRawMode(true);stdin.resume();return new Promise<string>((resolve,reject)=>{let value='';const finish=()=>{stdin.off('data',onData);stdin.setRawMode(false);stdin.pause();stdout.write('\n');};const onData=(chunk:Buffer)=>{for(const ch of chunk.toString()){if(ch==='\u0003'){finish();reject(new Error('SETUP_CANCELLED'));return;}if(ch==='\r'||ch==='\n'){finish();resolve(value);return;}if(ch==='\u007f'||ch==='\b'){if(value){value=value.slice(0,-1);stdout.write('\b \b');}}else if(ch>=' '&&value.length<4096){value+=ch;stdout.write('*');}}};stdin.on('data',onData);});}
async function storeSettings(settings:Record<string,string>){let text='';try{text=await readFile('.env','utf8');}catch{}for(const [key,value] of Object.entries(settings)){const pattern=new RegExp('^\\s*'+key+'\\s*=.*$','m');const line=key+'='+JSON.stringify(value);text=pattern.test(text)?text.replace(pattern,()=>line):text.trimEnd()+'\n'+line+'\n';}await writeFile('.env',text.trimStart(),{mode:0o600});}
let initialized=false;
try{
 console.log('IAA backend setup — no manual SQL is required.');
 if(!process.env.DATABASE_URL){process.env.DATABASE_URL=await secret('PostgreSQL connection URL (hidden): ');const url=new URL(process.env.DATABASE_URL);if(!['postgres:','postgresql:'].includes(url.protocol))throw new Error('INVALID_DATABASE_URL');await storeSettings({DATABASE_URL:process.env.DATABASE_URL});}
 if(!process.env.MIGRATION_DATABASE_URL){const direct=new URL(process.env.DATABASE_URL);if(direct.hostname.endsWith('.neon.tech'))direct.hostname=direct.hostname.replace('-pooler.','.');process.env.MIGRATION_DATABASE_URL=direct.toString();await storeSettings({MIGRATION_DATABASE_URL:process.env.MIGRATION_DATABASE_URL});}
 if(!process.env.AUTH_MODE){process.env.AUTH_MODE=authenticationMode();await storeSettings({AUTH_MODE:process.env.AUTH_MODE});}
 console.log('Applying application database updates...');await import('./migrate');
 // The CLI uses the migration owner to initialize accounts/grants; the web process keeps its runtime URL.
 process.env.DATABASE_URL=process.env.MIGRATION_DATABASE_URL;initialized=true;
 if(authenticationMode()==='local'){
  if((await hasLocalAdministrator()).rowCount)console.log('An administrator is already configured. Existing passwords were left unchanged.');
  else{const email=process.env.ADMIN_EMAIL??await question('Administrator email: ');const displayName=process.env.ADMIN_NAME??'IAA Administrator';const password=process.env.ADMIN_PASSWORD??await secret('Administrator password (at least 12 characters): ');await bootstrapAdministrator({email,displayName,password});console.log('Administrator sign-in initialized. The password was not saved in source files.');}
 }else console.log('OIDC mode retained. Provision your external identity subject using the administrator tooling.');
 const client=pool();if((await client.query("SELECT 1 FROM pg_roles WHERE rolname='iaa_app'")).rowCount){await client.query(await readFile('db/runtime-grants.sql','utf8'));console.log('Runtime access updated.');}
 console.log('Importing supplied WP1 data...');const {importWP1}=await import('../src/services/wp1-import');console.log(JSON.stringify(await importWP1()));
 console.log('Setup complete. Run npm run dev, then open http://localhost:3000/backend/.');
}catch(error){const e=error as {code?:string;name?:string;message?:string};if(e.code==='BOOTSTRAP_ACCOUNT')console.error(e.message);else if(e.name==='ZodError')console.error('Setup input is invalid. Use a valid email and a password of at least 12 characters.');else if(e.message==='SETUP_INPUT_REQUIRED')console.error('For unattended setup, set DATABASE_URL, MIGRATION_DATABASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD in your environment.');else if(e.message==='SETUP_CANCELLED')console.error('Setup cancelled.');else if(e.code==='23505')console.error('That email already exists. Use another email or the existing administrator account.');else if(e.message?.startsWith('Applied migration checksum changed:')||e.message?.startsWith('Migrations need'))console.error(e.message);else console.error('Setup could not finish. Check database access, owner permissions and configuration.',e.code?'Database code: '+e.code:'');process.exitCode=1;}finally{if(initialized){const state=globalThis as unknown as {iaaPool?:{end:()=>Promise<void>}};if(state.iaaPool)await state.iaaPool.end();}}
