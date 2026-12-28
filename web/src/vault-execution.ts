import {Address,Keypair,Networks,Transaction,TransactionBuilder,rpc} from '@stellar/stellar-sdk';
import {classic,vaultAddress,vaultSpec,VAULT_LIVE_ADMISSION,type VaultAction} from './vault.ts';
import {verifyWallet,verifySigned,signReviewed,sendReviewed,checkReceipt,hashHex,type Wallet,type Prepared} from './wallet.ts';
import {readPending,beginPending,resolvePending,type StoragePort} from './custody.ts';
import {readPasskeyPending} from './passkey-custody.ts';
import {RPC} from './split.ts';
import {assertConstructorBody,constructorArgs,beginOwnIntent,readOwnIntent,clearOwnIntent} from './vault-onboarding.ts';
/** Release admission is deliberately closed. A reviewed deployment must be pinned separately, never by URL or DOM. */
export const ADMITTED_VAULT:string|null=null;
export function productionAdmission(vault:string){return VAULT_LIVE_ADMISSION&&ADMITTED_VAULT!==null&&vault===ADMITTED_VAULT;}
export const SUBMIT_LOCK='autosplit:testnet:submit';
export type VaultReview=Readonly<Prepared&{vault:string;action:VaultAction|'deploy';bodyHash:string;argsXdr:readonly string[];maximumFee:bigint}>;
type PreparedVault={xdr:string;expiresAt:number;maximumFee:bigint;validate:()=>Promise<unknown>};
export function exactReview(p:PreparedVault,vault:string,signer:string,action:VaultAction,args:Record<string,unknown>,review:string,validate:()=>Promise<unknown>=p.validate):VaultReview{
 const b=TransactionBuilder.fromXDR(p.xdr,Networks.TESTNET);
 if(!(b instanceof Transaction))throw Error('Unsupported prepared envelope.');
 const value=Object.freeze({xdr:p.xdr,signer:classic(signer,'actor'),vault:vaultAddress(vault),action,bodyHash:hashHex(b),argsXdr:Object.freeze(vaultSpec.funcArgsToScVals(action,args).map(x=>x.toXDR('base64'))),maximumFee:p.maximumFee,review,expires:Math.min(Date.now()+45_000,p.expiresAt*1000),validate});
 assertExactReview(value);return value;
}
export function exactDeployReview(p:PreparedVault,vault:string,owner:string,review:string,validate:()=>Promise<unknown>=p.validate):VaultReview{const b=TransactionBuilder.fromXDR(p.xdr,Networks.TESTNET);if(!(b instanceof Transaction))throw Error('Unsupported constructor envelope.');const value=Object.freeze({xdr:p.xdr,signer:classic(owner,'worker owner'),vault:vaultAddress(vault),action:'deploy' as const,bodyHash:hashHex(b),argsXdr:Object.freeze(constructorArgs(owner).map(x=>x.toXDR('base64'))),maximumFee:p.maximumFee,review,expires:Math.min(Date.now()+45_000,p.expiresAt*1000),validate});assertExactReview(value);return value;}
export function assertExactReview(p:VaultReview){
 const tx=TransactionBuilder.fromXDR(p.xdr,Networks.TESTNET);
 if(!(tx instanceof Transaction)||tx.source!==p.signer||tx.signatures.length!==0||tx.operations.length!==1||hashHex(tx)!==p.bodyHash||BigInt(tx.fee)!==p.maximumFee||!tx.timeBounds||Number(tx.timeBounds.maxTime)*1000<p.expires||Date.now()>=p.expires)throw Error('Exact unsigned review body, actor, fee or expiry mismatch.');
 if(p.action==='deploy'){const c=assertConstructorBody(tx,p.signer,p.vault);if(c.constructorArgs.length!==p.argsXdr.length||c.constructorArgs.some((a,i)=>a.toXDR('base64')!==p.argsXdr[i]))throw Error('Exact constructor arguments changed.');return tx;}
 const op=tx.operations[0];
 if(op.type!=='invokeHostFunction'||(op.source!==undefined&&op.source!==p.signer)||op.func.type!=='hostFunctionTypeInvokeContract')throw Error('Unexpected operation or source.');
 const c=op.func.invokeContract;
 if(Address.fromScAddress(c.contractAddress).toString()!==p.vault||new TextDecoder().decode(c.functionName.bytes)!==p.action||c.args.length!==p.argsXdr.length||c.args.some((a,i)=>a.toXDR('base64')!==p.argsXdr[i]))throw Error('Prepared operation or exact arguments changed.');
 return tx;
}
/** A wallet-reported signer isn't proof. Require exactly one valid classic source signature. */
export function verifyClassicSource(unsigned:string,signed:string,signer:string){
 const tx=verifySigned(unsigned,signed,signer),pub=Keypair.fromPublicKey(signer);
 if(tx.signatures.length!==1)throw Error('Expected exactly one classic source signature.');
 const d=tx.signatures[0];
 if(!d.hint.toXdrObject().every((n,i)=>n===pub.signatureHint()[i])||!pub.verify(tx.hash(),d.signature))throw Error('Invalid signature for the exact expected actor.');
 return tx;
}
export type ExecutionDeps={admit:(v:string,action:VaultAction|'deploy')=>boolean;storage:StoragePort;lock:<T>(name:string,work:()=>Promise<T>)=>Promise<T>;server:rpc.Server;signatureCheck?:(u:string,s:string,a:string)=>Transaction};
export class VaultExecution{
 private review:VaultReview|null=null;private current:()=>boolean=()=>false;private signed='';private wallet:Wallet|null=null;private generation=0;busy=false;notice='No transaction sent.';
 constructor(private readonly d:ExecutionDeps){}
 invalidate(){this.generation++;this.review=null;this.current=()=>false;this.signed='';this.wallet=null;}
 stage(review:VaultReview,current:()=>boolean){this.assertClear();this.invalidate();assertExactReview(review);this.review=review;this.current=current;this.notice='Unsigned review prepared. Nothing sent.';}
 get staged(){return this.review;}
 get admitted(){return !!this.review&&this.d.admit(this.review.vault,this.review.action);}
 get connected(){return this.wallet!==null;}
 get hasSigned(){return !!this.signed;}
 pending(){return readPending(this.d.storage);}
 blocked(){try{return Boolean(this.pending()||readPasskeyPending(this.d.storage)||readOwnIntent(this.d.storage));}catch{return true;}}
 private assertClear(){if(this.pending()||readPasskeyPending(this.d.storage)||readOwnIntent(this.d.storage))throw Error('Previous submission unresolved. Check its exact receipt first.');}
 private need(){const p=this.review;if(!p||!this.d.admit(p.vault,p.action)||!this.current())throw Error('Live admission unavailable or review changed.');assertExactReview(p);this.assertClear();return p;}
 async connect(w:Wallet){if(this.busy)throw Error('Operation busy.');const p=this.need(),g=this.generation;this.busy=true;try{await verifyWallet(w,p.signer);if(g!==this.generation||p!==this.need())throw Error('Review changed during wallet connection.');this.wallet=w;this.notice='Verified TESTNET wallet for reviewed actor.';}finally{this.busy=false;}}
 async sign(){if(this.busy||!this.wallet)throw Error('Connect the reviewed testnet wallet first.');const p=this.need(),w=this.wallet,g=this.generation;this.signed='';this.busy=true;try{
  const still=()=>g===this.generation&&p===this.review&&this.current()&&!this.blocked();
  const signed=await signReviewed(w,p,still);
  (this.d.signatureCheck??verifyClassicSource)(p.xdr,signed,p.signer);
  if(!still())throw Error('Review or pending state changed during signing.');this.signed=signed;this.notice='Signed exact reviewed envelope. Nothing submitted.';
 }finally{this.busy=false;}}
 async send(){if(this.busy||!this.wallet||!this.signed)throw Error('Sign the exact reviewed transaction first.');const p=this.need(),g=this.generation,w=this.wallet,signed=this.signed;if(p.action==='deploy'&&readOwnIntent(this.d.storage))throw Error('Previous own-vault deployment intent unresolved.');this.signed='';this.busy=true;try{
  return await this.d.lock(SUBMIT_LOCK,async()=>{
   const still=()=>g===this.generation&&p===this.review&&this.current()&&!this.blocked();
   if(!still())throw Error('Review or pending state changed.');
   (this.d.signatureCheck??verifyClassicSource)(p.xdr,signed,p.signer);
   const sent=await sendReviewed(w,p,signed,still,this.d.server,hash=>{this.assertClear();if(p.action==='deploy'){beginOwnIntent(this.d.storage,{hash,owner:p.signer,vault:p.vault});try{beginPending(this.d.storage,hash);}catch(e){try{if(!readPending(this.d.storage))clearOwnIntent(this.d.storage,hash);}catch{}throw e;}}else beginPending(this.d.storage,hash);});
   this.invalidate();this.notice='Submission response '+sent.status+' | '+sent.hash+'. Check exact receipt; no automatic retry.';return sent;
  });
 }finally{this.busy=false;}}
 async reconcile(){if(this.busy)throw Error('Operation busy.');const before=this.pending();if(!before)throw Error('No unresolved classic receipt.');const hash=before.hash;this.busy=true;try{
  const r=await checkReceipt(hash,this.d.server);
  const status=r.status;let cleared=false;
  if(status==='SUCCESS'||status==='FAILED')cleared=await this.d.lock(SUBMIT_LOCK,async()=>resolvePending(this.d.storage,hash,status));
  this.invalidate();this.notice='Testnet receipt '+status+' | '+hash+(status==='SUCCESS'||status==='FAILED'?' | ledger '+r.ledger:'')+(cleared?' | exact pending hash resolved; read the vault again.':' | journal retained or changed.');return {hash,status,cleared,ledger:status==='SUCCESS'||status==='FAILED'?r.ledger:null};
 }finally{this.busy=false;}}
}
export function browserDeps(admit:ExecutionDeps['admit']=productionAdmission):ExecutionDeps{return {admit,storage:localStorage,lock:async(name,work)=>{if(!navigator.locks)throw Error('Cross-tab submission lock is unavailable.');return navigator.locks.request(name,work);},server:new rpc.Server(RPC)};}
export async function openTestnetWallet(expected:string):Promise<Wallet>{
 const w=await import('@stellar/varial-sdk');const detected=await Promise.race([w.isConnected(),new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Wallet extension not detected.')),3000))]);
 if(!detected.isConnected||detected.error)throw Error('Wallet extension not detected. Open Varial/Freighter.');
 const n=await Promise.race([w.getNetworkDetails(),new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Wallet network not available.')),3000))]);if(n.error||n.networkPassphrase!==Networks.TESTNET)throw Error('Select Stellar TESTNET first.');
 const a=await w.requestAccess();if(a.error||a.address!==expected)throw Error('Connect the exact reviewed actor.');
 await verifyWallet(w,expected);return w;
}



/** Initial worker access: explicit caller click; no wallet funding/setup. */
export async function openWorkerWallet():Promise<{wallet:Wallet;owner:string}>{
 const w=await import('@stellar/varial-sdk');
 const detected=await Promise.race([w.isConnected(),new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Wallet extension not detected.')),3000))]);
 if(!detected.isConnected||detected.error)throw Error('Wallet extension not detected. Open Varial/Freighter.');
 const n=await Promise.race([w.getNetworkDetails(),new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Wallet network not available.')),3000))]);
 if(n.error||n.networkPassphrase!==Networks.TESTNET)throw Error('Select Stellar TESTNET first.');
 const a=await w.requestAccess();if(a.error)throw Error('Wallet access not granted.');
 const owner=classic(a.address,'worker owner');await verifyWallet(w,owner);return {wallet:w,owner};
}



