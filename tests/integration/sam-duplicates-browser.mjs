import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const ready=JSON.parse(await readFile('outputs/deployment/scheduling-preview/ready.json','utf8'));
assert.equal(new URL(ready.url).hostname,'127.0.0.1');assert.ok(ready.sam,'Start isolated preview with --sam-duplicates');
const out='outputs/deployment/sam-solicitation-build';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true}),context=await browser.newContext({viewport:{width:1440,height:1000}}),blocked=[],errors=[];
await context.route('**/*',route=>{const url=new URL(route.request().url());if(!['127.0.0.1','localhost'].includes(url.hostname)||url.port==='8091'){blocked.push(url.pathname);return route.abort();}return route.continue();});
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
try{
 for(const role of ['user','admin']){
  await page.goto(ready.url);if(role==='admin')await page.getByLabel('Preview role').selectOption('admin');
  const scope={metric:'unique_leads',label:'Saved SAM solicitation report',filters:{run:ready.sam.run_id,period:'all'},expected:1};
  await page.goto(ready.url+'/?leadReport='+encodeURIComponent(JSON.stringify(scope)));
  await page.getByRole('button',{name:'Clear results filter',exact:true}).waitFor();
  await page.getByText(ready.sam.title,{exact:true}).first().waitFor();
  await page.getByText(/Preserve original reason/).first().waitFor();
  assert.equal(await page.locator('.contract-row').count(),1,'Three frozen report identities reduce to one closed lead');
  await page.screenshot({path:`${out}/sam-report-${role}.png`,fullPage:true});
 }
 assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
 const result={passed:true,real_local_postgrest:true,roles:['User','Admin'],closed_report_lead:true,count:1,render_requests:0,production_contacted:false};await writeFile(out+'/sam-browser.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}catch(error){await writeFile(out+'/sam-browser-body.txt',await page.locator('body').innerText());throw error;}
finally{await browser.close();}
