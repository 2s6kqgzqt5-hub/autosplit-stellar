import {VaultExecution,browserDeps,exactReview,exactDeployReview,openWorkerWallet,openTestnetWallet,productionAdmission,SUBMIT_LOCK,type VaultReview} from './vault-execution.ts';
import {mountVaultWalletControls} from './vault-wallet-ui.ts';
import {sameVaultRule} from './vault.ts';
import {eligibleUserVault,FRESH_WORKER_ADMISSION,FRESH_PAYMENT_ADMISSION,PROVEN_CODE_UPLOAD,PROVEN_OWNER_LIFECYCLE,verifyUploadedCode,verifyOwnerLifecycle,prepareOwnVault,readOwnIntent,reconcileOwnIntent,clearOwnIntent} from './vault-onboarding.ts';
import {readPending} from './custody.ts';
import {readVaultHealth,prepareMaintenance,MAINTENANCE_ADMISSION,type VaultHealth} from './vault-health.ts';
import {readPasskeyPending} from './passkey-custody.ts';
import {verifyWallet,type Wallet} from './wallet.ts';
import {parseAmount,formatAmount,calculate,checkedBps} from './split.ts';
import {classic,vaultAddress,cleanRule,readVault,parseVaultRequest,makeVaultRequest,prepareVaultOwner,prepareVaultPayment,bindVaultRequest,ruleDescription,VaultRuleChanged,type VaultRead,type VaultRequest} from './vault.ts';
const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const val=(id:string)=>el<HTMLInputElement>(id).value.trim();
const button=(id:string)=>el<HTMLButtonElement>(id);
const show=(id:string,s:string)=>{el(id).textContent=s;};
const fmt=(n:bigint)=>formatAmount(n).replace(/0+$/,'').replace(/\.$/,'');
const msg=(e:unknown)=>e instanceof Error?e.message:'Operation unavailable.';
function bps(id:string){const s=val(id);if(!/^\d{1,3}(\.\d{1,2})?$/.test(s))throw Error('Enter a percentage from 0 to 100 with at most two decimal places.');return Math.round(Number(s)*100);}
function offline(){
 try{const s=bps('demoSavings'),c=bps('demoCash'),a=calculate(parseAmount(val('demoAmount')),s,c);checkedBps(s,c);show('demoSpend',fmt(a.spendable));show('demoSave',fmt(a.savings));show('demoOut',fmt(a.cashout));show('demoError','');const bars=el('routeBar').children;[10000-s-c,s,c].forEach((v,i)=>(bars[i] as HTMLElement).style.width=(v/100)+'%');}
 catch(e){['demoSpend','demoSave','demoOut'].forEach(k=>show(k,'—'));Array.from(el('routeBar').children).forEach(v=>(v as HTMLElement).style.width='0');show('demoError',msg(e));}
 show('routeSavings',val('demoMode')==='Blend'?'02 / Vault-owned Blend supply':'02 / Personal savings address');
}
let readWallet:{wallet:Wallet;owner:string}|null=null;let data:VaultRead|null=null,health:VaultHealth|null=null,revision=0,busy=false,request:VaultRequest|null=null,bad=false;
const admittedVaults=new Set<string>();let proofReady=false,workerConnected:{wallet:Wallet;owner:string}|null=null,onboardBusy=false;
const isAdmitted=(v:string,action:import('./vault.ts').VaultAction|'deploy'='set_rule')=>eligibleUserVault(v)&&(productionAdmission(v)||(FRESH_WORKER_ADMISSION&&PROVEN_CODE_UPLOAD!==null&&PROVEN_OWNER_LIFECYCLE!==null&&proofReady&&admittedVaults.has(v)))&&((action!=='pay_checked'&&action!=='withdraw')||FRESH_PAYMENT_ADMISSION)&&(action!=='maintain'||MAINTENANCE_ADMISSION);
const execution=new VaultExecution(browserDeps(isAdmitted));
const refreshWallet=mountVaultWalletControls(execution,async expected=>{if(workerConnected?.owner===expected){await verifyWallet(workerConnected.wallet,expected);return workerConnected.wallet;}if(readWallet?.owner===expected){await verifyWallet(readWallet.wallet,expected);return readWallet.wallet;}return openTestnetWallet(expected);},async r=>{invalidate();show('readStatus','Exact terminal receipt checked. Refreshing the current rule and reserve.');if(readOwnIntent(localStorage)?.hash===r.hash){await finishOwnReceipt();}else if(val('vault')&&val('source')){button('read').click();}},()=>actions());
function feeLine(p:{inclusionFee:bigint;resourceFee:bigint;maximumFee:bigint;expiresAt:number}){return ' Maximum fee '+fmt(p.maximumFee)+' test XLM (inclusion '+fmt(p.inclusionFee)+' + Soroban resource '+fmt(p.resourceFee)+'). Expires '+new Date(p.expiresAt*1000).toISOString()+'.';}
function reviewClear(){execution.invalidate();refreshWallet();if(!execution.blocked())show('vaultWalletStatus','No transaction sent by this review.');show('review','No prepared transaction.');el<HTMLTextAreaElement>('xdr').value='';}
function actions(){const locked=execution.blocked();const owned=!!data&&data.identity.owner===val('source')&&workerConnected?.owner===data.identity.owner&&isAdmitted(data.identity.vault)&&!request&&!bad;button('setRule').disabled=busy||locked||!owned;button('withdraw').disabled=busy||locked||!owned||!data||!isAdmitted(data.identity.vault,'withdraw');button('makeLink').disabled=busy||locked||!owned||!data?.rule||!isAdmitted(data.identity.vault,'pay_checked');button('preparePay').disabled=busy||locked||bad||!data?.rule||data.identity.owner===val('source');button('read').disabled=busy||bad;button('verifyConnected').hidden=!readWallet||request!==null;button('verifyConnected').disabled=busy||bad||!readWallet||readWallet.owner!==val('source')||!val('vault');refreshWallet();refreshOnboard();refreshHealth();}
function invalidate(){revision++;data=null;health=null;show('healthStatus','Not checked. Read the current exact vault.');el('healthValues').hidden=true;show('readStatus','Not checked. Read the current exact contract.');show('ruleState','Save once, then share your link.');['owner','rule','bTokens','underlying','idle','ledger','rateTimestamp','ledgerTimestamp','rateAge'].forEach(k=>show(k,'—'));el<HTMLTextAreaElement>('link').value='';reviewClear();actions();}
function render(d:VaultRead){data=d;show('owner',d.identity.owner);show('rule',ruleDescription(d.rule));show('ruleState',d.rule?'Rule saved. Share your link; no approval needed from you when the client pays.':'Save once, then share your link.');if(d.rule&&!request&&workerConnected?.owner===d.identity.owner)el<HTMLDetailsElement>('shareStep').open=true;show('bTokens',fmt(d.bTokens));show('underlying',fmt(d.underlying)+' test USDC');show('idle',fmt(d.idle)+' test USDC');show('rateTimestamp',new Date(Number(d.rateTimestamp)*1000).toISOString());show('ledgerTimestamp',new Date(Number(d.ledgerCloseTime)*1000).toISOString());show('rateAge',String(d.rateAgeSeconds)+' seconds (24h limit)');show('ledger',d.ledgerRange.join('–'));show('readStatus','Exact R3 code and asset/pool identity verified at ledger '+d.identity.ledger+(isAdmitted(d.identity.vault)?'. Admitted exact code/identity; explicit wallet approval required.':'. Review-only: no signing or sending.'));actions();}
async function run(work:(id:number)=>Promise<void>){if(busy||bad)return;const id=++revision;busy=true;actions();try{await work(id);}catch(e){if(id===revision)show('review',msg(e));}finally{busy=false;actions();}}
['vault','source'].forEach(k=>el(k).addEventListener('input',invalidate));
['demoAmount','demoSavings','demoCash','demoMode'].forEach(k=>el(k).addEventListener('input',offline));
['payAmount','withdrawAmount','cashAddress','savings','cashout','savingsMode','savingsAddress'].forEach(k=>el(k).addEventListener('input',()=>{revision++;reviewClear();}));
el('savingsMode').addEventListener('change',()=>{el('savingWallet').hidden=val('savingsMode')!=='Wallet';});
el('linkAmount').addEventListener('input',()=>{el<HTMLTextAreaElement>('link').value='';});
button('read').onclick=()=>{invalidate();void run(async(id)=>{try{const v=request?bindVaultRequest(request,val('vault'),val('payAmount')).vault:vaultAddress(val('vault')),s=classic(val('source'),'read source');if(!eligibleUserVault(v))throw Error('Historical test vault is evidence only. Create or open your own vault.');show('readStatus','Checking exact contract identity and read-only reserve state…');const d=await readVault(v,s,request?.owner);if(id===revision){if(!eligibleUserVault(d.identity.vault))throw Error('Historical test vault is evidence only. Create or open your own vault.');if(FRESH_WORKER_ADMISSION&&PROVEN_CODE_UPLOAD&&PROVEN_OWNER_LIFECYCLE){await verifyUploadedCode(PROVEN_CODE_UPLOAD);if(id!==revision)return;proofReady=true;admittedVaults.add(d.identity.vault);}render(d);}}catch(e){if(id===revision)show('readStatus',msg(e));}});};
button('makeLink').onclick=()=>{if(!data?.rule||data.identity.owner!==val('source')||workerConnected?.owner!==data.identity.owner||!isAdmitted(data.identity.vault,'pay_checked'))return;try{classic(data.identity.owner,'worker');el<HTMLTextAreaElement>('link').value=makeVaultRequest(location.href,data.identity.vault,data.identity.owner,val('linkAmount')||null);}catch(e){show('review',msg(e));}};
button('setRule').onclick=()=>{const d=data;if(!d||d.identity.owner!==val('source')||d.identity.vault!==val('vault')||workerConnected?.owner!==d.identity.owner||!isAdmitted(d.identity.vault)||execution.blocked())return;reviewClear();const before=fingerprint(ownerFields);void run(async(id)=>{const rule=cleanRule({savings:val('savingsMode')==='Blend'?{tag:'Blend'}:{tag:'Wallet',values:[val('savingsAddress')]},savings_bps:bps('savings'),cashout_bps:bps('cashout'),cashout:val('cashAddress')},val('vault'));const p=await prepareVaultOwner(val('vault'),val('source'),'set_rule',{r:rule});if(id!==revision)return;await p.validate();if(id===revision){handoff(p,d.identity.vault,d.identity.owner,'set_rule',{r:rule},'Unsigned owner rule: '+ruleDescription(rule)+'. Ledger '+p.ledger+'. Not committed.'+feeLine(p),id,ownerFields,before,d);}});};
button('withdraw').onclick=()=>{const d=data;if(!d||d.identity.owner!==val('source')||d.identity.vault!==val('vault')||workerConnected?.owner!==d.identity.owner||!isAdmitted(d.identity.vault,'withdraw')||execution.blocked())return;reviewClear();const before=fingerprint(withdrawalFields);void run(async(id)=>{const a=parseAmount(val('withdrawAmount'));const p=await prepareVaultOwner(val('vault'),val('source'),'withdraw',{amount:a});if(id!==revision)return;await p.validate();if(id===revision){handoff(p,d.identity.vault,d.identity.owner,'withdraw',{amount:a},'Unsigned withdrawal simulation: '+fmt(a)+' to '+d.identity.owner+'. Ledger '+p.ledger+'.'+feeLine(p),id,withdrawalFields,before,d);}});};
button('preparePay').onclick=()=>{const d=data;if(!d?.rule||execution.blocked())return;const snapshot=d.rule;reviewClear();const before=fingerprint(payerFields);void run(async(id)=>{try{const binding=bindVaultRequest(request,val('vault'),val('payAmount'));if(binding.vault!==d.identity.vault||(binding.owner&&binding.owner!==d.identity.owner))throw Error('Verified rule does not match this payment request.');const payer=val('source');const p=await prepareVaultPayment(binding.vault,d.identity.owner,payer,binding.amount,snapshot);if(id!==revision)return;await p.validate();const recheck=bindVaultRequest(request,val('vault'),val('payAmount'));if(recheck.amount!==binding.amount||recheck.vault!==binding.vault||payer!==val('source'))throw Error('Payment review inputs changed; simulate again.');if(id===revision){handoff(p,d.identity.vault,payer,'pay_checked',{payer,amount:binding.amount,expected:p.rule},'Unsigned payment simulation, ledger '+p.ledger+': '+fmt(p.receipt.spendable)+' spendable / '+fmt(p.receipt.savings)+' savings / '+fmt(p.receipt.cashout)+' cash-out. Exact prepared rule: '+ruleDescription(p.rule)+'.'+feeLine(p),id,payerFields,before,d);}}catch(e){if(e instanceof VaultRuleChanged){if(id!==revision)return;invalidate();show('readStatus',e.message);show('review',e.message);return;}throw e;}});};
try{request=parseVaultRequest(location.search);if(request){if(!eligibleUserVault(request.vault))throw Error('Historical test vault cannot accept user payments.');el('demo').hidden=true;el('worker').hidden=true;el<HTMLInputElement>('vault').value=request.vault;el<HTMLInputElement>('vault').readOnly=true;if(request.amount!==null){el<HTMLInputElement>('payAmount').value=request.amount;el<HTMLInputElement>('payAmount').readOnly=true;}show('requestStatus','Payment request for '+request.owner+'. Verify this public address independently. Read the stored rule before preparing payment. No automatic action.');}}
catch(e){bad=true;el('demo').hidden=true;el('worker').hidden=true;el('payer').hidden=true;el('verify').hidden=true;show('requestStatus','Invalid payment request: '+msg(e));}






