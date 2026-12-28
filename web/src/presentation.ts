// Display-only view adapter. Source numeric text stays unchanged for accessibility and existing tests.
// No price, amount, rule, wallet or transaction writes.
const ids=['spend','save','cash','demoWorker','demoSavings','demoCashout'] as const;
const tidy=(value:string)=>/^\d+\.\d+$/.test(value) ? value.replace(/0+$/,'').replace(/\.$/,'') : value;
for(const id of ids){
 const source=document.getElementById(id);
 if(!source)continue;
 const label=document.createElement('strong');
 label.className='compact-amount';
 label.setAttribute('aria-hidden','true');
 source.classList.add('precise-amount');
 source.after(label);
 const update=()=>{const raw=source.textContent??'—';label.textContent=tidy(raw);label.title=raw;};
 new MutationObserver(update).observe(source,{childList:true,characterData:true,subtree:true});
 update();
}
// Only actual simulator result changes change the visual settlement state.
const result=document.getElementById('demoStatus'),rail=document.querySelector<HTMLElement>('.routing'),ledger=document.querySelector<HTMLElement>('.ledger');
if(result&&rail&&ledger){
 let previous=0;
 const displaySettlement=()=>{
  const count=Number((result.textContent??'').match(/(\d+) simulated payment\(s\)/)?.[1]??0);
  if(result.classList.contains('error'))return;
  ledger.dataset.settled=count>0?'true':'false';
  if(count>previous){rail.classList.remove('animate-route');requestAnimationFrame(()=>rail.classList.add('animate-route'));}
  else rail.classList.remove('animate-route');
  previous=count;
 };
 new MutationObserver(displaySettlement).observe(result,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['class']});
 displaySettlement();
}
// Consumer UI only: progressively reveal setup; never auto-connect, sign or submit.
const live=document.getElementById('live')!,start=document.getElementById('startSetup')!;
const workerStep=document.getElementById('workerSetup') as HTMLDetailsElement;
const payerStep=document.getElementById('paymentSetup') as HTMLDetailsElement;
const blendStep=document.getElementById('blendSetup') as HTMLDetailsElement;
const walletStatus=document.getElementById('walletStatus')!;
const reviewStation=document.getElementById('review-station')!;
const receiptStatus=document.getElementById('receipt')!;
const consumerFooter=document.querySelector('footer')!;
function revealLive(scroll=false){live.hidden=false;if(scroll)live.scrollIntoView({block:'start'});}
if(document.body.dataset.requestMode==='payer'){revealLive();payerStep.open=true;}
else if(document.body.dataset.requestMode==='invalid'){live.hidden=true;}
else if(location.hash==='#live'||location.hash==='#review-station'){revealLive();}
else live.hidden=true;
start.addEventListener('click',e=>{if(document.querySelector<HTMLInputElement>('input[name=savingsDestination]:checked')?.value==='direct')return;e.preventDefault();revealLive(true);history.replaceState(null,'','#live');});
document.getElementById('demoPay')!.addEventListener('click',()=>{});
document.getElementById('useWorker')!.addEventListener('click',()=>{workerStep.open=true;payerStep.open=false;workerStep.scrollIntoView({block:'start'});});
document.getElementById('usePayer')!.addEventListener('click',()=>{payerStep.open=true;workerStep.open=false;payerStep.scrollIntoView({block:'start'});});
for(const radio of document.querySelectorAll<HTMLInputElement>('input[name=savingsDestination]'))radio.addEventListener('change',()=>{
 const isBlend=radio.checked&&radio.value==='blend';if(!radio.checked)return;const direct=radio.value==='direct';
 const status=document.getElementById('savingsChoiceStatus')!;status.hidden=!(isBlend||direct);status.textContent=direct?'Your own vault supplies the savings share during payment. Testnet only.':'Payment goes to your wallet first. Supply to Blend separately.';const a=start as HTMLAnchorElement;a.href=direct?'./vault.html#setup':'#live';a.textContent=direct?'Set up my Blend vault →':'Set up my split →';
 blendStep.open=isBlend;
 if(isBlend){const amount=document.getElementById('save')!.textContent??'';if(/^\d+(\.\d+)?$/.test(amount))(document.getElementById('blendAmount') as HTMLInputElement).value=amount;}
});
const demoNotice=document.getElementById('demoStatus')!;
function displayDemoNotice(){demoNotice.hidden=!demoNotice.classList.contains('error')&&!(Number((demoNotice.textContent??'').match(/(\d+) simulated payment\(s\)/)?.[1]??0)>0);}
new MutationObserver(displayDemoNotice).observe(demoNotice,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});displayDemoNotice();
function showReviewWhenNeeded(){
 const state=(document.getElementById('result')!.textContent??'')+' '+(receiptStatus.textContent??'');
 const active=/review ready|unsigned envelope prepared|checking your request|checking deployment|unresolved|signed in wallet|submission response|receipt not verified|testnet receipt|no transaction sent\.$/i.test(state)&&state.indexOf('No transaction prepared or sent.')<0;
 const pending=/unresolved|pending journal|submission response/i.test(receiptStatus.textContent??'');
 const err=document.getElementById('result')!.classList.contains('error');
 reviewStation.hidden=!(active||pending||err||!document.getElementById('receiptEvidence')!.hidden);
 if(pending)revealLive();
}
new MutationObserver(showReviewWhenNeeded).observe(document.getElementById('result')!,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
new MutationObserver(showReviewWhenNeeded).observe(receiptStatus,{childList:true,subtree:true});
new MutationObserver(showReviewWhenNeeded).observe(document.getElementById('receiptEvidence')!,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
showReviewWhenNeeded();


new MutationObserver(()=>{
 if((walletStatus.textContent??'').startsWith('Connected TESTNET account:')){if(document.body.dataset.requestMode==='payer'){payerStep.hidden=false;payerStep.open=true;payerStep.scrollIntoView({block:'start'});}else{workerStep.open=true;workerStep.scrollIntoView({block:'start'});}}
}).observe(walletStatus,{childList:true,subtree:true});
