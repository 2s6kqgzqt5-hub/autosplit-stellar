import {renderRecordedHorizonEvidence} from './receipt-proof.ts';
import {VaultExecution,openTestnetWallet} from './vault-execution.ts';
import type {Wallet} from './wallet.ts';
/** One button per explicit operation. Only controller may admit signing/sending. */
export function mountVaultWalletControls(controller:VaultExecution,connect:(expected:string)=>Promise<Wallet>=openTestnetWallet,afterReceipt:(r:{hash:string;status:string;cleared:boolean})=>Promise<void>|void=()=>{},afterState:()=>void=()=>{}){
 const e=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
 const button=(id:string)=>e<HTMLButtonElement>(id);
 let uiBusy=false;
 function refresh(){
  let pending='';try{pending=controller.pending()?.hash??'';}catch{pending='invalid';}
  if(pending&&e('vaultHorizonProof').dataset.proofHash!==pending)renderRecordedHorizonEvidence(e('vaultHorizonProof'),null);
  const locked=controller.blocked(),p=controller.staged,enabled=controller.admitted&&!locked&&!controller.busy&&!uiBusy&&!!p;
  e('vaultLiveControls').hidden=!controller.admitted;
  e('signUnavailable').hidden=controller.admitted;
  button('vaultConnect').disabled=!enabled||controller.connected;
  button('vaultSign').disabled=!enabled||!controller.connected||controller.hasSigned;
  button('vaultSend').disabled=!enabled||!controller.connected||!controller.hasSigned;
  e('vaultPendingControls').hidden=!locked;
  button('vaultCheckReceipt').disabled=uiBusy||controller.busy||!pending||pending==='invalid';
  e('vaultPendingHash').textContent=pending==='invalid'?'Submission journal invalid. Resolve before another action.':pending?'Unresolved exact hash: '+pending:locked?'Unresolved own-vault or passkey intent; resolve in its own workspace.':'';
 }
 async function act(work:()=>Promise<unknown>){
  if(uiBusy)return;renderRecordedHorizonEvidence(e('vaultHorizonProof'),null);uiBusy=true;refresh();
  try{await work();e('vaultWalletStatus').textContent=controller.notice;}
  catch(err){renderRecordedHorizonEvidence(e('vaultHorizonProof'),null);e('vaultWalletStatus').textContent=err instanceof Error?err.message:'Operation failed closed.';}
  finally{uiBusy=false;refresh();afterState();}
 }
 button('vaultConnect').onclick=()=>{const p=controller.staged;if(!p||!controller.admitted||controller.blocked())return;void act(async()=>{const w=await connect(p.signer);if(controller.staged!==p)throw Error('Review changed during wallet access.');await controller.connect(w);});};
 button('vaultSign').onclick=()=>void act(()=>controller.sign());
 button('vaultSend').onclick=()=>void act(()=>controller.send());
 button('vaultCheckReceipt').onclick=()=>void act(async()=>{const r=await controller.reconcile();if(r.cleared)await afterReceipt(r);renderRecordedHorizonEvidence(e('vaultHorizonProof'),{hash:r.hash,status:r.status,ledger:r.ledger});});
 window.addEventListener('storage',()=>{if(controller.blocked())controller.invalidate();refresh();afterState();});
 window.addEventListener('focus',refresh);
 refresh();return refresh;
}