const fingerprint=(ids:string[])=>JSON.stringify(ids.map(k=>val(k)));
const ownerFields=['vault','source','savingsMode','savingsAddress','savings','cashout','cashAddress'];
const withdrawalFields=['vault','source','withdrawAmount'];
const payerFields=['vault','source','payAmount'];
function handoff(p:{xdr:string;expiresAt:number;maximumFee:bigint;validate:()=>Promise<unknown>},vault:string,actor:string,action:import('./vault.ts').VaultAction,args:Record<string,unknown>,display:string,id:number,fields:string[],before:string,snapshot:VaultRead){
 if(id!==revision||fingerprint(fields)!==before)throw Error('Review inputs changed; simulate again.');
 const validated=async()=>{
   await p.validate();
   const fresh=await readVault(vault,actor,snapshot.identity.owner);
   if(!sameVaultRule(fresh.rule,snapshot.rule))throw new VaultRuleChanged();
 };
 const exact=exactReview(p,vault,actor,action,args,display,validated);
 execution.stage(exact,()=>id===revision&&fingerprint(fields)===before&&el<HTMLTextAreaElement>('xdr').value===exact.xdr&&el('review').textContent===display);
 show('review',display);el<HTMLTextAreaElement>('xdr').value=exact.xdr;show('vaultWalletStatus',execution.notice+' Review expires '+new Date(exact.expires).toISOString()+'.');refreshWallet();el('review').scrollIntoView({block:'center'});
}



