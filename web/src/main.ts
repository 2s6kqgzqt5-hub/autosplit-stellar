import {parseAmount,formatAmount,calculate,preparePayment,prepareRule,checkedBps,checkAddress,RPC,verifyDeployment} from './split';
import {rpc,StrKey,TransactionBuilder,Networks} from '@stellar/stellar-sdk';
import {signReviewed,sendReviewed,checkReceipt,verifyWallet,type Prepared,type Wallet} from './wallet';
import {prepareSavings,verifyPool,POOL} from './blend';
import {readPasskeyPending,startPasskeyPending,bindPasskeyHash,resolvePasskeyPending} from './passkey-custody';
import {beginPending,readPending,resolvePending} from './custody';
import {newDemo,demoRule,demoPay} from './demo';
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const val=(id:string)=>$<HTMLInputElement>(id).value.trim();
const pc=(id:string)=>{const s=val(id);if(!/^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$/.test(s))throw Error('Use percentages with up to two decimal places.');const [w,f='']=s.split('.');return Number(w)*100+Number(f.padEnd(2,'0'));};
const disable=(id:string,on:boolean)=>{$<HTMLButtonElement>(id).disabled=on;};
const msg=(id:string,text:string,err=false)=>{$(id).textContent=text;$(id).className=err?'error':'';};
let generation=0,prepared:Prepared|null=null,signed='',wallet:Wallet|null=null,connected='',lastHash='',classicPendingSeen='',checkingReceiptHash='',busy=false,unresolved=false;
function syncPending(): 'classic'|'passkey'|'clear'|'invalid'{
 try{const p=readPending(localStorage);if(p){lastHash=p.hash;classicPendingSeen=p.hash;unresolved=true;disable('checkReceipt',Boolean(checkingReceiptHash));msg('receipt','Unresolved submission: '+lastHash+'. Check receipt before preparing another payment.');return 'classic';}
 const passkey=readPasskeyPending(localStorage);unresolved=Boolean(passkey);if(classicPendingSeen){const previous=classicPendingSeen;classicPendingSeen='';lastHash='';disable('checkReceipt',true);msg('receipt','Pending journal changed in this browser. This tab has not verified the result for '+previous+'. Check that exact receipt independently.');}
 if(unresolved){msg('receipt','A passkey action is unresolved. Check its own receipt before a new payment.',true);return 'passkey';}return 'clear';
 }catch(e){unresolved=true;disable('checkReceipt',!lastHash||Boolean(checkingReceiptHash));msg('receipt','Cannot read submission journal: '+(e as Error).message,true);return 'invalid';}
}
function receiptEvidence(text:string,error=false){$('receiptEvidence').hidden=false;msg('receiptEvidence',text,error);}
window.addEventListener('storage',syncPending);
function invalidate(){generation++;prepared=null;signed='';disable('signReviewed',true);disable('sendReviewed',true);$<HTMLTextAreaElement>('xdr').value='';msg('reviewDetails','Review the current inputs again.');}
function update(){
 try{const amount=parseAmount(val('amount')),s=pc('savingsPct'),c=pc('cashoutPct'),a=calculate(amount,s,c);
 for(const [id,n] of [['spend',a.spendable],['save',a.savings],['cash',a.cashout]] as const)$(id).textContent=formatAmount(n);
 $('spendBar').style.width=(100-(s+c)/100)+'%';$('saveBar').style.width=s/100+'%';$('cashBar').style.width=c/100+'%';msg('previewStatus','Illustrative allocation only. Rounding remainder goes to spending. No funds moved.');
 }catch(e){msg('previewStatus',(e as Error).message,true);for(const i of ['spend','save','cash'])$(i).textContent='—';}
}
let demo=newDemo();
function renderDemo(){for(const [id,n] of [['demoWorker',demo.worker],['demoSavings',demo.savings],['demoCashout',demo.cashout]] as const)$(id).textContent=formatAmount(n);msg('demoStatus','Simulated payer remaining: '+formatAmount(demo.payer)+' | '+demo.count+' simulated payment(s). No network.');}
$('demoPay').addEventListener('click',()=>{try{const next=demoRule(demo,pc('savingsPct'),pc('cashoutPct'));demo=demoPay(next,parseAmount(val('amount')));renderDemo();}catch(e){msg('demoStatus',(e as Error).message,true);}});
$('demoReset').addEventListener('click',()=>{demo=newDemo();renderDemo();});
for(const id of ['amount','savingsPct','cashoutPct','worker','savingAddress','cashoutAddress','payer','contract','hash','blendAmount'])$(id).addEventListener('input',()=>{invalidate();msg('result','Inputs changed; review again.');update();});
const buttons=['prepareRule','clearRule','preparePayment','prepareSupply','prepareWithdraw'];
function setBusy(v:boolean){busy=v;for(const id of buttons)disable(id,v);disable('connectWallet',v);}
async function run(work:()=>Promise<{xdr:string;ledger:number;allocation?:{spendable:bigint;savings:bigint;cashout:bigint};rule?:{savings:string;cashout:string}|null}>,signer:string,review:string,validation?:()=>Promise<unknown>){
 if(busy)return;syncPending();if(unresolved){msg('result','Previous submission unresolved. Check its exact hash before preparing another payment.',true);return;}invalidate();const gen=generation;const contract=val('contract'),hash=val('hash');setBusy(true);msg('result','Checking deployment and simulating on testnet…');
 try{const r=await work();if(gen!==generation)throw Error('Inputs changed while preparing. Review again.');
 const terms=r.allocation?' Actual simulation: spending '+formatAmount(r.allocation.spendable)+', savings '+formatAmount(r.allocation.savings)+', cash-out '+formatAmount(r.allocation.cashout)+'. Savings destination: '+(r.rule?.savings??val('worker'))+'; cash-out destination: '+(r.rule?.cashout??val('worker'))+'.':'';
 const maxFee=BigInt(TransactionBuilder.fromXDR(r.xdr,Networks.TESTNET).fee);const complete=review+terms+' | Maximum fee: '+formatAmount(maxFee)+' test XLM.';prepared={xdr:r.xdr,signer,review:complete,expires:Date.now()+45_000,validate:validation??(()=>verifyDeployment(new rpc.Server(RPC),contract,hash))};
 $<HTMLTextAreaElement>('xdr').value=r.xdr;msg('reviewDetails',complete+' | Reviewed contract '+(validation?POOL:contract)+' | Source '+signer);msg('result','Unsigned envelope prepared at ledger '+r.ledger+'. No transaction sent.'+terms);disable('signReviewed',!wallet||connected!==signer);
 }catch(e){msg('result',(e as Error).message+' No transaction sent.',true);}finally{setBusy(false);}
}
$('preparePayment').addEventListener('click',()=>void run(()=>preparePayment(val('contract'),val('hash'),val('payer'),val('worker'),parseAmount(val('amount'))),val('payer'),'PAY '+val('amount')+' test USDC to '+val('worker')+'.'));
$('prepareRule').addEventListener('click',()=>void run(()=>{const s=pc('savingsPct'),c=pc('cashoutPct');checkedBps(s,c);return prepareRule(val('contract'),val('hash'),val('worker'),{savings:checkAddress(val('savingAddress')),cashout:checkAddress(val('cashoutAddress')),savings_bps:s,cashout_bps:c});},val('worker'),'SET RULE: savings '+val('savingsPct')+'% to '+val('savingAddress')+'; cash-out '+val('cashoutPct')+'% to '+val('cashoutAddress')+'.'));
$('clearRule').addEventListener('click',()=>void run(()=>prepareRule(val('contract'),val('hash'),val('worker'),null),val('worker'),'CLEAR RULE: future payments all to worker.'));
for(const [id,action] of [['prepareSupply','supply'],['prepareWithdraw','withdraw']] as const)$(id).addEventListener('click',()=>void run(()=>{if(!connected||connected!==val('worker')||val('savingAddress')!==val('worker'))throw Error('Connect the worker account and set the savings destination to that account.');return prepareSavings(val('worker'),parseAmount(val('blendAmount')),action);},val('worker'),(action==='supply'?'SUPPLY ':'REQUEST WITHDRAWAL OF ')+val('blendAmount')+' test USDC in Blend TestnetV2. Separate worker-authorized action.',()=>verifyPool(new rpc.Server(RPC))));
$('connectWallet').addEventListener('click',async()=>{
 if(busy)return;setBusy(true);invalidate();
 try{const w=await import('@stellar/varial-sdk');const detected=await Promise.race([w.isConnected(),new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Wallet extension not detected. Install or open Varial/Freighter, then retry.')),3000))]);if(!detected.isConnected||detected.error)throw Error('Wallet extension not detected. Open Varial/Freighter.');const n=await Promise.race([w.getNetworkDetails(),new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Wallet network not available.')),3000))]);if(n.error||n.networkPassphrase!=='Test SDF Network ; September 2015')throw Error('Set Varial/Freighter to Stellar testnet, then reconnect.');const r=await w.requestAccess();if(r.error||!StrKey.isValidEd25519PublicKey(r.address))throw Error('Wallet access not granted.');await verifyWallet(w,r.address);wallet=w;connected=r.address;msg('walletStatus','Connected TESTNET account: '+connected);disable('useWorker',false);disable('usePayer',false);}
 catch(e){wallet=null;connected='';msg('walletStatus',(e as Error).message,true);disable('useWorker',true);disable('usePayer',true);}finally{setBusy(false);}
});
$('useWorker').addEventListener('click',()=>{if(!connected||busy)return;($<HTMLInputElement>('worker')).value=connected;($<HTMLInputElement>('savingAddress')).value=connected;invalidate();});
$('usePayer').addEventListener('click',()=>{if(!connected||busy)return;($<HTMLInputElement>('payer')).value=connected;invalidate();});
$('signReviewed').addEventListener('click',async()=>{if(busy||!prepared||!wallet)return;const p=prepared,g=generation;setBusy(true);disable('signReviewed',true);
 try{signed=await signReviewed(wallet,p,()=>g===generation&&p===prepared);msg('receipt','Signed in wallet. Review again and click submit if you intend to send. Nothing submitted.');disable('sendReviewed',false);}
 catch(e){signed='';msg('receipt',(e as Error).message+' Nothing submitted.',true);disable('signReviewed',p!==prepared);}finally{setBusy(false);}
});
$('sendReviewed').addEventListener('click',async()=>{if(busy||!prepared||!wallet||!signed)return;const p=prepared,g=generation,x=signed;signed='';setBusy(true);disable('sendReviewed',true);
 try{if(!navigator.locks)throw Error('This browser cannot serialize submissions across tabs.');const w=wallet;const r=await navigator.locks.request('autosplit:testnet:submit',()=>sendReviewed(w,p,x,()=>g===generation&&p===prepared,new rpc.Server(RPC),hash=>{if(readPasskeyPending(localStorage))throw Error('Unresolved passkey action.');beginPending(localStorage,hash);lastHash=hash;classicPendingSeen=hash;unresolved=true;disable('checkReceipt',false);}));lastHash=r.hash;unresolved=true;disable('checkReceipt',false);msg('receipt','Submission response: '+r.status+' | '+r.hash+'. Not proof of success. Check the recorded hash; do not retry until resolved.');}
 catch(e){msg('receipt',(e as Error).message+' Nothing was submitted by this action.',true);}finally{invalidate();setBusy(false);}
});
$('checkReceipt').addEventListener('click',async()=>{
 if(busy||!lastHash)return;const checkedHash=lastHash;checkingReceiptHash=checkedHash;setBusy(true);disable('checkReceipt',true);
 receiptEvidence('Checking exact hash '+checkedHash+'...');
 try{const r=await checkReceipt(checkedHash);const terminal=r.status==='SUCCESS'||r.status==='FAILED';const evidence='Testnet receipt: '+r.status+' | '+checkedHash+(terminal?' | ledger '+r.ledger:'');
 receiptEvidence(evidence);
 if(terminal){if(!navigator.locks){receiptEvidence(evidence+' | Pending journal not changed: this browser cannot serialize cross-tab updates.',true);}else{
  // Use the same lock as writers; a completed A may never resolve a different B.
  try{await navigator.locks.request('autosplit:testnet:submit',()=>{if(resolvePending(localStorage,checkedHash,r.status)&&classicPendingSeen===checkedHash){classicPendingSeen='';if(lastHash===checkedHash)lastHash='';}});}catch(e){receiptEvidence(evidence+' | Pending journal not resolved: '+(e as Error).message,true);}
 }}
 }catch(e){receiptEvidence('Receipt not verified: '+(e as Error).message+' | '+checkedHash,true);}
 finally{checkingReceiptHash='';setBusy(false);const state=syncPending();if(state==='clear'){lastHash='';classicPendingSeen='';disable('checkReceipt',true);msg('receipt','No unresolved submission in this browser journal. See the exact checked receipt below.');}}
});
renderDemo();update();syncPending();

