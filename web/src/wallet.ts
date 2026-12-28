import { Networks, Transaction, FeeBumpTransaction, TransactionBuilder, rpc } from '@stellar/stellar-sdk';
import { RPC } from './split.ts';
export type Wallet = {
  getAddress:()=>Promise<{address:string,error?:unknown}>;
  getNetworkDetails:()=>Promise<{networkPassphrase:string,error?:unknown}>;
  signTransaction:(xdr:string,opts:{address:string,networkPassphrase:string})=>Promise<{signedTxXdr:string,signerAddress:string,error?:unknown}>;
};
export type Prepared = { xdr:string; signer:string; review:string; expires:number; validate:()=>Promise<unknown> };
export const hashHex=(t:Transaction|FeeBumpTransaction)=>Array.from(t.hash(),n=>n.toString(16).padStart(2,'0')).join('');
function parse(e:string):Transaction {
  const t=TransactionBuilder.fromXDR(e,Networks.TESTNET);
  if(!(t instanceof Transaction))throw Error('Fee-bump or unsupported envelope.');
  return t;
}
export async function verifyWallet(w:Wallet,expected:string) {
  const [a,n]=await Promise.all([w.getAddress(),w.getNetworkDetails()]);
  if(a.error||n.error||a.address!==expected||n.networkPassphrase!==Networks.TESTNET)throw Error('Select the reviewed account on Stellar TESTNET.');
}
export function verifySigned(unsigned:string,signed:string,signer:string):Transaction {
  const a=parse(unsigned),b=parse(signed);
  if(a.source!==signer||b.source!==signer||hashHex(a)!==hashHex(b)||a.signatures.length!==0||b.signatures.length===0)throw Error('Wallet returned a different or unsigned transaction.');
  return b;
}
export async function signReviewed(w:Wallet,p:Prepared,stillCurrent:()=>boolean) {
  if(Date.now()>=p.expires||!stillCurrent())throw Error('Review expired or changed.');
  await p.validate();await verifyWallet(w,p.signer);
  if(!stillCurrent()||Date.now()>=p.expires)throw Error('Review changed or expired.');
  const r=await w.signTransaction(p.xdr,{address:p.signer,networkPassphrase:Networks.TESTNET});
  if(r.error||!r.signedTxXdr||r.signerAddress!==p.signer)throw Error('Wallet did not sign the reviewed transaction.');
  if(!stillCurrent()||Date.now()>=p.expires)throw Error('Review changed while wallet was open. Signed envelope discarded.');
  verifySigned(p.xdr,r.signedTxXdr,p.signer); return r.signedTxXdr;
}
/** Called only by a second explicit user click; no automatic retries. */
export async function sendReviewed(w:Wallet,p:Prepared,signed:string,stillCurrent:()=>boolean,server=new rpc.Server(RPC),beforeSubmit?:(hash:string)=>void) {
  if(!stillCurrent()||Date.now()>=p.expires)throw Error('Review expired or changed.');
  await p.validate();await verifyWallet(w,p.signer);
  if((await server.getNetwork()).passphrase!==Networks.TESTNET)throw Error('Non-testnet RPC refused.');
  if(!stillCurrent()||Date.now()>=p.expires)throw Error('Review changed or expired.');
  const tx=verifySigned(p.xdr,signed,p.signer), hash=hashHex(tx);
  beforeSubmit?.(hash); // must persist before contacting RPC; failure aborts
  try {
    const r=await server.sendTransaction(tx);
    if(r.hash!==hash)return {hash,status:'UNKNOWN'};
    return {hash,status:r.status};
  }catch{return {hash,status:'UNKNOWN'};}
}
export async function checkReceipt(hash:string,server=new rpc.Server(RPC)){
  if(!/^[a-f0-9]{64}$/.test(hash))throw Error('No exact transaction hash.');
  if((await server.getNetwork()).passphrase!==Networks.TESTNET)throw Error('Non-testnet RPC refused.');
  const r=await server.getTransaction(hash);if(r.txHash!==hash)throw Error('Unexpected receipt identity.');
  if(r.status==='SUCCESS'||r.status==='FAILED'){
    // SDK 17.5 can echo the requested txHash; bind final results to the actual envelope.
    let computed:string;
    try{if(!r.envelopeXdr)throw Error('missing envelope');const tx=TransactionBuilder.fromXDR(r.envelopeXdr.toXDR('base64'),Networks.TESTNET);
      if(!(tx instanceof Transaction)&&!(tx instanceof FeeBumpTransaction))throw Error('unsupported envelope');computed=hashHex(tx);
    }catch{throw Error('Terminal receipt has a missing or malformed transaction envelope.');}
    if(computed!==hash)throw Error('Terminal receipt envelope hash does not match requested testnet transaction.');
  }
  return r;
}