function refreshOnboard(){
 let intent=null,broken=false;try{intent=readOwnIntent(localStorage);}catch{broken=true;}
 const configured=FRESH_WORKER_ADMISSION&&PROVEN_CODE_UPLOAD!==null&&PROVEN_OWNER_LIFECYCLE!==null;
 button('checkCode').disabled=!PROVEN_CODE_UPLOAD||onboardBusy;
 button('workerConnect').disabled=!configured||onboardBusy;
 button('newVault').disabled=!configured||!proofReady||!workerConnected||onboardBusy||execution.blocked()||!!intent||broken;
 button('checkOwnReceipt').hidden=!intent;let otherPending=true;try{otherPending=Boolean(readPending(localStorage)||readPasskeyPending(localStorage));}catch{}button('checkOwnReceipt').disabled=onboardBusy||otherPending||!configured||broken;
 show('ownIntentStatus',broken?'Own-vault deployment journal invalid; no new deployment.':intent?'Recorded deployment '+intent.hash+' · predicted '+intent.vault+'. Verify outcome before another attempt.':'');
 show('ownerGateStatus',data&&workerConnected?.owner===data.identity.owner&&isAdmitted(data.identity.vault)?'Verified connected owner. Review and approve your rule.':'Connect the exact owner wallet. A public read-source cannot authorize setup.');
}
button('verifyConnected').onclick=()=>{if(readWallet?.owner===val('source'))button('read').click();};button('connectReadWallet').onclick=()=>{if(busy||bad||onboardBusy)return;void onboard(async()=>{const connected=await openWorkerWallet();readWallet=connected;if(!request)workerConnected=connected;el<HTMLInputElement>('source').value=connected.owner;invalidate();show('readWalletStatus','Connected TESTNET wallet '+connected.owner);if(val('vault'))button('read').click();});};
async function onboard(work:()=>Promise<void>){if(onboardBusy)return;onboardBusy=true;refreshOnboard();try{await work();}catch(e){show('codeStatus',msg(e));}finally{onboardBusy=false;actions();}}
button('checkCode').onclick=()=>{if(!PROVEN_CODE_UPLOAD)return;void onboard(async()=>{await verifyUploadedCode(PROVEN_CODE_UPLOAD!);if(FRESH_WORKER_ADMISSION){if(!PROVEN_OWNER_LIFECYCLE)throw Error('Owner lifecycle proof not admitted.');/* Historical owner and economic receipts are source-pinned and independently verified. Current installed code is checked above. */}proofReady=true;show('codeStatus',FRESH_WORKER_ADMISSION&&PROVEN_OWNER_LIFECYCLE?'Reviewed upload and owner lifecycle admitted. Connect your worker wallet.':'Reviewed upload and Blend pool verified. Release admission still pending. No funds moved.');});};
button('workerConnect').onclick=()=>{if(!FRESH_WORKER_ADMISSION||!PROVEN_OWNER_LIFECYCLE||!PROVEN_CODE_UPLOAD)return;void onboard(async()=>{workerConnected=null;await verifyUploadedCode(PROVEN_CODE_UPLOAD!);proofReady=true;const w=await openWorkerWallet();workerConnected=w;show('workerIdentity','Connected TESTNET worker '+w.owner);show('codeStatus','Your wallet is connected. Review the one-time vault deployment, or open a vault you already own.');if(data?.identity.owner===w.owner&&isAdmitted(data.identity.vault)){actions();return;}el<HTMLInputElement>('source').value=w.owner;invalidate();});};
button('newVault').onclick=()=>{if(!proofReady||!PROVEN_CODE_UPLOAD||!workerConnected||!FRESH_WORKER_ADMISSION||!PROVEN_OWNER_LIFECYCLE||execution.blocked()||readOwnIntent(localStorage))return;const pOwner=workerConnected;reviewClear();const id=++revision;void onboard(async()=>{await verifyWallet(pOwner.wallet,pOwner.owner);const salt=crypto.getRandomValues(new Uint8Array(32));const p=await prepareOwnVault(pOwner.owner,salt,PROVEN_CODE_UPLOAD!);if(id!==revision||workerConnected!==pOwner)throw Error('Worker changed; prepare again.');admittedVaults.add(p.vault);const text='Unsigned atomic constructor for exact worker '+p.owner+'; predicted vault '+p.vault+'; reviewed Blend test USDC and pool. '+feeLine(p);const exact=exactDeployReview(p,p.vault,p.owner,text,async()=>{await p.validate();await verifyWallet(pOwner.wallet,pOwner.owner);});execution.stage(exact,()=>id===revision&&workerConnected===pOwner&&el<HTMLTextAreaElement>('xdr').value===exact.xdr&&el('review').textContent===text&&!readOwnIntent(localStorage));show('review',text);el<HTMLTextAreaElement>('xdr').value=exact.xdr;show('vaultWalletStatus',execution.notice);refreshWallet();});};
async function finishOwnReceipt(){
 if(!FRESH_WORKER_ADMISSION||!PROVEN_CODE_UPLOAD||!PROVEN_OWNER_LIFECYCLE)throw Error('Independent admission not configured. Recorded exact intent retained.');
 if(readPending(localStorage))throw Error('Resolve classic pending receipt first.');
 const result=await reconcileOwnIntent(localStorage,PROVEN_CODE_UPLOAD);
 if(!navigator.locks)throw Error('Cannot safely resolve deployment journal.');
 const cleared=await navigator.locks.request(SUBMIT_LOCK,async()=>{if(readPending(localStorage))return false;return clearOwnIntent(localStorage,result.intent.hash);});
 if(!cleared)throw Error('Deployment journal changed; not adopted.');
 if(result.status==='FAILED'){show('codeStatus','Exact constructor failed. No new vault adopted.');return;}
 proofReady=true;admittedVaults.add(result.state.identity.vault);el<HTMLInputElement>('vault').value=result.state.identity.vault;el<HTMLInputElement>('source').value=result.state.identity.owner;el('verify').hidden=false;render(result.state);show('codeStatus','Your own vault is verified. Keep its public contract address for reuse. Connect your own wallet to set rule.');el<HTMLDetailsElement>('onboard').open=false;el('statement').scrollIntoView({block:'start'});
}
button('checkOwnReceipt').onclick=()=>{void onboard(finishOwnReceipt);};
if(request||bad){el('onboard').hidden=true;el('healthPanel').hidden=true;}









