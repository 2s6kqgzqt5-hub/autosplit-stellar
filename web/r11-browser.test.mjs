import {createRequire} from 'node:module';import path from 'node:path';import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';import {StrKey} from '@stellar/stellar-sdk';
const require=createRequire(import.meta.url);const {chromium}=require(path.join(process.env.USERPROFILE,'AppData','Local','hermes','node','node_modules','playwright'));
const server=http.createServer((req,res)=>{let rel=new URL(req.url,'http://localhost').pathname;if(rel.endsWith('/'))rel+='index.html';const p=path.join(process.cwd(),'dist',rel);if(!fs.existsSync(p)||req.method!=='GET'){res.writeHead(404).end();return;}res.setHeader('Content-Type',p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(p));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;const b=await chromium.launch({channel:'msedge',headless:true});const p=await b.newPage({viewport:{width:390,height:844}});let external=0,checks=[];await p.route('**/*',route=>{if(!route.request().url().startsWith(base)||route.request().method()!=='GET'){external++;return route.abort();}return route.continue();});let errors=[];p.on('pageerror',e=>errors.push(e.message));const q=id=>p.locator('#'+id);const ck=(name,condition)=>{assert.ok(condition,name);checks.push(name);};
try{
 await p.goto(base+'/');await q('startSetup').waitFor();ck('correct R5 route retained',await q('startSetup').isVisible()&&await q('live').isHidden());
 await p.locator('input[name=savingsDestination][value=blend]+span').click();ck('manual separate route remains',await q('savingsChoiceStatus').textContent().then(x=>x.includes('separately'))&&await q('startSetup').getAttribute('href')==='#live');
 await q('startSetup').click();ck('corrected classic first use exposed',await q('connectWallet').isVisible()&&await q('prepareRule').isDisabled());
 await p.goto(base+'/');await p.locator('input[name=savingsDestination][value=direct]+span').click();ck('direct choice has own setup route',await q('startSetup').getAttribute('href')==='./vault.html#setup');
 ck('mobile homepage CTA within fold',await q('startSetup').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
 await p.screenshot({path:'../R11-home-mobile.png'});await q('startSetup').click();await q('workerConnect').waitFor();await p.waitForFunction(()=>!document.querySelector('#workerConnect').disabled);
 ck('direct worker connect primary and within fold',await q('workerConnect').isEnabled()&&await q('workerConnect').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
 ck('no auto wallet or simulation or action',external===0&&await q('newVault').isDisabled()&&await q('setRule').isDisabled()&&await q('makeLink').isDisabled()&&await q('withdraw').isDisabled()&&await q('maintain').isDisabled());
 ck('no fake reserve and no overflow',await q('statement').isHidden()&&await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.screenshot({path:'../R11-direct-mobile.png'});await q('existingVault').locator('summary').click();await q('resumeVault').click();
 ck('existing worker can open exact own vault',await q('verify').isVisible()&&await q('connectReadWallet').isVisible());
 await q('readAdvanced').locator('summary').click();await q('read').click();ck('blank vault blocked before RPC',await q('readStatus').textContent().then(x=>/valid|deployed/.test(x))&&external===0);
 const c=StrKey.encodeContract(Buffer.alloc(32,7)),g=StrKey.encodeEd25519PublicKey(Buffer.alloc(32,8));
 await p.goto(base+'/vault.html?vault='+c+'&owner='+g+'&amount=500');
 ck('payer sees binding and connect before payment',await q('payAmount').inputValue()==='500'&&await q('vault').inputValue()===c&&await q('connectReadWallet').isVisible()&&await q('worker').isHidden()&&!await q('preparePay').isEnabled());
 await p.screenshot({path:'../R11-payer-mobile.png'});
 await q('readAdvanced').locator('summary').click();await q('payAmount').evaluate(e=>{e.readOnly=false;e.value='600';});await q('read').click();ck('amount tampering blocked pre RPC',await q('readStatus').textContent().then(x=>x.includes('amount was changed'))&&external===0);
 await q('payAmount').evaluate(e=>{e.value='500';});await q('vault').evaluate((e,a)=>{e.readOnly=false;e.value=a;},StrKey.encodeContract(Buffer.alloc(32,21)));await q('read').click();ck('contract tampering blocked pre RPC',await q('readStatus').textContent().then(x=>x.includes('contract was changed'))&&external===0);
 for(const vault of ['CAP76L3B5TO6KOXHEBWKHF44ISDWZQ3SCRLVQSVD4C44TPMZ6GFMLQJW','CBGLASKZOEHRUWGASIWNPNTOQCRDHZHQCSVU3XESOG6CRUQAV57JBEV7']){
   await p.goto(base+'/vault.html?vault='+vault+'&owner='+g);ck('historical proof cannot route payer '+vault.slice(0,5),await q('requestStatus').textContent().then(x=>/Historical test vault/.test(x))&&await q('payer').isHidden()&&await q('verify').isHidden());
 }
 for(const query of ['?vault='+c+'&owner='+g+'&network=mainnet','?vault='+c+'&owner='+g+'&owner='+g,'?vault='+c+'&owner='+g+'&amount=0']){
   await p.goto(base+'/vault.html'+query);ck('invalid link fails '+query.slice(-12),await q('requestStatus').textContent().then(x=>x.includes('Invalid payment request'))&&await q('payer').isHidden()&&await q('verify').isHidden());
 }
 await p.goto(base+'/vault.html');await p.setViewportSize({width:1440,height:900});await p.screenshot({path:'../R11-direct-desktop.png'});
 ck('zero external/network and errors',external===0&&errors.length===0);
 fs.writeFileSync('../R11-BROWSER-RECEIPT.json',JSON.stringify({checks,passed:checks.length,external,errors},null,2));console.log('PASS '+checks.length+' checks');
}finally{await b.close();server.close();}