// Explicitly opt-in Smart Account Kit lane; distributed build is disabled.
type Kit=import('smart-account-kit').SmartAccountKit;
type Plans=Awaited<ReturnType<typeof import('./passkey')['preparePasskey']>>;
let kit:Kit|null=null, pkTx:Plans|null=null,pkPlan:ReturnType<typeof import('./passkey')['passkeyRule']>|null=null,pkXdr='',pkGen=-1,pkExpires=0,pkBusy=false,pkEnabled=false;
const pkConfig={enabled:import.meta.env.VITE_PASSKEY_ENABLED,origin:import.meta.env.VITE_PASSKEY_ORIGIN,relayer:import.meta.env.VITE_PASSKEY_RELAYER};
const pkButtons=['pkCreate','pkConnect','pkUse','pkRule','pkClear','pkSupply','pkWithdraw','pkSubmit'];
const pkConsent=()=>$<HTMLInputElement>('pkConsent').checked;
function pkRefresh(){
 let pending=false;try{pending=Boolean(readPasskeyPending(localStorage));}catch{pending=true;}
 for(const id of pkButtons)disable(id,true);
 if(pkEnabled&&!pkBusy&&pkConsent()){
  disable('pkConnect',false);disable('pkCreate',pending||unresolved);
  if(kit?.isConnected&&kit.contractId&&!pending&&!unresolved){for(const id of ['pkUse','pkRule','pkClear','pkSupply','pkWithdraw'])disable(id,false);
   disable('pkSubmit',!pkTx||pkGen!==generation||Date.now()>=pkExpires);}
 }
 try{const p=readPasskeyPending(localStorage);disable('pkCheck',!p?.hash||pkBusy);if(p)msg('pkStatus','Unresolved smart-account action. '+(p.hash?'Exact hash: '+p.hash:'No transaction hash returned; investigate with sponsor before trying again.'),true);}catch(e){msg('pkStatus',(e as Error).message,true);}
}
window.addEventListener('storage',pkRefresh);
$('pkConsent').addEventListener('change',pkRefresh);
for(const id of ['worker','savingAddress','cashoutAddress','savingsPct','cashoutPct','contract','blendAmount'])$(id).addEventListener('input',()=>{pkTx=null;pkPlan=null;pkRefresh()});
const digest=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
async function getKit(){if(!pkConsent())throw Error('Explicit testnet consent is required.');const m=await import('./passkey');kit??=await m.initPasskey(pkConfig,location.origin,isSecureContext);return kit;}
if(pkConfig.enabled==='true'){
 void import('./passkey').then(m=>{try{m.validatePasskeyConfig(pkConfig,location.origin,isSecureContext);pkEnabled=true;msg('pkStatus','Experimental testnet passkey path enabled by operator. Wallet not connected.');}catch(e){msg('pkStatus',(e as Error).message,true);}pkRefresh();});
}
$('pkConnect').addEventListener('click',async()=>{if(!pkEnabled||pkBusy||!pkConsent())return;pkBusy=true;pkRefresh();try{const k=await getKit();const r=await k.connectWallet({prompt:true,fresh:true});if(!r||!k.isConnected||k.contractId!==r.contractId)throw Error('Unable to verify passkey ownership.');msg('pkStatus','Connected verified testnet smart account: '+r.contractId);}catch(e){msg('pkStatus',(e as Error).message,true);}finally{pkBusy=false;pkRefresh();}});
$('pkCreate').addEventListener('click',async()=>{if(!pkEnabled||pkBusy||!pkConsent())return;pkBusy=true;pkRefresh();try{const k=await getKit();if(!navigator.locks)throw Error('Browser cannot serialize testnet requests.');await navigator.locks.request('autosplit:testnet:submit',async()=>{if(readPending(localStorage)||readPasskeyPending(localStorage))throw Error('Existing testnet action unresolved.');const intent=await digest('CREATE TESTNET SMART ACCOUNT|'+location.origin+'|'+Date.now());startPasskeyPending(localStorage,intent,'new smart account');const r=await k.createWallet('AutoSplit testnet','AutoSplit worker',{autoSubmit:true,autoFund:false,forceMethod:'relayer'});const hash=r.submitResult?.hash;if(hash)bindPasskeyHash(localStorage,intent,hash);if(!r.submitResult?.success||!k.isConnected||k.contractId!==r.contractId)throw Error('No verified successful smart-account deployment. Inspect exact receipt.');msg('pkStatus','Smart account created: '+r.contractId+'; check transaction receipt before another action.');});}catch(e){msg('pkStatus',(e as Error).message,true);}finally{pkBusy=false;syncPending();pkRefresh();}});
$('pkUse').addEventListener('click',()=>{if(!kit?.contractId||!kit.isConnected||pkBusy)return;$<HTMLInputElement>('worker').value=kit.contractId;$<HTMLInputElement>('savingAddress').value=kit.contractId;invalidate();pkTx=null;pkPlan=null;pkRefresh();});
async function preparePk(action:'rule'|'clear'|'supply'|'withdraw'){
 if(!pkEnabled||pkBusy||!pkConsent()||!kit?.contractId||!kit.isConnected)return;
 syncPending();if(unresolved){msg('pkStatus','Previous action unresolved. Check receipt first.',true);return;}
 pkBusy=true;pkTx=null;pkPlan=null;pkRefresh();const g=generation;
 try{const m=await import('./passkey');if(kit.contractId!==val('worker'))throw Error('Use exact connected smart account as worker.');
 const worker=kit.contractId;
 const plan=action==='rule'||action==='clear'?m.passkeyRule(worker,val('contract'),action==='clear'?null:{savings:checkAddress(val('savingAddress')),cashout:checkAddress(val('cashoutAddress')),savings_bps:pc('savingsPct'),cashout_bps:pc('cashoutPct')}):m.passkeySavings(worker,parseAmount(val('blendAmount')),action);
 if((action==='supply'||action==='withdraw')&&val('savingAddress')!==worker)throw Error('Savings destination must be the connected worker.');
 const tx=await m.preparePasskey(kit,plan);if(g!==generation)throw Error('Inputs changed; review again.');
 pkPlan=plan;pkTx=tx;pkXdr=tx.toXDR();pkGen=g;pkExpires=Date.now()+40_000;msg('pkReview',plan.description+' | Target '+plan.target+' | Worker '+plan.worker+' | Unsigned simulation. No funds moved.');}
 catch(e){msg('pkReview',(e as Error).message,true);}finally{pkBusy=false;pkRefresh();}
}
for(const [id,action] of [['pkRule','rule'],['pkClear','clear'],['pkSupply','supply'],['pkWithdraw','withdraw']] as const)$(id).addEventListener('click',()=>void preparePk(action));
$('pkSubmit').addEventListener('click',async()=>{if(!pkEnabled||pkBusy||!pkConsent()||!kit||!pkPlan||!pkTx)return;
 const k=kit,p=pkPlan,tx=pkTx,x=pkXdr,g=pkGen,e=pkExpires;pkBusy=true;pkRefresh();
 try{if(!navigator.locks)throw Error('Browser cannot serialize submissions.');await navigator.locks.request('autosplit:testnet:submit',async()=>{
 if(g!==generation||Date.now()>=e||k.contractId!==p.worker||tx.toXDR()!==x||!pkConsent())throw Error('Passkey review changed or expired.');
 if(readPending(localStorage)||readPasskeyPending(localStorage))throw Error('Previous testnet action unresolved.');
 if(p.method==='submit')await verifyPool(new rpc.Server(RPC));else await verifyDeployment(new rpc.Server(RPC),p.target,val('hash'));
 if(g!==generation||Date.now()>=e||k.contractId!==p.worker||tx.toXDR()!==x||!pkConsent())throw Error('Passkey review changed or expired.');
 const intent=await digest(x);startPasskeyPending(localStorage,intent,p.worker);
 const r=await k.signAndSubmitAdmin(tx,{forceMethod:'relayer'});if(r.hash)bindPasskeyHash(localStorage,intent,r.hash);
 msg('pkReview',r.success?'Sponsor reports successful submission: '+r.hash+'; independently check exact receipt.':'Sponsor did not confirm success. No automatic retry; '+(r.hash??'hash unavailable'),!r.success);
 });}catch(e){msg('pkReview',(e as Error).message,true);}finally{pkTx=null;pkPlan=null;pkBusy=false;syncPending();pkRefresh();}
});
$('pkCheck').addEventListener('click',async()=>{if(pkBusy)return;pkBusy=true;pkRefresh();try{const p=readPasskeyPending(localStorage);if(!p?.hash)throw Error('No exact relayer hash; investigate manually.');const r=await checkReceipt(p.hash);if(r.status==='SUCCESS'||r.status==='FAILED')resolvePasskeyPending(localStorage,p.hash,r.status);msg('pkStatus','Exact testnet receipt: '+r.status+' | '+p.hash);}catch(e){msg('pkStatus',(e as Error).message,true);}finally{pkBusy=false;syncPending();pkRefresh();}});
pkRefresh();
