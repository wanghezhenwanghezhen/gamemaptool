// Optional browser integration check against the local, public sample.
// Run npm start first. Pass a local Playwright package path if needed.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const {chromium}=createRequire(import.meta.url)(process.argv[2]||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{})});
try{
 const page=await browser.newPage({viewport:{width:1440,height:930}});
 page.setDefaultTimeout(20000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const click=selector=>page.locator(selector).click();
 const ready=()=>page.locator('#loading').waitFor({state:'hidden'});
 const frame=async()=>{
  await page.waitForFunction(()=>document.querySelector('#reviewCompare:enabled'));
  const bytes=await page.locator('#view canvas').evaluate(c=>c.toDataURL());
  return createHash('sha256').update(bytes).digest('hex');
 };
 const port=Number(process.env.PORT||15314);
 assert(Number.isInteger(port)&&port>0&&port<=65535);
 await page.goto(`http://127.0.0.1:${port}/#analysis`);
 await ready();
 await click('#addPlan');
 await page.fill('#planInput','Review');
 await click('#createPlan');
 await page.waitForFunction(()=>document.querySelector('#planName').textContent==='Review');
 await click('#analysisSample');
 await page.check('#analysisCheck');
 await click('#analysisApprove');
 await click('#analysisLoad');
 const steps=['site','paving','layout','components','assets','assembly','lighting','composite','visual'];
 for(const id of steps){
  await click(`[data-flow-step="${id}"]`);
  if(id==='paving')await click('#flowReroll');
  if(await page.locator('#flowSiteAck').isVisible())await page.check('#flowSiteAck');
  await click('#flowConfirm');
  assert(await page.evaluate(id=>!!window.gmtFlow.read().steps[id]?.confirmedAt,id));
 }
 await click('#save');
 await click('[data-zone="1"]');
 await page.locator('#buildingTint').evaluate(input=>{
  input.value='#654321';
  input.dispatchEvent(new Event('change'));
 });
 await click('#save');
 await click('#skipSync');
 await click('[data-zone="2"]');
 assert.equal(await page.evaluate(()=>Object.keys(window.gmtFlow.read().steps).length),9);
 await click('#planAlert');
 await click('#syncPlan');
 await page.waitForSelector('#reviewKeep');
 await page.reload();
 await ready();
 assert.deepEqual(await page.evaluate(()=>Object.keys(window.gmtFlow.read().steps).filter(id=>window.gmtFlow.read().steps[id].confirmedAt)),steps.slice(0,6));
 const after=await frame();
 await click('#reviewCompare');
 assert.notEqual(await frame(),after);
 await click('#reviewReject');
 await page.locator('#mapReview').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>Object.keys(window.gmtFlow.read().steps).length),9);
 await click('#studioTools');
 const hub=page.frameLocator('#studioDialog iframe');
 await hub.locator('.pack').first().waitFor();
 assert.equal(await hub.locator('.pack').count(),23);
 await hub.locator('article').nth(2).locator('.pack').nth(4).click();
 for(const value of ['map','white:way/101','active']){
  await hub.locator('#processingScene').selectOption(value);
  await hub.locator('#keep:enabled').waitFor();
  await hub.locator('#apply').click();
  await hub.locator('#status').filter({hasText:'已试用'}).waitFor();
 }
 await hub.locator('#usePlan').click();
 await page.locator('#studioDialog').waitFor({state:'hidden'});
 await page.locator('#planState').filter({hasText:'未保存'}).waitFor();
 await click('#undo');
 await click('#planMenu');
 assert.equal(await page.locator('#exportPlan').count(),1);
 assert.equal(await page.locator('#importPlan').count(),1);
 await click('#close');
 for(const selector of ['#home','#grid']){
  await page.locator(selector).click({button:'right'});
  await page.fill('#pinQuickNote','查看 '+selector);
  await click(selector==='#home'?'#pinQuickDone':'#pinQuickMore');
 }
 await page.fill('#pinInstruction','1、2 一起检查');
 await click('#pinAnalyze');
 await page.waitForFunction(()=>document.querySelector('#pinAnswer').textContent.includes('网格'));
 assert.deepEqual(errors,[]);
 console.log('Verified plans, nine local steps, map review, package preview and annotations.');
}finally{await browser.close()}
