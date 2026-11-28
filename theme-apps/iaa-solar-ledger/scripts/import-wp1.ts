import {config} from 'dotenv';
config({path:['.env.local','.env'],quiet:true});
if(process.env.MIGRATION_DATABASE_URL)process.env.DATABASE_URL=process.env.MIGRATION_DATABASE_URL;
const {importWP1}=await import('../src/services/wp1-import');
const {pool}=await import('../src/infrastructure/database/connection');
try{console.log(JSON.stringify(await importWP1(),null,2));}catch(error){console.error('WP1 import failed. Check setup and database access.',(error as {code?:string}).code||'');process.exitCode=1;}finally{await pool().end();}
