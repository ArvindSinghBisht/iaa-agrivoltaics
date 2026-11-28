import {config} from 'dotenv';
// Load local configuration before the standalone server changes its working directory.
// Hosting platforms should supply these settings through process environment variables.
config({path:['.env.local','.env'],quiet:true});
