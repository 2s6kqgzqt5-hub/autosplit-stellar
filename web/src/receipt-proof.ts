/** Immutable recorded demonstration; never creates new proof or substitutes for RPC receipt checks. */
export const RECORDED_HORIZON_HASH='789e7454a5019cf7e119e19602cfeef60aadad436667d9deeb2ddaf36dd775bc';
export const RECORDED_HORIZON_LEDGER=6493563;
export type CheckedReceipt={hash:string;status:string;ledger:number|null};
export function recordedHorizonEvidence(r:CheckedReceipt|null){
 return r?.status==='SUCCESS'&&r.hash===RECORDED_HORIZON_HASH&&r.ledger===RECORDED_HORIZON_LEDGER
  ? {hash:RECORDED_HORIZON_HASH,href:'./horizon-evidence/',label:'Recorded transaction-status proof',destinationHref:'./destination-evidence/',destinationLabel:'Recorded cash-out destination proof',scope:'Historical MPC-TLS source and selected destination reports for this exact testnet receipt. Not a hidden-amount proof, private payout, actual Airtm delivery or automatic future proof.'} : null;
}
export function renderRecordedHorizonEvidence(target:HTMLElement,r:CheckedReceipt|null){
 target.replaceChildren();target.hidden=true;delete target.dataset.proofHash;
 if(!r||r.status!=='SUCCESS')return;
 const proof=recordedHorizonEvidence(r);
 if(!proof){target.textContent='No recorded TLSNotary proof for this exact receipt. Future automatic proof generation is not available.';target.hidden=false;return;}
 const a=document.createElement('a');a.href=proof.href;a.textContent=proof.label;
 const destination=document.createElement('a');destination.href=proof.destinationHref;destination.textContent=proof.destinationLabel;
 target.append(a,document.createTextNode(' · '),destination,document.createTextNode(' — '+proof.scope));target.dataset.proofHash=proof.hash;target.hidden=false;
}