function refreshHealth(){
 const owned=!!health&&health.owner===val('source')&&health.vault===val('vault')&&workerConnected?.owner===health.owner&&isAdmitted(health.vault,'maintain');
 button('checkHealth').disabled=busy||bad;button('maintain').disabled=busy||execution.blocked()||!owned||!health?.maintenanceDue||request!==null;
}
button('checkHealth').onclick=()=>{
 if(busy||bad||request)return;health=null;el('healthValues').hidden=true;show('healthStatus','Reading exact instance, code and separate saved rule TTL.');
 const v=val('vault'),source=val('source');
 void run(async id=>{try{
  const h=await readVaultHealth(v,source);
  if(id!==revision||v!==val('vault')||source!==val('source'))throw Error('Health inputs changed; check again.');
  if(FRESH_WORKER_ADMISSION&&PROVEN_CODE_UPLOAD&&PROVEN_OWNER_LIFECYCLE){await verifyUploadedCode(PROVEN_CODE_UPLOAD);if(id!==revision)return;proofReady=true;admittedVaults.add(h.vault);}
  health=h;show('healthLedger',String(h.ledger)+' (UTC '+new Date(h.closeTime*1000).toISOString()+')');
  show('instanceTTL',String(h.instanceLiveUntil));show('codeTTL',String(h.codeLiveUntil));show('ruleTTL',String(h.ruleLiveUntil));
  show('healthEstimate',String(h.minRemaining)+' ledgers (~'+h.estimatedDays.toFixed(1)+' days at ~5s/ledger)');
  el('healthValues').hidden=false;show('healthStatus','Exact live TTL observed. '+(h.maintenanceDue?'Within reviewed R3 threshold (advisory until actual renewal proof).':'Above reviewed R3 threshold; maintenance not needed.')+' R3 code uploaded; actual renewal execution not yet admitted.');
 }catch(e){if(id===revision){health=null;el('healthValues').hidden=true;show('healthStatus',msg(e));}}});
};
button('maintain').onclick=()=>{
 const h=health,owner=workerConnected?.owner,v=val('vault');
 if(!h||!owner||owner!==h.owner||owner!==val('source')||v!==h.vault||!isAdmitted(v,'maintain')||execution.blocked())return;
 reviewClear();const fields=['vault','source'],before=fingerprint(fields);
 void run(async id=>{const p=await prepareMaintenance(v,owner,h);if(id!==revision||fingerprint(fields)!==before)throw Error('Maintenance review inputs changed.');await p.validate();if(id!==revision)return;
  const text='Unsigned owner maintenance for '+v+' by '+owner+'. Instance TTL '+p.health.instanceLiveUntil+', code TTL '+p.health.codeLiveUntil+', saved rule TTL '+p.health.ruleLiveUntil+'. No restoration. Ledger '+p.ledger+'. '+feeLine(p);
  const exact=exactReview(p,v,owner,'maintain',{},text);
  execution.stage(exact,()=>id===revision&&fingerprint(fields)===before&&el<HTMLTextAreaElement>('xdr').value===exact.xdr&&el('review').textContent===text);
  show('review',text);el<HTMLTextAreaElement>('xdr').value=exact.xdr;refreshWallet();el('review').scrollIntoView({block:'center'});
 });
};
offline();actions();



