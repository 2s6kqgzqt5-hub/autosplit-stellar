import {parseVaultRequest} from './vault.ts';
import {eligibleUserVault,PROVEN_CODE_UPLOAD,FRESH_WORKER_ADMISSION,FRESH_PAYMENT_ADMISSION} from './vault-onboarding.ts';
const e=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const v=(id:string)=>e<HTMLInputElement>(id).value.trim();
const b=(id:string)=>e<HTMLButtonElement>(id);
let request=false,invalid=false,readOpened=false;
try{const r=parseVaultRequest(location.search);request=r!==null;if(r&&!eligibleUserVault(r.vault))invalid=true;}catch{invalid=true;}
const verify=e('verify'),statement=e('statement'),worker=e('worker'),payer=e('payer'),review=e('reviewSection');
function showVerify(scroll=false){readOpened=true;verify.hidden=false;if(scroll)verify.scrollIntoView({block:'start'});}
if(request&&!invalid){document.querySelector('header h1')!.textContent='Pay a worker.';document.querySelector('header .mini-label')!.textContent='PAYMENT REQUEST';e('existingVault').hidden=true;showVerify();e('demo').hidden=true;payer.hidden=false;verify.before(payer);}
if(invalid){e('existingVault').hidden=true;verify.hidden=true;statement.hidden=true;worker.hidden=true;payer.hidden=true;review.hidden=true;}
e('startDirect').addEventListener('click',()=>showVerify(true));e('resumeVault').addEventListener('click',()=>showVerify(true));
function synchronizeDraft(){if(request||invalid)return;e<HTMLInputElement>('savings').value=v('demoSavings');e<HTMLInputElement>('cashout').value=v('demoCash');e<HTMLSelectElement>('savingsMode').value=v('demoMode');e('savingWallet').hidden=v('demoMode')!=='Wallet';for(const id of ['savings','cashout','savingsMode'])e(id).dispatchEvent(new Event('input'));}
for(const id of ['demoMode','demoSavings','demoCash'])e(id).addEventListener('input',synchronizeDraft);
function render(){
 if(invalid)return;
 const status=e('readStatus').textContent??'';
 const owner=e('owner').textContent??'';
 // Only display state already admitted by R3's actual read. This code never enables actions.
 const verified=status.startsWith('Exact R3 code and asset/pool identity verified at ledger ')&&owner.length===56;
 statement.hidden=!verified;
 const ownerMode=verified&&!request&&owner===v('source');
 worker.hidden=!ownerMode;
 payer.hidden=request?false:(!verified||ownerMode);b('preparePay').hidden=!verified;if(request&&verified)statement.after(payer);else if(request&&!verified)verify.before(payer);
 e('admission').textContent=verified?(status.includes('Admitted exact code')?'Verified exact code and owner · explicit wallet approval':'Verified identity · unsigned review only'):(PROVEN_CODE_UPLOAD?'Code uploaded · '+(FRESH_WORKER_ADMISSION?'Connect your TESTNET wallet':'owner admission pending (setup proof verified)'):'Unavailable · reviewed contract not yet verified');
 const result=e('review').textContent??'';
 const wasHidden=review.hidden;review.hidden=(result==='No prepared transaction.'||result==='')&&e('vaultPendingControls').hidden&&!/Testnet receipt (SUCCESS|FAILED)/.test(e('vaultWalletStatus').textContent??'');if(wasHidden&&!review.hidden)review.scrollIntoView({block:'start'});
 if(verified&&!readOpened)showVerify();
}
const observer=new MutationObserver(render);
for(const id of ['readStatus','owner','review','vaultPendingControls','vaultWalletStatus'])observer.observe(e(id),{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden']});
render();








