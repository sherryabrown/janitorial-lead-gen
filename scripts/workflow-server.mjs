import { procurementSchedules } from './lib/procurement-schedules.mjs';
import {profileCapabilities} from './lib/procurement-capabilities.mjs';
import {persistPendingRunResults} from './lib/persisted-run-results.mjs';
import {persistCapabilityReadiness} from './lib/persisted-capability-readiness.mjs';
import {guidedSourceResolution} from './lib/guided-source-resolution.mjs';
import {adminCatalog} from './lib/admin-catalog.mjs';
import { countyTriggers } from './lib/county-triggers.mjs';
import { workflowAudit } from './lib/workflow-audit.mjs';
import { one } from './lib/hosted-store.mjs';
import { statewideSam } from './lib/hosted-sam.mjs';
import { attentionService } from './lib/hosted-attention.mjs';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { restrictedImportPoolOptions } from './lib/restricted-import-connection.mjs';
import {nativeRehearsal} from './lib/native-sql-rehearsal.mjs';
import { captureArtifactStore } from './lib/capture-artifacts.mjs';
import { hostedWorkflow } from './lib/hosted-workflow.mjs';
import { importJobs } from './lib/hosted-import-jobs.mjs';
import { postgresTransport } from './lib/hosted-import.mjs';
import { workflowServer } from './lib/workflow-http.mjs';
import { discoveryService } from './lib/hosted-discovery.mjs';
import { browserService } from './lib/hosted-browser.mjs';
import { startupBrowserBenchmark } from './lib/browser-feasibility.mjs';
import {executeKnownSources} from './lib/known-source-collection.mjs';
const project='zreplhkoxswtzxlchtjf';
const env=process.env;
if(env.SUPABASE_URL!==`https://${project}.supabase.co` || !env.SUPABASE_SERVICE_ROLE_KEY)
  throw new Error('Pinned Supabase URL and server-only service key required');
const db=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const artifacts=captureArtifactStore(db,env.PROCUREMENT_CAPTURE_ARTIFACTS);
const audit=workflowAudit(db);
let sourceResolution;
const poolOptions=restrictedImportPoolOptions(env,project);
const pool=poolOptions?new pg.Pool(poolOptions):null;
const rehearsalOptions=restrictedImportPoolOptions(env,project,{rehearsal:true});
const rehearsalPool=rehearsalOptions?new pg.Pool(rehearsalOptions):null;
const transport=pool?postgresTransport(pool,project):null;
const provider=name=>({key:env[`${name}_API_KEY`],model:env[`${name}_MODEL`],rateVersion:env[`${name}_RATE_VERSION`],
  inputUsdPerMillion:Number(env[`${name}_INPUT_USD_PER_MILLION`]),outputUsdPerMillion:Number(env[`${name}_OUTPUT_USD_PER_MILLION`])});
const aiConfig={enabled:env.PROCUREMENT_AI_ENABLED==='true',monthlyUsd:Number(env.PROCUREMENT_MONTHLY_AI_USD??0),
  openai:provider('OPENAI'),anthropic:provider('ANTHROPIC')};
const sam=statewideSam({db,project,serverKey:()=>env.SUPABASE_SERVICE_ROLE_KEY,artifacts,automaticImport:id=>imports.prepareAutomatic(id),validateCollection:()=>imports.assertAutomaticCollectable()});
const imports=importJobs({db,project,transport,artifacts,samSavedRuns:sam.savedRuns,
  countyEvidence:(id,candidates)=>workflow.countyEvidence(id,candidates),
  rehearse:rehearsalPool?nativeRehearsal(rehearsalPool):null});
const workflow=hostedWorkflow({db,project,serverKey:()=>env.SUPABASE_SERVICE_ROLE_KEY,artifacts,aiConfig,audit,processJob:(job,c,save)=>
  c.guided_entry?sourceResolution.step(job,c,save):c.stage.startsWith('discovery_')?discovery.step(job,c,save):c.stage.startsWith('sam_')?sam.step(job,c,save):imports.step(job,c,save),
  automaticCounty:id=>imports.prepareCounty(id),captureBrowser:(id,actor)=>browser.captureWorker(id,actor),canCaptureBrowser:id=>browser.canCaptureWorker(id)});
