// Offline preparation only. No credential lookup, database connection or apply mode.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {planSamDuplicateRepair,samDuplicateRepairSql} from './lib/sam-duplicate-repair.mjs';
import {hash} from './lib/reviewed-batch.mjs';
const args=process.argv.slice(2),options={};
for(let i=0;i<args.length;i+=2){if(!['--before','--out','--original','--duplicates'].includes(args[i])||!args[i+1]||options[args[i]])throw Error('Use --before FILE --out NEW_DIRECTORY --original UUID --duplicates UUID,UUID');options[args[i]]=args[i+1];}
if(Object.keys(options).length!==4)throw Error('Use --before FILE --out NEW_DIRECTORY --original UUID --duplicates UUID,UUID');
const before=JSON.parse(readFileSync(resolve(options['--before']),'utf8'));
const manifest=planSamDuplicateRepair(before,{originalId:options['--original'],duplicateIds:options['--duplicates'].split(',')}),sql=samDuplicateRepairSql(manifest),out=resolve(options['--out']);
const migration=readFileSync(new URL('../supabase/migrations/20261106000100_sam_solicitation_canonical_reads.sql',import.meta.url),'utf8');
if(migration.includes('$sam_migration$'))throw Error('Migration delimiter conflict');
const migrationSql="begin;set local lock_timeout='10s';set local statement_timeout='90s';\n"+migration.replace(/^\s*(begin|commit);\s*$/gmi,'')+`\ninsert into supabase_migrations.schema_migrations(version,name,statements)values('20261106000100','sam_solicitation_canonical_reads',array[$sam_migration$${migration}$sam_migration$]);commit;`;
mkdirSync(out); // Refuse to overwrite previously reviewed evidence.
for(const [name,value]of Object.entries({'manifest.json':JSON.stringify(manifest,null,2),'repair.sql':sql,'release-migration.sql':migrationSql,'baseline.json':JSON.stringify(before,null,2),'receipt.json':JSON.stringify({baseline_sha256:hash(before),manifest_sha256:hash(manifest),sql_sha256:hash(sql),migration_sha256:hash(migrationSql),sent:false,native_rehearsal_required:true},null,2)}))writeFileSync(out+'/'+name,value);
console.log(JSON.stringify({out,...manifest.summary,manifest_sha256:hash(manifest),production_sent:false}));
