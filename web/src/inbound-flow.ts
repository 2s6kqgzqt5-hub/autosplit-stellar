import {Account,Transaction,TransactionBuilder,Networks,scValToNative,type xdr,rpc} from '@stellar/stellar-sdk';
import {readPending,beginPending,resolvePending,type StoragePort} from './custody.ts';
import {readPasskeyPending} from './passkey-custody.ts';
import {readOwnIntent} from './vault-onboarding.ts';
import {SUBMIT_LOCK,verifyClassicSource} from './vault-execution.ts';
import {checkReceipt,verifyWallet,signReviewed,sendReviewed,hashHex,type Wallet} from './wallet.ts';
import {INBOUND_ADMISSION,cleanAutoPlan,buildConfigure,buildAllowance,buildStop,type AutoPlan} from './inbound.ts';
import {classic,vaultAddress,sameVaultRule,cleanRule} from './vault.ts';
import {assertAction,authorizeDeposit,matchesAuto,R4Chain,createR4Deploy,buildR4Rule,type AuthWallet,type Input,type PreparedAction,type DualDraft,type InboundState} from './inbound-chain.ts';
export const INBOUND_REFERENCE='autosplit.testnet.inbound.reference.v1';
export const INBOUND_INTENT='autosplit.testnet.inbound.intent.v1';
const valid=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export type Intent={version:1;hash:string;actor:string;input:Input;created:number;operationMethod:string;hostFunction:string};
const encode=(v:unknown)=>JSON.stringify(v,(_,x)=>typeof x==='bigint'?{$bigint:x.toString()}:x instanceof Uint8Array?{$bytes:Array.from(x)}:x);
const decode=(s:string)=>JSON.parse(s,(_,x)=>x&&typeof x==='object'&&Object.keys(x).length===1&&typeof x.$bigint==='string'?BigInt(x.$bigint):x&&typeof x==='object'&&Object.keys(x).length===1&&Array.isArray(x.$bytes)?Uint8Array.from(x.$bytes):x);
export function readInboundIntent(s:StoragePort):Intent|null{const raw=s.getItem(INBOUND_INTENT);if(raw===null)return null;const p=decode(raw) as Intent;if(p.version!==1||!valid(p.hash)||typeof p.hostFunction!=='string'||p.hostFunction.length>30000||!Number.isSafeInteger(p.created)||p.created<=0||!['deploy','rule','approve','configure','stop','revoke'].includes(p.input?.phase))throw Error('Inbound journal invalid.');classic(p.actor,'actor');classic(p.input.owner,'owner');vaultAddress(p.input.vault);if(p.input.deposit)classic(p.input.deposit,'deposit');if(p.input.plan)cleanAutoPlan(p.input.plan);return p;}
function beginIntent(s:StoragePort,i:Intent){if(readInboundIntent(s))throw Error('Previous inbound intent unresolved.');s.setItem(INBOUND_INTENT,encode(i));if(readInboundIntent(s)?.hash!==i.hash)throw Error('Could not persist inbound intent.');}
function clearIntent(s:StoragePort,h:string){if(readInboundIntent(s)?.hash!==h)return false;s.removeItem(INBOUND_INTENT);return readInboundIntent(s)===null;}
type Reference={version:1;owner:string;vault:string;plan?:AutoPlan;activationHash?:string;approvalHash?:string};
function readReference(s:StoragePort):Reference|null{const raw=s.getItem(INBOUND_REFERENCE);if(raw===null)return null;const r=decode(raw) as Reference;if(r.version!==1)throw Error('Inbound reference invalid.');classic(r.owner,'owner');vaultAddress(r.vault);if(r.plan){const p=cleanAutoPlan(r.plan);if(p.owner!==r.owner||p.vault!==r.vault||(!valid(r.activationHash)&&!valid(r.approvalHash)))throw Error('Inbound route reference invalid.');}return r;}
function persistReference(s:StoragePort,r:Reference){s.setItem(INBOUND_REFERENCE,encode(r));const back=readReference(s);if(!back||back.owner!==r.owner||back.vault!==r.vault||back.activationHash!==r.activationHash||back.approvalHash!==r.approvalHash)throw Error('Could not retain public vault reference.');}
export function matchesCurrentAuto(s:InboundState,p:AutoPlan){const a=s.auto;return !!a&&a.enabled&&a.deposit===p.deposit&&a.baseline===p.baseline&&a.min_draw===p.minDraw&&a.max_draw===p.maxDraw&&a.total_cap===p.totalCap&&a.expires===p.expires&&a.swept>=0n&&a.swept<a.total_cap&&sameVaultRule(a.rule,p.rule)&&sameVaultRule(s.rule,p.rule)&&s.allowance===a.total_cap-a.swept&&s.ledger<=p.expires;}
function verifyIntentBody(t:Transaction,p:Input){
 const source=t.source,account=new Account(source,(BigInt(t.sequence)-1n).toString()),op=t.operations[0];if(op.type!=='invokeHostFunction')throw Error('Receipt operation mismatch.');let expected:Transaction;
 if(p.phase==='deploy'){const d=createR4Deploy(account,p.owner,p.salt!);if(d.vault!==p.vault)throw Error('Receipt constructor predicted vault mismatch.');expected=d.tx;}
 else if(p.phase==='rule')expected=buildR4Rule(account,p.owner,p.vault,p.rule!);
 else if(p.phase==='configure')expected=buildConfigure(account,p.plan!);
 else if(p.phase==='approve')expected=buildAllowance(account,p.plan!);
 else if(p.phase==='stop')expected=buildStop(account,p.plan!,p.actor!);
 else {if(op.func.type!=='hostFunctionTypeInvokeContract')throw Error('Receipt revoke operation mismatch.');const expiry=scValToNative(op.func.invokeContract.args[3]);if(typeof expiry!=='number')throw Error('Receipt revoke ledger mismatch.');expected=buildAllowance(account,p.plan!,true,expiry);}
 const e=expected.operations[0];if(e.type!=='invokeHostFunction'||e.func.toXDR('base64')!==op.func.toXDR('base64'))throw Error('Receipt does not match exact intended contract, actor or args.');
}
export interface InboundChainPort {server:rpc.Server;prepare(input:Input):Promise<PreparedAction|DualDraft>;finishDual(d:DualDraft,signed:xdr.SorobanAuthorizationEntry,input:Input):Promise<PreparedAction>;read(v:string,o:string,d?:string):Promise<InboundState>;}
export type FlowDeps={admit:()=>boolean;chain:InboundChainPort;storage:StoragePort;lock:<T>(name:string,f:()=>Promise<T>)=>Promise<T>;signatureCheck?:(u:string,s:string,a:string)=>Transaction};
const copyInput=(p:Input):Input=>decode(encode(p));
export class InboundFlow{
 private input:Input|null=null;private review:PreparedAction|null=null;private dual:DualDraft|null=null;private signed='';private current:()=>boolean=()=>false;private generation=0;busy=false;status='No action prepared.';state:InboundState|null=null;activation:AutoPlan|null=null;
 constructor(readonly d:FlowDeps){}
 blocked(){try{return !!(readPending(this.d.storage)||readOwnIntent(this.d.storage)||readPasskeyPending(this.d.storage)||readInboundIntent(this.d.storage));}catch{return true;}}
 get prepared(){return this.review;}get needsDepositAuth(){return this.dual!==null;}get hasSigned(){return !!this.signed;}
 get pending(){return readInboundIntent(this.d.storage);}
 get reference(){return readReference(this.d.storage);}
 invalidate(){this.generation++;this.input=null;this.review=null;this.dual=null;this.signed='';this.current=()=>false;this.activation=null;}
 private allow(){if(!this.d.admit())throw Error('R4 live admission unavailable.');}
 private ready(){this.allow();if(this.blocked())throw Error('Previous action unresolved. Check exact receipt.');}
 private same(g:number){return g===this.generation&&this.current()&&!this.blocked();}
 async prepare(input:Input,current:()=>boolean){
  this.ready();if(this.busy)throw Error('Action busy.');this.invalidate();this.current=current;this.input=copyInput(input);const g=this.generation;this.busy=true;
  try{const p=await this.d.chain.prepare(this.input);if(!this.same(g))throw Error('Review changed.');if('depositEntry'in p){this.dual=p;this.status='Deposit authorization required; nothing signed.';}else{assertAction(p);this.review=p;this.status='Unsigned exact transaction prepared.';}return p;}finally{this.busy=false;}
 }
 async captureDeposit(w:AuthWallet){
  this.ready();if(this.busy||!this.dual||!this.input)throw Error('No configure draft.');const d=this.dual,g=this.generation;this.busy=true;
  try{const signed=await authorizeDeposit(d,w,()=>this.same(g));if(!this.same(g))throw Error('Configure draft changed.');const p=await this.d.chain.finishDual(d,signed,this.input);if(!this.same(g))throw Error('Configure draft changed.');assertAction(p);this.dual=null;this.review=p;this.status='Deposit authorization attached. Switch to owner and review final unsigned transaction. Nothing sent.';return p;}finally{this.busy=false;}
 }
 async sign(w:Wallet){
  this.ready();if(this.busy||!this.review)throw Error('No final unsigned review.');const p=this.review,g=this.generation;this.signed='';this.busy=true;
  try{assertAction(p);const s=await signReviewed(w,{xdr:p.unsigned,signer:p.actor,review:p.summary,expires:p.expires,validate:p.validate},()=>this.same(g));(this.d.signatureCheck??verifyClassicSource)(p.unsigned,s,p.actor);if(!this.same(g))throw Error('Review changed.');this.signed=s;this.status='Signed exact transaction. Nothing sent.';}finally{this.busy=false;}
 }
 async send(w:Wallet){
  this.ready();if(this.busy||!this.review||!this.signed||!this.input)throw Error('Sign exact transaction first.');const p=this.review,input=this.input,s=this.signed,g=this.generation;this.signed='';this.busy=true;
  try{return await this.d.lock(SUBMIT_LOCK,async()=>{if(!this.same(g))throw Error('Review changed.');assertAction(p);(this.d.signatureCheck??verifyClassicSource)(p.unsigned,s,p.actor);
    const result=await sendReviewed(w,{xdr:p.unsigned,signer:p.actor,review:p.summary,expires:p.expires,validate:p.validate},s,()=>this.same(g),this.d.chain.server,h=>{this.ready();const op=assertAction(p).operations[0];if(op.type!=='invokeHostFunction')throw Error('Expected exact invocation.');const i:Intent={version:1,hash:h,actor:p.actor,input,created:Date.now(),operationMethod:input.phase,hostFunction:op.func.toXDR('base64')};beginIntent(this.d.storage,i);try{beginPending(this.d.storage,h);}catch(e){try{if(!readPending(this.d.storage))clearIntent(this.d.storage,h);}catch{}throw e;}});
    this.invalidate();this.status='Submission '+result.status+' '+result.hash+'. Check exact receipt; no retry.';return result;
  });}finally{this.busy=false;}
 }
 /** Uses exact common receipt envelope binding; readback must prove the action actually changed expected state. */
 async reconcile(){
  this.allow();if(this.busy)throw Error('Action busy.');const i=readInboundIntent(this.d.storage);if(!i)throw Error('No inbound intent.');this.busy=true;
  try{
   const r=await checkReceipt(i.hash,this.d.chain.server);if(r.status!=='SUCCESS'&&r.status!=='FAILED'){this.status='Receipt unresolved; no retry.';return r.status;}
   if(!r.envelopeXdr)throw Error('Exact terminal envelope missing.');const t=TransactionBuilder.fromXDR(r.envelopeXdr.toXDR('base64'),Networks.TESTNET);if(!(t instanceof Transaction)||t.source!==i.actor||hashHex(t)!==i.hash||t.operations.length!==1)throw Error('Receipt source or envelope mismatch.');
   const p=i.input;verifyIntentBody(t,p);const op=t.operations[0];if(op.type!=='invokeHostFunction'||op.func.toXDR('base64')!==i.hostFunction)throw Error('Unexpected receipt operation or exact arguments.');
   if(p.phase==='deploy'){if(op.func.type!=='hostFunctionTypeCreateContractV2')throw Error('Expected constructor receipt.');}
   else{if(op.func.type!=='hostFunctionTypeInvokeContract')throw Error('Expected invoke receipt.');const methods={rule:'set_rule',approve:'approve',configure:'configure_auto',stop:'revoke_auto',revoke:'approve'} as const;const x=op.func.invokeContract;if(new TextDecoder().decode(x.functionName.bytes)!==methods[p.phase])throw Error('Receipt method mismatch.');}
   let state:InboundState|null=null;
   if(r.status==='SUCCESS'){
    state=await this.d.chain.read(p.vault,p.owner,p.deposit);
    if(state.owner!==p.owner||state.vault!==p.vault)throw Error('Readback identity mismatch.');
    if(p.phase==='rule'&&!sameVaultRule(state.rule,p.rule!))throw Error('Saved rule does not match receipt intent.');
    if(p.phase==='approve'&&(!p.plan||state.allowance!==p.plan.totalCap))throw Error('Finite allowance not verified.');
    if(p.phase==='configure'&&(!p.plan||!matchesAuto(state,p.plan)))throw Error('Exact configured route not verified.');
    if(p.phase==='stop'&&state.auto?.enabled)throw Error('Route stop not confirmed.');
    if(p.phase==='revoke'&&state.allowance!==0n)throw Error('Zero allowance not confirmed.');
   }
   const cleared=await this.d.lock(SUBMIT_LOCK,async()=>{const common=readPending(this.d.storage);if(common&&common.hash!==i.hash)return false;if(readInboundIntent(this.d.storage)?.hash!==i.hash)return false;if(r.status==='SUCCESS'&&p.phase==='deploy')persistReference(this.d.storage,{version:1,owner:p.owner,vault:p.vault});if(r.status==='SUCCESS'&&p.phase==='approve'&&p.plan)persistReference(this.d.storage,{version:1,owner:p.owner,vault:p.vault,plan:p.plan,approvalHash:i.hash});if(r.status==='SUCCESS'&&p.phase==='configure'&&p.plan)persistReference(this.d.storage,{version:1,owner:p.owner,vault:p.vault,plan:p.plan,approvalHash:readReference(this.d.storage)?.approvalHash,activationHash:i.hash});if(common&&!resolvePending(this.d.storage,i.hash,r.status))return false;return clearIntent(this.d.storage,i.hash);});
   if(!cleared)throw Error('Journal changed; no adoption.');this.invalidate();this.state=state;
   if(r.status==='SUCCESS'&&p.phase==='configure'&&p.plan)this.activation=cleanAutoPlan(p.plan);
   this.status='Exact '+p.phase+' receipt '+r.status+' | '+i.hash;return r.status;
  }finally{this.busy=false;}
 }
 async resume(owner:string,vaultInput?:string){
  this.ready();const ref=readReference(this.d.storage);const vault=vaultInput||ref?.vault;if(!vault)throw Error('Enter your own verified vault address.');if(ref&&ref.owner!==owner&&!vaultInput)throw Error('Connect the recorded owner.');vaultAddress(vault);
  const first=await this.d.chain.read(vault,owner),matchingRef=ref?.vault===vault&&ref.owner===owner?ref:null;
  // A fresh exact allowance reference must take precedence over an old disabled route (which remains on chain).
  const freshApproval=!first.auto?.enabled&&!!matchingRef?.plan&&!!matchingRef.approvalHash&&!matchingRef.activationHash;
  const deposit=freshApproval?matchingRef!.plan!.deposit:first.auto?.deposit||matchingRef?.plan?.deposit;
  const s=deposit?await this.d.chain.read(vault,owner,deposit):first;this.state=s;this.activation=null;let plan:AutoPlan|null=null;
  if(freshApproval&&!s.auto?.enabled){
   if(s.allowance>0n){const p=matchingRef!.plan!,r=await checkReceipt(matchingRef!.approvalHash!,this.d.chain.server);if(r.status!=='SUCCESS'||!r.envelopeXdr)throw Error('Exact prior allowance receipt not verified.');const t=TransactionBuilder.fromXDR(r.envelopeXdr.toXDR('base64'),Networks.TESTNET);if(!(t instanceof Transaction)||t.source!==p.deposit)throw Error('Prior allowance signer mismatch.');verifyIntentBody(t,{phase:'approve',owner,vault,deposit:p.deposit,plan:p});plan=cleanAutoPlan(p);}
  }else if(s.auto&&(s.auto.enabled||s.allowance>0n)){
   const a=s.auto;plan=cleanAutoPlan({vault,owner,deposit:a.deposit,rule:a.rule,baseline:a.baseline,minDraw:a.min_draw,maxDraw:a.max_draw,totalCap:a.total_cap,ledger:Math.min(s.ledger,a.expires-1),expires:a.expires});
   if(matchingRef?.plan&&matchingRef.activationHash){const receipt=await checkReceipt(matchingRef.activationHash,this.d.chain.server);if(receipt.status==='SUCCESS'&&receipt.envelopeXdr){const t=TransactionBuilder.fromXDR(receipt.envelopeXdr.toXDR('base64'),Networks.TESTNET);if(t instanceof Transaction&&t.source===owner&&t.operations.length===1&&matchesCurrentAuto(s,matchingRef.plan)){verifyIntentBody(t,{phase:'configure',owner,vault,deposit:matchingRef.plan.deposit,plan:matchingRef.plan});this.activation=cleanAutoPlan(matchingRef.plan);}}}
  }else if(!s.auto&&matchingRef?.plan&&matchingRef.approvalHash&&s.allowance>0n){throw Error('Prior allowance reference is inconsistent. Recheck exact state before any action.');}
  return {state:s,plan};
 } async copyableDeposit(){this.ready();const p=this.activation;if(!p)throw Error('No exact configured route receipt and readback.');const s=await this.d.chain.read(p.vault,p.owner,p.deposit);if(!matchesCurrentAuto(s,p))throw Error('Route changed, expired or no longer verified.');return p.deposit;}
}
export function browserFlow(){return new InboundFlow({admit:()=>INBOUND_ADMISSION,chain:new R4Chain(),storage:localStorage,lock:async(n,f)=>{if(!navigator.locks)throw Error('Cross-tab lock unavailable.');return navigator.locks.request(n,f);}});}