let running=false;
let benchmarking=Boolean(env.PROCUREMENT_BROWSER_BENCHMARK_ID);
function kick() {
  if(running||benchmarking)return;running=true;
  // Requests and private due/pending-work wakes share this serialized worker. Each claim persists one bounded stage.
  setImmediate(async()=>{
    const started=Date.now();
    try {
      const saveResults=async()=>{
        try{await persistPendingRunResults(db,{onError:()=>console.error('Saved run result pending; verified execution evidence is unchanged.')});await persistCapabilityReadiness(db);}
        catch{console.error('Saved run reporting unavailable; execution can continue.');}
      };
      await saveResults();
      while(Date.now()-started<120000 && (await workflow.step() || await triggers.step())) await saveResults();
    }
    catch {console.error('Workflow stage interrupted; inspect saved status before retry.');}
    finally {running=false;}
  });
}
const discovery=discoveryService({db,project,artifacts,transport,rehearse:rehearsalPool?nativeRehearsal(rehearsalPool):null,
  guardGuidedRepair:(job,c)=>sourceResolution.guardMethod(job,c),prepareGuidedCapture:(job,c,save)=>sourceResolution.prepareMethodCapture(job,c,save),finalizeGuidedRepair:(job,c,save)=>sourceResolution.finalizeMethod(job,c,save),
  continueCollection:workflow.continueVerifiedCollection,
  collect:async({requestId,sourceCode,planOnly})=>{
    const request=await one(db,'procurement_search_requests',requestId);
    return executeKnownSources({db,project,serverKey:()=>env.SUPABASE_SERVICE_ROLE_KEY,
      command:planOnly||request.workflow_control?.check_updates===false?'plan':'run',requestId,selectedSourceCode:sourceCode,maxJobs:4,retryPartial:false});
  }});
sourceResolution=guidedSourceResolution({db,project,artifacts,transport,rehearse:rehearsalPool?nativeRehearsal(rehearsalPool):null});
const browser=browserService({db,artifacts,sessionKey:env.PROCUREMENT_SESSION_ENCRYPTION_KEY,
  environmentId:env.RENDER_SERVICE_ID&&env.RENDER_GIT_COMMIT?`${env.RENDER_SERVICE_ID}:${env.RENDER_GIT_COMMIT}`:null,
  profile:env.PROCUREMENT_BUSINESS_PROFILE?JSON.parse(env.PROCUREMENT_BUSINESS_PROFILE):{},exclusive:async operation=>{
  if(running||benchmarking)throw Error('Worker is busy; resume this bounded browser action after the active stage');
  running=true;try{return await operation();}finally{running=false;}
}});
const triggers=countyTriggers({db,discovery,workflow,audit,automaticCounty:id=>imports.prepareCounty(id)});
const schedules=procurementSchedules({db,triggers});
const server=workflowServer({workflow,imports,discovery,sourceResolution,kick,triggers,schedules,catalog:adminCatalog({db}),schedulerKey:env.PROCUREMENT_SCHEDULER_KEY,aiPolicy:aiConfig,audit,db,
  capabilities:actor=>profileCapabilities(db,actor),
  attention:attentionService(db),
  browser,
  authenticate:async token=>{const {data,error}=await db.auth.getUser(token);return error?null:data.user;},
  allowedOrigins:(env.PROCUREMENT_ALLOWED_ORIGINS??'').split(',').filter(Boolean),
  sam:sam.submit,samPacket:sam.packet,samStatus:sam.status,samReconcile:sam.reconcile,samHistory:sam.history,samProcess:sam.processSaved});
server.requestTimeout=15000;server.headersTimeout=10000;
server.listen(Number(env.PORT??8080),env.HOST??'0.0.0.0',()=>console.log('Procurement backend listening; frontend unchanged.'));
if(benchmarking)void startupBrowserBenchmark({db,artifacts,id:env.PROCUREMENT_BROWSER_BENCHMARK_ID})
  .then(result=>console.log(`Public browser benchmark: ${result.status}; private receipt saved.`))
  .catch(()=>console.error('Public browser benchmark blocked; inspect private evidence.'))
  .finally(()=>{benchmarking=false;});
process.on('SIGTERM',()=>{server.close();pool?.end();rehearsalPool?.end();});
