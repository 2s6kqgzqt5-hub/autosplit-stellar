/** TEST ONLY. Synthetic deterministic accounts and entirely local mock custody/RPC. Never included in product. */
import {Account,Address,Keypair,Networks,Transaction,TransactionBuilder,xdr,hash} from '@stellar/stellar-sdk';
import {buildAllowance,buildConfigure,buildStop,cleanAutoPlan} from '../src/inbound.ts';
import {createR4Deploy,buildR4Rule,exactAction,checkConfigureAuth,attachConfigureAuth,type Input,type PreparedAction,type DualDraft,type InboundState,type AuthWallet} from '../src/inbound-chain.ts';
import {InboundFlow,type InboundChainPort} from '../src/inbound-flow.ts';
import {hashHex} from '../src/wallet.ts';
import type {rpc} from '@stellar/stellar-sdk';
const key=(n:number)=>Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(n));
export const keys={owner:key(51),deposit:key(52),cashout:key(53),wrong:key(54)};
const A=Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,v.publicKey()]));
export const addresses=A as Record<keyof typeof keys,string>;
const B=(data:Uint8Array)=>btoa(String.fromCharCode(...data));
export function fixture(storage:Storage){
 let selected=keys.owner,ledger=100,sequence=0,state:InboundState|null=null,allowanceDeposit='',pendingInput:Input|null=null,pendingTx:Transaction|null=null;
 const receipts=new Map<string,unknown>();const log:string[]=[];let forceUnknown=false;
 const fixtureKey='synthetic.qa.inbound.chain.v1';const loaded=storage.getItem(fixtureKey);if(loaded){const x=JSON.parse(loaded,(_,v)=>v&&typeof v==='object'&&typeof v.bigint==='string'?BigInt(v.bigint):v);ledger=x.ledger;sequence=x.sequence;state=x.state;allowanceDeposit=x.allowanceDeposit||'';log.push(...x.log);for(const [k,r] of x.receipts)receipts.set(k,{...r,envelopeXdr:xdr.TransactionEnvelope.fromXDR(r.envelopeXdr,'base64')});}
 function persist(){storage.setItem(fixtureKey,JSON.stringify({ledger,sequence,state,allowanceDeposit,log,receipts:[...receipts].map(([k,r])=>[k,{...r as object,envelopeXdr:(r as {envelopeXdr:xdr.TransactionEnvelope}).envelopeXdr.toXDR('base64')}])},(_,v)=>typeof v==='bigint'?{bigint:v.toString()}:v));}
 const wallet:AuthWallet={getAddress:async()=>({address:selected.publicKey()}),getNetworkDetails:async()=>({networkPassphrase:Networks.TESTNET}),
 signTransaction:async(s,o)=>{if(o.address!==selected.publicKey())throw Error('Wrong mock actor.');const t=TransactionBuilder.fromXDR(s,Networks.TESTNET);if(!(t instanceof Transaction))throw Error('Wrong envelope.');t.sign(selected);log.push('sign:'+o.address);return {signedTxXdr:t.toXDR(),signerAddress:o.address};},
 signAuthEntry:async(s,o)=>{if(o.address!==selected.publicKey())throw Error('Wrong mock deposit.');const pre=xdr.HashIdPreimage.fromXDR(s,'base64');const sig=selected.sign(hash(pre.toXDR()));log.push('auth:'+o.address);return {signedAuthEntry:B(sig),signerAddress:o.address};}};
 const server={getNetwork:async()=>({passphrase:Networks.TESTNET}),sendTransaction:async(t:Transaction)=>{if(!pendingInput||!pendingTx||hashHex(t)!==hashHex(pendingTx))throw Error('Fixture exact transaction mismatch.');if(!storage.getItem('autosplit.testnet.pending.v1')||!storage.getItem('autosplit.testnet.inbound.intent.v1'))throw Error('Missing durable journals.');const i=pendingInput,h=hashHex(t);log.push('submit:'+i.phase);ledger++;
  if(i.phase==='deploy')state={vault:i.vault,owner:i.owner,rule:null,auto:null,balance:5_000_000n,allowance:0n,ledger};
  else if(state){state={...state,ledger};if(i.phase==='rule')state.rule=i.rule!;if(i.phase==='approve'){state.allowance=i.plan!.totalCap;allowanceDeposit=i.deposit!;}if(i.phase==='configure'){const p=i.plan!;state.auto={baseline:p.baseline,deposit:p.deposit,enabled:true,expires:p.expires,max_draw:p.maxDraw,min_draw:p.minDraw,nonce:1n,rule:p.rule,swept:0n,total_cap:p.totalCap};}if(i.phase==='stop'&&state.auto)state.auto={...state.auto,enabled:false,nonce:2n};if(i.phase==='revoke')state.allowance=0n;}
  receipts.set(h,{txHash:h,status:'SUCCESS',ledger,envelopeXdr:t.toEnvelope()});persist();return {hash:h,status:forceUnknown?'TRY_AGAIN_LATER':'PENDING'};},
 getTransaction:async(h:string)=>forceUnknown?{txHash:h,status:'NOT_FOUND'}:receipts.get(h)||{txHash:h,status:'NOT_FOUND'}
 } as unknown as rpc.Server;
 const acc=(a:string)=>new Account(a,String(++sequence));
 function root(raw:Transaction){const op=raw.operations[0];if(op.type!=='invokeHostFunction'||op.func.type!=='hostFunctionTypeInvokeContract')throw Error('Bad configure call.');return new xdr.SorobanAuthorizedInvocation({function:xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(op.func.invokeContract),subInvocations:[]});}
 const chain:InboundChainPort={server,read:async(v,o,d)=>{if(!state||state.vault!==v||state.owner!==o)throw Error('Fixture own vault missing.');const copy=structuredClone(state);if(!d){copy.balance=0n;copy.allowance=0n;}else if(d!==allowanceDeposit){copy.allowance=0n;}return copy;},
 prepare:async(i)=>{
  let raw:Transaction;const ph=i.phase,p=i.plan;
  if(ph==='deploy')raw=createR4Deploy(acc(i.owner),i.owner,i.salt!).tx;
  else if(ph==='rule')raw=buildR4Rule(acc(i.owner),i.owner,i.vault,i.rule!);
  else if(ph==='approve')raw=buildAllowance(acc(i.deposit!),p!);
  else if(ph==='configure'){
    raw=buildConfigure(acc(i.owner),p!);
    const rootInvocation=root(raw),source=new xdr.SorobanAuthorizationEntry({credentials:xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),rootInvocation});
    const auth=new xdr.SorobanAuthorizationEntry({credentials:xdr.SorobanCredentials.sorobanCredentialsAddressV2(new xdr.SorobanAddressCredentials({address:Address.fromString(i.deposit!).toScAddress(),nonce:77n,signatureExpirationLedger:0,signature:xdr.ScVal.scvVoid()})),rootInvocation});
    const entries=[source,auth];const exact=checkConfigureAuth(raw,entries,i.deposit!);
    const d={phase:'configure',actor:i.owner,vault:i.vault,deposit:i.deposit!,raw,sim:{result:{auth:entries}},depositEntry:exact.toXDR('base64'),expiryLedger:ledger+20,summary:'Synthetic exact configure; no live transaction',validate:async()=>{}} as unknown as DualDraft;pendingInput=i;return d;
  }else if(ph==='stop')raw=buildStop(acc(i.actor!),p!,i.actor!);else raw=buildAllowance(acc(i.deposit!),p!,true,ledger);
  pendingInput=i;pendingTx=raw;return exactAction(raw,raw,i,'Synthetic exact '+ph,async()=>{});
 },finishDual:async(d,signature,i)=>{const raw=attachConfigureAuth(d,signature);pendingInput=i;pendingTx=raw;return exactAction(raw,raw,i,'Synthetic final dual reviewed transaction',async()=>{});}};
 const lock=async<T>(_n:string,f:()=>Promise<T>)=>f();
 const flow=new InboundFlow({admit:()=>true,chain,storage,lock});
 return {flow,chain,log,addresses,wallet,select:(a:keyof typeof keys)=>{selected=keys[a];},connect:async(other:string|null)=>{if(selected.publicKey()===other)throw Error('Use different wallet.');return {address:selected.publicKey(),wallet};},walletFor:async(actor:string)=>{if(selected.publicKey()!==actor)throw Error('Switch to exact reviewed actor.');return wallet;},advance:(patch:Partial<InboundState>)=>{if(!state)throw Error('No fixture state');state={...state,...patch};ledger=state.ledger;persist();},unknown:(v:boolean)=>{forceUnknown=v;}};
}
