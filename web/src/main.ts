import {renderRecordedHorizonEvidence} from './receipt-proof.ts';
import {parseAmount,formatAmount,calculate,preparePayment,prepareRule,checkedBps,checkAddress,RPC,verifyDeployment,readSavedRule,REVIEWED_WASM,type Rule} from './split';
import {rpc,StrKey,TransactionBuilder,Networks,Address,scValToNative,Transaction} from '@stellar/stellar-sdk';
import {signReviewed,sendReviewed,checkReceipt,verifyWallet,type Prepared,type Wallet} from './wallet';
import {prepareSavings,verifyPool,POOL} from './blend';
import {readPasskeyPending,startPasskeyPending,bindPasskeyHash,resolvePasskeyPending} from './passkey-custody';
import {beginPending,readPending,resolvePending} from './custody';
import {newDemo,demoRule,demoPay} from './demo';
import {makePaymentRequest,parsePaymentRequest,requestWorker,requireCurrentSavedRule,sameSavedRule,REQUEST_CONTRACT,type PaymentRequest} from './request';
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const val=(id:string)=>$<HTMLInputElement>(id).value.trim();
const pc=(id:string)=>{const s=val(id);if(!/^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$/.test(s))throw Error('Use percentages with up to two decimal places.');const [w,f='']=s.split('.');return Number(w)*100+Number(f.padEnd(2,'0'));};
const disable=(id:string,on:boolean)=>{$<HTMLButtonElement>(id).disabled=on;};
const msg=(id:string,text:string,err=false)=>{$(id).textContent=text;$(id).className=err?'error':'';};
let generation=0,prepared:Prepared|null=null,signed='',wallet:Wallet|null=null,connected='',lastHash='',classicPendingSeen='',checkingReceiptHash='',busy=false,unresolved=false;
let requestMode:'manual'|'payer'|'invalid'='manual',incomingRequest:PaymentRequest|null=null;
let verifiedSaved:{worker:string;rule:Rule;ledger:number}|null=null;
let currentAction:'rule'|'payment'|'blend'|null=null;
function revealReview(scroll=false){const section=$('review-station');const target=currentAction==='rule'?'workerSetup':currentAction==='payment'?'paymentSetup':currentAction==='blend'?'blendSetup':null;if(target)$(target).after(section);section.hidden=false; if(scroll)$('review-station').scrollIntoView({block:'start',behavior:'smooth'});}
function next(text:string){msg('nextAction',text);}
function refreshActions(){const workerMode=requestMode==='manual'&&!!wallet&&connected===val('worker');const payerMode=requestMode==='payer'&&!!wallet&&connected===val('payer');const locked=busy||unresolved;disable('prepareRule',locked||!workerMode);disable('clearRule',locked||!workerMode);disable('verifySavedRule',locked||!workerMode);disable('createRequest',locked||!workerMode||verifiedSaved?.worker!==connected);disable('preparePayment',locked||!payerMode);disable('prepareSupply',locked||!workerMode);disable('prepareWithdraw',locked||!workerMode);disable('connectWallet',busy);if(unresolved){disable('signReviewed',true);disable('sendReviewed',true);}}
function refreshRuleSummary(){try{const s=pc('savingsPct'),c=pc('cashoutPct');checkedBps(s,c);msg('ruleSummary',((10000-s-c)/100)+'% spendable → your wallet / '+s/100+'% savings / '+c/100+'% cash-out');msg('previewSavingsPct',s/100+'% example');msg('previewCashoutPct',c/100+'% example');}catch(e){msg('ruleSummary',(e as Error).message,true);}}
function clearSavedVerification(){
 verifiedSaved=null;
 msg('savedRuleStatus','Save your rule or check an existing rule before sharing.');
 msg('requestStatus','Saved rule required.');$('shareForm').hidden=true;disable('createRequest',true);
 $('requestLinkWrap').hidden=true;($<HTMLInputElement>('requestLink')).value='';
 disable('copyRequest',true);msg('copyStatus','');
}
function initRequestMode(){
 const query=location.search;
 if(!query)return;
 try{incomingRequest=parsePaymentRequest(query);if(!incomingRequest)return;requestMode='payer';}
 catch(e){requestMode='invalid';msg('requestError',(e as Error).message);$('requestError').hidden=false;}
 document.body.dataset.requestMode=requestMode;
 $('payerRequestHeader').hidden=false;
 document.querySelector<HTMLElement>('#top')!.hidden=true;
 $('simulator').hidden=true;
 $('workerJourney').hidden=true;
 $('payerHeader').hidden=requestMode!=='payer';
 $('liveTitleText').textContent=requestMode==='payer'?'Review and pay':'Invalid payment request';
 for(const e of document.querySelectorAll<HTMLElement>('.worker-only'))e.hidden=true;
 if(requestMode==='invalid'){disable('preparePayment',true);return;}
 const req=incomingRequest!;
  $("walletStepTitle").textContent="Connect payer wallet"; $("paymentStepTitle").textContent="Read and simulate saved split"; $("paymentStepIndex").textContent="02"; $("paymentStepDescription").textContent="Read the current saved rule before signing; no percentages need to be re-entered.";
 $<HTMLElement>('requestedWorker').textContent=req.worker;
 const worker=$<HTMLInputElement>('worker');worker.value=req.worker;worker.readOnly=true;$('paymentSetup').hidden=false;
 $('payerWorkerSlot').append(worker.parentElement!);
 const amount=$<HTMLInputElement>('amount');amount.value=req.amount??'';amount.readOnly=req.amount!==null;
 $('payerAmountSlot').append($('amount').parentElement!);
 $<HTMLInputElement>('contract').value=REQUEST_CONTRACT;$<HTMLInputElement>('contract').readOnly=true;
 msg('payerRuleStatus','Not checked. Connect your wallet and read the current saved rule.');
}
for(const id of ['worker','savingAddress','cashoutAddress','savingsPct','cashoutPct','contract','hash'])$(id).addEventListener('input',clearSavedVerification);
$('includeRequestAmount').addEventListener('change',()=>{$('requestAmountLabel').hidden=!$<HTMLInputElement>('includeRequestAmount').checked;$('requestLinkWrap').hidden=true;disable('copyRequest',true);msg('copyStatus','');});
$('requestAmount').addEventListener('input',()=>{$('requestLinkWrap').hidden=true;disable('copyRequest',true);msg('copyStatus','');});
async function verifySavedRuleNow(expected?:Rule){const worker=requestWorker(val('worker')),gen=generation;if(!wallet||connected!==worker)throw Error('Connect your worker wallet first.');await verifyWallet(wallet,worker);if(val('contract')!==REQUEST_CONTRACT||val('hash')!==REVIEWED_WASM)throw Error('Reusable payer links require the reviewed public testnet deployment.');msg('savedRuleStatus','Checking the rule saved on-chain.');const r=await readSavedRule(REQUEST_CONTRACT,REVIEWED_WASM,worker,worker);if(gen!==generation||worker!==val('worker')||connected!==worker)throw Error('Inputs changed; check again.');if(!r.rule)throw Error('No saved rule found. Review, sign and send your split before sharing.');if(expected&&!sameSavedRule(expected,r.rule))throw Error('Receipt confirmed but the current saved rule differs. Check your existing rule before sharing.');verifiedSaved={worker,rule:r.rule,ledger:r.ledger};msg('savedRuleStatus','Rule verified on-chain at ledger '+r.ledger+'. Spendable '+(10000-r.rule.savings_bps-r.rule.cashout_bps)/100+'% to '+worker+'; savings '+r.rule.savings_bps/100+'% to '+r.rule.savings+'; cash-out '+r.rule.cashout_bps/100+'% to '+r.rule.cashout+'.');$('shareForm').hidden=false;($('shareStep') as HTMLDetailsElement).open=true;refreshActions();}
$('verifySavedRule').addEventListener('click',async()=>{if(busy||requestMode!=='manual'||unresolved)return;clearSavedVerification();setBusy(true);try{await verifySavedRuleNow();$('shareStep').scrollIntoView({block:'start',behavior:'smooth'});}catch(e){msg('savedRuleStatus',(e as Error).message,true);}finally{setBusy(false);}});
$('createRequest').addEventListener('click',()=>{if(requestMode!=='manual'||busy||unresolved)return;try{const worker=requestWorker(val('worker'));if(!wallet||connected!==worker||verifiedSaved?.worker!==worker)throw Error('Verify your saved rule first.');if(val('contract')!==REQUEST_CONTRACT||val('hash')!==REVIEWED_WASM)throw Error('Reusable requests use the reviewed public deployment only.');const amount=$<HTMLInputElement>('includeRequestAmount').checked?val('requestAmount'):null;const link=makePaymentRequest(location.href,worker,amount);$<HTMLInputElement>('requestLink').value=link;$<HTMLAnchorElement>('openPayerView').href=link;$('requestLinkWrap').hidden=false;disable('copyRequest',false);msg('copyStatus','');msg('requestStatus','Share this link with your client. They see your public wallet and current saved split, then connect their own wallet to pay.');}catch(e){$('requestLinkWrap').hidden=true;disable('copyRequest',true);msg('requestStatus',(e as Error).message,true);}});
$('copyRequest').addEventListener('click',async()=>{const link=val('requestLink');if(!link)return;try{await navigator.clipboard.writeText(link);msg('copyStatus','Copied the public worker request link.');}catch{$<HTMLInputElement>('requestLink').select();msg('copyStatus','Clipboard unavailable. Copy the selected link manually.');}});
let inlineAction:string|null=null;for(const id of ['prepareRule','clearRule','preparePayment','prepareSupply','prepareWithdraw']){
 $(id).addEventListener('click',()=>{inlineAction=id==='prepareRule'||id==='clearRule'?'ruleInline':id==='preparePayment'?'payInline':'blendInline';currentAction=inlineAction==='ruleInline'?'rule':inlineAction==='payInline'?'payment':'blend';for(const x of ['ruleInline','payInline','blendInline'])$(x).hidden=x!==inlineAction;},true);
}
new MutationObserver(()=>{if(inlineAction){const el=$(inlineAction);el.textContent=$('result').textContent;el.classList.toggle('error',$('result').classList.contains('error'));el.hidden=false;}}).observe($('result'),{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class']});
function syncPending(): 'classic'|'passkey'|'clear'|'invalid'{
 try{const p=readPending(localStorage);if(p){if($('receiptHorizonProof').dataset.proofHash!==p.hash)renderRecordedHorizonEvidence($('receiptHorizonProof'),null);lastHash=p.hash;classicPendingSeen=p.hash;unresolved=true;disable('checkReceipt',Boolean(checkingReceiptHash));msg('receipt','Unresolved submission: '+lastHash+'. Check receipt before preparing another payment.');return 'classic';}
 const passkey=readPasskeyPending(localStorage);unresolved=Boolean(passkey);if(classicPendingSeen){const previous=classicPendingSeen;classicPendingSeen='';lastHash='';disable('checkReceipt',true);msg('receipt','Pending journal changed in this browser. This tab has not verified the result for '+previous+'. Check that exact receipt independently.');}
 if(unresolved){msg('receipt','A passkey action is unresolved. Check its own receipt before a new payment.',true);return 'passkey';}return 'clear';
 }catch(e){unresolved=true;disable('checkReceipt',!lastHash||Boolean(checkingReceiptHash));msg('receipt','Cannot read submission journal: '+(e as Error).message,true);return 'invalid';}
}
function receiptEvidence(text:string,error=false){renderRecordedHorizonEvidence($('receiptHorizonProof'),null);$('receiptEvidence').hidden=false;msg('receiptEvidence',text,error);}
window.addEventListener('storage',()=>{syncPending();refreshActions();});
function invalidate(){renderRecordedHorizonEvidence($('receiptHorizonProof'),null);generation++;prepared=null;signed='';disable('signReviewed',true);disable('sendReviewed',true);if(requestMode==='payer')msg('payerRuleStatus','Not checked. Read the saved on-chain rule before paying.');$<HTMLTextAreaElement>('xdr').value='';msg('reviewDetails','Review the current inputs again.');}
function update(){
 if(requestMode!=='manual')return;refreshRuleSummary();
 try{const amount=parseAmount(val('amount')),s=pc('savingsPct'),c=pc('cashoutPct'),a=calculate(amount,s,c);
 for(const [id,n] of [['spend',a.spendable],['save',a.savings],['cash',a.cashout]] as const)$(id).textContent=formatAmount(n);
 $('spendBar').style.width=(100-(s+c)/100)+'%';$('saveBar').style.width=s/100+'%';$('cashBar').style.width=c/100+'%';msg('previewStatus','Illustrative allocation only. Rounding remainder goes to spending. No funds moved.');
 }catch(e){msg('previewStatus',(e as Error).message,true);for(const i of ['spend','save','cash'])$(i).textContent='—';for(const i of ['spendBar','saveBar','cashBar'])$(i).style.width='0%';}
}
let demo=newDemo();
function renderDemo(){for(const [id,n] of [['demoWorker',demo.worker],['demoSavings',demo.savings],['demoCashout',demo.cashout]] as const)$(id).textContent=formatAmount(n);msg('demoStatus','Simulated payer remaining: '+formatAmount(demo.payer)+' | '+demo.count+' simulated payment(s). No network.');}
$('demoPay').addEventListener('click',()=>{try{const next=demoRule(demo,pc('savingsPct'),pc('cashoutPct'));demo=demoPay(next,parseAmount(val('amount')));renderDemo();}catch(e){msg('demoStatus',(e as Error).message,true);}});
$('demoReset').addEventListener('click',()=>{demo=newDemo();renderDemo();});
for(const id of ['amount','savingsPct','cashoutPct','worker','savingAddress','cashoutAddress','payer','contract','hash','blendAmount'])$(id).addEventListener('input',()=>{invalidate();msg('result','Inputs changed; review again.');update();});
function setBusy(v:boolean){busy=v;refreshActions();}
async function run(work:()=>Promise<{xdr:string;ledger:number;allocation?:{spendable:bigint;savings:bigint;cashout:bigint};rule?:Rule|null}>,signer:string,review:string,validation?:()=>Promise<unknown>,reviewTarget?:string){
 if(busy)return;syncPending();if(unresolved){msg('result','Previous submission unresolved. Check its exact hash before preparing another payment.',true);return;}invalidate();const gen=generation;const contract=val('contract'),hash=val('hash');setBusy(true);msg('result','Checking your request on testnet.');next('Checking the exact transaction. Nothing sent.');
 try{const r=await work();if(gen!==generation)throw Error('Inputs changed while preparing. Review again.');
 const terms=r.allocation?' Split: '+formatAmount(r.allocation.spendable)+' spendable → '+val('worker')+'; '+formatAmount(r.allocation.savings)+' savings → '+(r.rule?.savings??val('worker'))+'; '+formatAmount(r.allocation.cashout)+' cash-out → '+(r.rule?.cashout??val('worker'))+'.':'';
 const maxFee=BigInt(TransactionBuilder.fromXDR(r.xdr,Networks.TESTNET).fee);const complete=review+terms+' | Maximum fee: '+formatAmount(maxFee)+' test XLM.';prepared={xdr:r.xdr,signer,review:complete,expires:Date.now()+45_000,validate:validation??(()=>verifyDeployment(new rpc.Server(RPC),contract,hash))};
 $<HTMLTextAreaElement>('xdr').value=r.xdr;msg('reviewDetails',complete+' | Reviewed contract '+(reviewTarget??(validation?POOL:contract))+' | Source '+signer);msg('result','Review ready at ledger '+r.ledger+'. Nothing sent.');$('reviewTitle').textContent=currentAction==='rule'?'Save your rule':currentAction==='payment'?'Confirm payment':'Confirm Blend action';disable('signReviewed',!wallet||connected!==signer);next('Next: select 1. Sign in your wallet, then return here to send.');revealReview(true);if(requestMode==='payer'&&r.rule&&r.allocation)msg('payerRuleStatus','Saved rule read and simulated at ledger '+r.ledger+'. Spendable '+formatAmount(r.allocation.spendable)+' | savings '+formatAmount(r.allocation.savings)+' to '+r.rule.savings+' | cash-out '+formatAmount(r.allocation.cashout)+' to '+r.rule.cashout+'. Recheck exact terms before signing.');
 }catch(e){msg('result',(e as Error).message+' No transaction sent.',true);next('Fix the issue above, then review again.');revealReview(false);}finally{setBusy(false);}
}
function addressField(id:string,label:string,classic=false){
 try{const a=checkAddress(val(id));if(classic&&!a.startsWith('G'))throw Error();return a;}catch{throw Error('Enter a valid '+label+' testnet address.');}
}
$('preparePayment').addEventListener('click',()=>{
 const contract=val('contract'),hash=val('hash'),payer=val('payer'),worker=val('worker'),amountText=val('amount');
 let checkedRule:Rule|null=null;
 const validation=requestMode==='payer'?async()=>{
  if(!checkedRule)throw Error('Saved rule is not verified; prepare payment again.');
  await requireCurrentSavedRule(checkedRule,()=>readSavedRule(contract,hash,payer,worker));
 }:undefined;
 void run(async()=>{
  if(requestMode!=='payer')throw Error('Open the worker’s payment link to pay.');
  if(requestMode==='payer'){
   if(!incomingRequest||worker!==incomingRequest.worker||contract!==REQUEST_CONTRACT||hash!==REVIEWED_WASM)throw Error('Payment request identity or reviewed deployment changed.');
   if(incomingRequest.amount!==null&&parseAmount(amountText)!==parseAmount(incomingRequest.amount))throw Error('Requested payment amount changed.');
   if(!wallet||connected!==payer)throw Error('Connect the paying testnet wallet before reading and simulating a payment.');
  }
  const r=await preparePayment(contract,hash,payer,worker,parseAmount(amountText),requestMode==='payer');
  checkedRule=r.rule;
  return r;
 },payer,'PAY '+amountText+' Blend test USDC to '+worker+'.',validation,contract);
});
$('prepareRule').addEventListener('click',()=>{
 clearSavedVerification();
 void run(()=>{if(requestMode!=='manual'||!wallet||connected!==val('worker'))throw Error('Connect your worker testnet wallet first.');addressField('worker','worker',true);const savings=addressField('savingAddress','savings destination'),cashout=addressField('cashoutAddress','cash-out destination');const s=pc('savingsPct'),c=pc('cashoutPct');checkedBps(s,c);return prepareRule(val('contract'),val('hash'),val('worker'),{savings,cashout,savings_bps:s,cashout_bps:c});},val('worker'),'SAVE SPLIT: '+(100-(Number(val('savingsPct'))+Number(val('cashoutPct'))))+'% spendable → '+val('worker')+'; '+val('savingsPct')+'% savings → '+val('savingAddress')+'; '+val('cashoutPct')+'% cash-out → '+val('cashoutAddress')+'. This saves the rule only; no salary is transferred.');
});
$('clearRule').addEventListener('click',()=>{clearSavedVerification();void run(()=>{if(requestMode!=='manual'||!wallet||connected!==val('worker'))throw Error('Connect your worker testnet wallet first.');return prepareRule(val('contract'),val('hash'),val('worker'),null);},val('worker'),'CLEAR RULE: future payments all to worker.');});
for(const [id,action] of [['prepareSupply','supply'],['prepareWithdraw','withdraw']] as const)$(id).addEventListener('click',()=>void run(()=>{if(!wallet||!connected||connected!==val('worker')||val('savingAddress')!==val('worker'))throw Error('For Blend supply or withdrawal, connect the worker wallet and set savings destination to that same wallet. Payments must arrive in your worker wallet first.');return prepareSavings(val('worker'),parseAmount(val('blendAmount')),action);},val('worker'),(action==='supply'?'SUPPLY ':'REQUEST WITHDRAWAL OF ')+val('blendAmount')+' test USDC in Blend TestnetV2. Separate worker-authorized action.',()=>verifyPool(new rpc.Server(RPC))));
$('connectWallet').addEventListener('click',async()=>{
 if(busy)return;setBusy(true);invalidate();clearSavedVerification();
 try{const w=await import('@stellar/varial-sdk');const detected=await Promise.race([w.isConnected(),new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Wallet extension not detected. Install or open Varial/Freighter, then retry.')),3000))]);if(!detected.isConnected||detected.error)throw Error('Wallet extension not detected. Open Varial/Freighter.');const n=await Promise.race([w.getNetworkDetails(),new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Wallet network not available.')),3000))]);if(n.error||n.networkPassphrase!=='Test SDF Network ; September 2015')throw Error('Set Varial/Freighter to Stellar testnet, then reconnect.');const r=await w.requestAccess();if(r.error||!StrKey.isValidEd25519PublicKey(r.address))throw Error('Wallet access not granted.');await verifyWallet(w,r.address);wallet=w;connected=r.address;if(requestMode==='manual'){$<HTMLInputElement>('worker').value=connected;$<HTMLInputElement>('savingAddress').value=connected;$<HTMLInputElement>('cashoutAddress').value=connected;$('workerIdentity').textContent='Spendable destination: your connected wallet '+connected;$('workerIdentity').hidden=false;($('workerSetup') as HTMLDetailsElement).open=true;($('shareStep') as HTMLDetailsElement).open=false;refreshRuleSummary();}else if(requestMode==='payer')$<HTMLInputElement>('payer').value=connected;msg('walletStatus','Connected TESTNET account: '+connected);}
 catch(e){wallet=null;connected='';$('workerIdentity').hidden=true;msg('walletStatus',(e as Error).message,true);disable('useWorker',true);disable('usePayer',true);}finally{setBusy(false);}
});
$('useWorker').addEventListener('click',()=>{if(!connected||busy||requestMode!=='manual')return;clearSavedVerification();($<HTMLInputElement>('worker')).value=connected;($<HTMLInputElement>('savingAddress')).value=connected;invalidate();});
$('usePayer').addEventListener('click',()=>{if(!connected||busy)return;($<HTMLInputElement>('payer')).value=connected;invalidate();});
$('signReviewed').addEventListener('click',async()=>{if(busy||!prepared||!wallet)return;syncPending();if(unresolved){next('Previous submission unresolved. Check confirmation first.');return;}const p=prepared,g=generation;setBusy(true);disable('signReviewed',true);
 try{signed=await signReviewed(wallet,p,()=>g===generation&&p===prepared);msg('receipt','Signed in wallet. Nothing submitted.');disable('sendReviewed',false);next('Next: select 2. Send signed testnet transaction.');$('sendReviewed').focus({preventScroll:true});}
 catch(e){signed='';msg('receipt',(e as Error).message+' Nothing submitted.',true);next('Sign was not completed. Review again or retry signing before the review expires.');disable('signReviewed',p!==prepared);}finally{setBusy(false);}
});
$('sendReviewed').addEventListener('click',async()=>{if(busy||!prepared||!wallet||!signed)return;const p=prepared,g=generation,x=signed;let recordedHash='';signed='';setBusy(true);disable('sendReviewed',true);
 try{if(!navigator.locks)throw Error('This browser cannot serialize submissions across tabs.');const w=wallet;const r=await navigator.locks.request('autosplit:testnet:submit',()=>sendReviewed(w,p,x,()=>g===generation&&p===prepared,new rpc.Server(RPC),hash=>{if(readPasskeyPending(localStorage))throw Error('Unresolved passkey action.');beginPending(localStorage,hash);recordedHash=hash;lastHash=hash;classicPendingSeen=hash;unresolved=true;disable('checkReceipt',false);}));lastHash=r.hash;unresolved=true;disable('checkReceipt',false);if(r.status==='UNKNOWN'){msg('receipt','Submission outcome unknown. Check recorded hash; do not retry. '+r.hash,true);next('Submission outcome unknown. Check recorded hash; do not retry.');}else{msg('receipt','Submission response: '+r.status+' | '+r.hash+'. This is not yet confirmed.');next('Next: select 3. Check transaction confirmation. Do not submit twice.');}$('checkReceipt').focus({preventScroll:true});}
 catch(e){if(recordedHash){msg('receipt','Submission outcome unknown. Check recorded hash; do not retry. '+recordedHash,true);next('Submission outcome unknown. Check recorded hash; do not retry.');}else{msg('receipt',(e as Error).message+' No submission started.',true);next('Check any pending transaction before preparing again.');}}finally{invalidate();msg('reviewDetails',p.review);setBusy(false);}
});
$('checkReceipt').addEventListener('click',async()=>{
 if(busy||!lastHash)return;const checkedHash=lastHash;checkingReceiptHash=checkedHash;setBusy(true);disable('checkReceipt',true);
 receiptEvidence('Checking exact hash '+checkedHash+'...');
 try{const r=await checkReceipt(checkedHash);const terminal=r.status==='SUCCESS'||r.status==='FAILED';let resolved=false;const evidence='Testnet receipt: '+r.status+' | '+checkedHash+(terminal?' | ledger '+r.ledger:'');
 receiptEvidence(evidence);
 if(terminal){if(!navigator.locks){receiptEvidence(evidence+' | Pending journal not changed: this browser cannot serialize cross-tab updates.',true);}else{
  // Use the same lock as writers; a completed A may never resolve a different B.
  try{await navigator.locks.request('autosplit:testnet:submit',()=>{if(resolvePending(localStorage,checkedHash,r.status)){resolved=true;if(classicPendingSeen===checkedHash)classicPendingSeen='';if(lastHash===checkedHash)lastHash='';}});}catch(e){receiptEvidence(evidence+' | Pending journal not resolved: '+(e as Error).message,true);}
 }}
 if(resolved&&r.status==='SUCCESS'){next('Confirmed on testnet.');try{if(r.envelopeXdr){const tx=TransactionBuilder.fromXDR(r.envelopeXdr.toXDR('base64'),Networks.TESTNET);const op=tx.operations[0];if(tx instanceof Transaction&&requestMode==='manual'&&wallet&&tx.source===connected&&tx.operations.length===1&&op.type==='invokeHostFunction'&&op.func.type==='hostFunctionTypeInvokeContract'){const call=op.func.invokeContract;const method=new TextDecoder().decode(call.functionName.bytes);if(Address.fromScAddress(call.contractAddress).toString()===REQUEST_CONTRACT&&method==='set_rule'){const [worker,rule]=call.args.map(scValToNative);if(worker===connected){await verifySavedRuleNow(rule as Rule);next('Rule saved and verified. Your next step: share your payment link.');$('shareStep').scrollIntoView({block:'start',behavior:'smooth'});}}}}}catch(e){msg('savedRuleStatus','Transaction confirmed. Rule readback not yet verified: '+(e as Error).message,true);next('Confirmed. Check your saved on-chain rule before sharing.');}}else if(terminal&&r.status==='FAILED')next('Transaction failed. No confirmed action. Review the issue before trying again.');else if(!terminal)next('Still not confirmed. Check this exact hash again; do not submit another transaction.');
  renderRecordedHorizonEvidence($('receiptHorizonProof'),{hash:checkedHash,status:r.status,ledger:terminal?r.ledger:null});
 }catch(e){receiptEvidence('Receipt not verified: '+(e as Error).message+' | '+checkedHash,true);}
 finally{checkingReceiptHash='';setBusy(false);const state=syncPending();if(state==='clear'){lastHash='';classicPendingSeen='';disable('checkReceipt',true);msg('receipt','No unresolved submission in this browser journal. See the exact checked receipt below.');}refreshActions();}
});
initRequestMode();renderDemo();update();syncPending();refreshActions();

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

