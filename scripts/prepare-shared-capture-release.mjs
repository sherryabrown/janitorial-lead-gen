// Offline package preparation only. It cannot deploy, apply SQL or authorize production.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';

const root=resolve('outputs/deployment/shared-capture-build');
const read=async name=>JSON.parse(await readFile(join(root,name),'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const qualification=await read('qualification.json'),full=await read('full-rehearsal-receipt.json'),restore=await read('independent-full-restore-receipt.json');
const start=JSON.parse(await readFile('outputs/deployment/supabase-cleanup/build-export-start.json','utf8'));
const backup=JSON.parse(await readFile(join(start.folder,'export-receipt.json'),'utf8'));
const recovery=JSON.parse(await readFile(join(start.folder,'independent-restore-receipt.json'),'utf8'));
if(qualification.check_exit_code!==0||qualification.native_access_exit_code!==0||!full.all_hydrated_and_inverse_digests_match||
  !restore.independent_process||!restore.exact_capture_digest_matches||full.source_digest!==restore.source_digest||
  full.captures!==backup.captures||full.captures!==recovery.captures||!backup.source_inventory_stable||!recovery.all_encoded_and_decoded_hashes_match)
  throw Error('Complete repository/native/full-data/independent recovery qualification required');
const files=[
  'supabase/migrations/20261214000100_shared_capture_bodies.sql','supabase/migrations/20261214000200_shared_browser_capture.sql',
  'supabase/functions/source-api/index.ts','supabase/functions/_shared/source-api.mjs',
  'scripts/lib/capture-store.mjs','scripts/lib/hosted-store.mjs','scripts/lib/known-source-collection.mjs','scripts/lib/source-change.mjs',
  'scripts/lib/guided-source-resolution.mjs','scripts/lib/official-link-discovery.mjs','scripts/lib/hosted-browser.mjs',
  'scripts/lib/hosted-discovery.mjs','scripts/lib/hosted-workflow.mjs','scripts/lib/public-capture-reuse.mjs',
  'scripts/known-source-workflow.mjs','scripts/known-source-review.mjs','scripts/ardot-review.mjs','scripts/source-access.mjs',
  'scripts/verify-public-methods.mjs','scripts/verify-state-listing.mjs','scripts/export-procurement-capture-bodies.mjs',
  'scripts/export-scheduling-management-backup.ps1','scripts/shared-capture-maintenance.ps1',
  'scripts/sql/install-procurement-capture-export.sql','scripts/sql/cutover-shared-capture-bodies.sql','scripts/sql/rollback-shared-capture-bodies.sql',
];
const assets=[];for(const path of files)assets.push({path,sha256:sha(await readFile(path))});
const backupPath=join(start.folder,'manifest.json.aes');
const release={created_at:new Date().toISOString(),project_ref:'zreplhkoxswtzxlchtjf',local_qualification_complete:true,
  production_readiness_verified:false,
  pending_production_checks:['Current affected-data backup and independent recovery','Measured database/WAL headroom','Pinned backend, Edge source-api, SQL browser writer and CLI deployment/readback','Worker coordination and exact current capture/reference baseline','Separately authorized production release'],
  backup_manifest_path:backupPath,backup_manifest_sha256:sha(await readFile(backupPath)),captures:backup.captures,
  unique_encoded_bodies:full.unique_encoded_bodies,capture_digest:full.source_digest,assets,
  qualification:{...qualification,full_rehearsal_sha256:sha(await readFile(join(root,'full-rehearsal-receipt.json'))),independent_restore_sha256:sha(await readFile(join(root,'independent-full-restore-receipt.json')))},
  scope:'Qualified local implementation and affected capture recovery; no production rollout or whole-project restore claimed.'};
const folder=join(root,'packages');await mkdir(folder,{recursive:true});
const content=JSON.stringify(release,null,2),path=join(folder,'release-'+sha(content).slice(0,16)+'.json');
await writeFile(path,content,{flag:'wx'});console.log(JSON.stringify({path,local_qualification_complete:true,production_readiness_verified:false}));
