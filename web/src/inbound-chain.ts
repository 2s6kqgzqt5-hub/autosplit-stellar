import {Address,Networks,Operation,Transaction,TransactionBuilder,authorizeEntry,buildAuthorizationEntryPreimage,Keypair,StrKey,contract,hash,rpc,scValToNative,xdr,type Account} from '@stellar/stellar-sdk';
import {inboundSpec,REVIEWED_INBOUND_WASM,buildAllowance,buildConfigure,buildStop,cleanAutoPlan,TEST_TOKEN,POOL,requireAdmission,eligibleInboundVault,rejectHistoricalActor,type AutoPlan} from './inbound.ts';
import {RPC,MAX_AMOUNT,formatAmount} from './split.ts';
import {assembleReview,classic,vaultAddress,cleanRule,sameVaultRule,ledgerSpan,type VaultRule} from './vault.ts';
import {predictedVault,verifyCodeProofShape,type CodeProof} from './vault-onboarding.ts';
import {verifyPool} from './blend.ts';
import {checkReceipt,hashHex,verifyWallet,type Wallet} from './wallet.ts';
export const R4_UPLOAD_PROOF:CodeProof|null=Object.freeze({uploadHash:'3a8466762d0b717adc28952b371ecbd70902200b62e562330fa9f874db849eff',uploadLedger:6494200,independentEvidenceSha256:'cdacffa65639c4830f6b53e1a3e88dc31a41806835aff37970c135d37d493af5'}); // Exact independent actual upload pin only, never DOM.
const bytes=(s:string)=>Uint8Array.from(s.match(/../g)!.map(x=>parseInt(x,16)));
const hex=(s:Uint8Array)=>Array.from(s,n=>n.toString(16).padStart(2,'0')).join('');
const wasm=bytes(REVIEWED_INBOUND_WASM),str=(v:{bytes:Uint8Array})=>new TextDecoder().decode(v.bytes);
const arr=(v:readonly xdr.ScVal[])=>v.map(x=>x.toXDR('base64'));
export type AutoState={baseline:bigint;deposit:string;enabled:boolean;expires:number;max_draw:bigint;min_draw:bigint;nonce:bigint;rule:VaultRule;swept:bigint;total_cap:bigint};
export type InboundState={vault:string;owner:string;rule:VaultRule|null;auto:AutoState|null;balance:bigint;allowance:bigint;ledger:number};
export type Phase='deploy'|'rule'|'approve'|'configure'|'stop'|'revoke';
export type Input={phase:Phase;owner:string;vault:string;deposit?:string;rule?:VaultRule;plan?:AutoPlan;actor?:string;salt?:Uint8Array};
export type PreparedAction=Readonly<{phase:Phase;actor:string;vault:string;unsigned:string;bodyHash:string;operationXdr:string;maximumFee:bigint;expires:number;summary:string;validate:()=>Promise<unknown>}>;
type GoodSimulation=rpc.Api.SimulateTransactionSuccessResponse & {result:NonNullable<rpc.Api.SimulateTransactionSuccessResponse['result']>};
export type DualDraft=Readonly<{phase:'configure';actor:string;vault:string;deposit:string;raw:Transaction;sim:GoodSimulation;depositEntry:string;expiryLedger:number;summary:string;validate:()=>Promise<unknown>}>;
export type AuthWallet=Wallet&{signAuthEntry:(entryXdr:string,opts:{address:string;networkPassphrase:string})=>Promise<{signedAuthEntry:string|null;signerAddress:string;error?:unknown}>};
export function createR4Deploy(account:Account,owner:string,salt:Uint8Array){
 rejectHistoricalActor(classic(owner,'owner'));if(account.accountId()!==owner||salt.length!==32)throw Error('Exact owner and 32-byte deployment salt required.');
 const vault=predictedVault(owner,salt);if(!eligibleInboundVault(vault))throw Error('Historical proof vault forbidden.');const args=inboundSpec.funcArgsToScVals('__constructor',{owner,asset:TEST_TOKEN,pool:POOL});
 const tx=new TransactionBuilder(account,{fee:'100',networkPassphrase:Networks.TESTNET}).addOperation(Operation.createCustomContract({address:Address.fromString(owner),wasmHash:wasm,salt,constructorArgs:args})).setTimeout(90).build();
 return {tx,vault};
}
export function buildR4Rule(account:Account,owner:string,vault:string,rule:VaultRule){
 rejectHistoricalActor(owner);rejectHistoricalActor(rule.cashout);if(rule.savings.tag==='Wallet')rejectHistoricalActor(rule.savings.values[0]);if(!eligibleInboundVault(vault))throw Error('Historical proof vault forbidden.');if(account.accountId()!==classic(owner,'owner'))throw Error('Exact owner source required.');
 return new TransactionBuilder(account,{fee:'100',networkPassphrase:Networks.TESTNET}).addOperation(Operation.invokeHostFunction({func:xdr.HostFunction.hostFunctionTypeInvokeContract(new xdr.InvokeContractArgs({contractAddress:Address.fromString(vaultAddress(vault)).toScAddress(),functionName:'set_rule',args:inboundSpec.funcArgsToScVals('set_rule',{r:cleanRule(rule,vault)})}))})).setTimeout(90).build();
}
function opXdr(t:Transaction){const e=t.toEnvelope();if(e.type!=='envelopeTypeTx')throw Error('Expected normal envelope.');return e.value.tx.operations[0].toXDR('base64');}
export function exactAction(raw:Transaction,assembled:Transaction,input:Input,summary:string,validate:()=>Promise<unknown>):PreparedAction{
 if(raw.source!==assembled.source||raw.sequence!==assembled.sequence||raw.operations.length!==1||assembled.operations.length!==1||assembled.signatures.length!==0)throw Error('Prepared source or sequence changed.');
 const original=raw.operations[0],actual=assembled.operations[0];
 if(original.type!=='invokeHostFunction'||actual.type!=='invokeHostFunction'||original.func.toXDR('base64')!==actual.func.toXDR('base64')||original.source!==actual.source)throw Error('Prepared operation or exact arguments changed.');
 const op=opXdr(assembled),expires=Math.min(Number(assembled.timeBounds?.maxTime)*1000,Date.now()+45_000);
 if(!Number.isFinite(expires)||expires<=Date.now())throw Error('Prepared review expired.');
 return Object.freeze({phase:input.phase,actor:assembled.source,vault:input.vault,unsigned:assembled.toXDR(),bodyHash:hashHex(assembled),operationXdr:op,maximumFee:BigInt(assembled.fee),expires,summary,validate});
}
export function assertAction(p:PreparedAction){
 const t=TransactionBuilder.fromXDR(p.unsigned,Networks.TESTNET);
 if(!(t instanceof Transaction)||t.source!==p.actor||t.signatures.length!==0||t.operations.length!==1||hashHex(t)!==p.bodyHash||opXdr(t)!==p.operationXdr||BigInt(t.fee)!==p.maximumFee||Date.now()>=p.expires)throw Error('Exact reviewed envelope changed or expired.');return t;
}
/** Source auth and one distinct deposit address credential, exact root invocation, no unrelated children. */
export function checkConfigureAuth(raw:Transaction,entries:xdr.SorobanAuthorizationEntry[],deposit:string){
 const op=raw.operations[0];if(op.type!=='invokeHostFunction'||op.func.type!=='hostFunctionTypeInvokeContract'||str(op.func.invokeContract.functionName)!=='configure_auto'||entries.length!==2)throw Error('Expected exact configure authorization entries.');
 const args=op.func.invokeContract;let source=0;let other:xdr.SorobanAuthorizationEntry|undefined;
 for(const entry of entries){const r=entry.rootInvocation;if(r.function.type!=='sorobanAuthorizedFunctionTypeContractFn'||r.subInvocations.length!==0||r.function.contractFn.toXDR('base64')!==args.toXDR('base64'))throw Error('Unexpected configure auth root or children.');
  const c=entry.credentials;if(c.type==='sorobanCredentialsSourceAccount'){source++;continue;}
  if(c.type!=='sorobanCredentialsAddress'&&c.type!=='sorobanCredentialsAddressV2')throw Error('Unsupported deposit credential type.');
  const a=c.value;if(Address.fromScAddress(a.address).toString()!==deposit||other||a.signature.type!=='scvVoid')throw Error('Expected unsigned exact deposit authorization.');
  other=entry;
 }
 if(source!==1||!other)throw Error('Missing exact owner or deposit auth.');return other;
}
export function checkSingleAuth(raw:Transaction,entries:xdr.SorobanAuthorizationEntry[],vault:string){
 if(entries.length!==1||entries[0].credentials.type!=='sorobanCredentialsSourceAccount')throw Error('Expected exactly one source authorization.');
 const r=entries[0].rootInvocation,op=raw.operations[0];if(op.type!=='invokeHostFunction')throw Error('Unexpected invoke operation.');
 if(op.func.type==='hostFunctionTypeCreateContractV2'){const c=op.func.createContractV2;if(r.function.type!=='sorobanAuthorizedFunctionTypeCreateContractV2HostFn'||r.function.createContractV2HostFn.toXDR('base64')!==c.toXDR('base64')||r.subInvocations.length!==1)throw Error('Unexpected constructor auth root.');const ch=r.subInvocations[0];if(ch.function.type!=='sorobanAuthorizedFunctionTypeContractFn'||Address.fromScAddress(ch.function.contractFn.contractAddress).toString()!==vault||str(ch.function.contractFn.functionName)!=='__constructor'||JSON.stringify(arr(ch.function.contractFn.args))!==JSON.stringify(arr(c.constructorArgs))||ch.subInvocations.length!==0)throw Error('Unexpected constructor child authorization.');return;}
 if(op.func.type!=='hostFunctionTypeInvokeContract'||r.function.type!=='sorobanAuthorizedFunctionTypeContractFn'||r.function.contractFn.toXDR('base64')!==op.func.invokeContract.toXDR('base64')||r.subInvocations.length!==0)throw Error('Unexpected source invocation authorization.');
}
export async function authorizeDeposit(d:DualDraft,w:AuthWallet,current:()=>boolean){
 if(!current())throw Error('Configure draft changed.');await d.validate();await verifyWallet(w,d.deposit);
 const entry=xdr.SorobanAuthorizationEntry.fromXDR(d.depositEntry,'base64');
 const signed=await authorizeEntry(entry,async preimage=>{
   if(!current())throw Error('Configure draft changed.');const r=await w.signAuthEntry(preimage.toXDR('base64'),{address:d.deposit,networkPassphrase:Networks.TESTNET});
   if(r.error||r.signerAddress!==d.deposit||!r.signedAuthEntry||!current())throw Error('Deposit approval rejected or changed.');
   let signature:Uint8Array;try{signature=Uint8Array.from(atob(r.signedAuthEntry),c=>c.charCodeAt(0));}catch{throw Error('Malformed deposit authorization signature.');}
   if(signature.length!==64)throw Error('Expected raw Ed25519 signature.');return {publicKey:d.deposit,signature};
 },d.expiryLedger,Networks.TESTNET,d.deposit);
 if(!current()||signed.rootInvocation.toXDR('base64')!==entry.rootInvocation.toXDR('base64'))throw Error('Deposit authorization changed.');return signed;
}
export function attachConfigureAuth(d:DualDraft,signed:xdr.SorobanAuthorizationEntry){
 const unsigned=checkConfigureAuth(d.raw,d.sim.result.auth,d.deposit);if(unsigned.toXDR('base64')!==d.depositEntry||signed.rootInvocation.toXDR('base64')!==unsigned.rootInvocation.toXDR('base64')||signed.credentials.type!==unsigned.credentials.type||signed.credentials.type==='sorobanCredentialsSourceAccount')throw Error('Signed authorization not bound to exact configure draft.');
 const sc=signed.credentials,uc=unsigned.credentials;if((sc.type!=='sorobanCredentialsAddress'&&sc.type!=='sorobanCredentialsAddressV2')||(uc.type!=='sorobanCredentialsAddress'&&uc.type!=='sorobanCredentialsAddressV2'))throw Error('Unexpected credential type.');const a=sc.value,b=uc.value;if(a.address.toXDR('base64')!==b.address.toXDR('base64')||a.nonce!==b.nonce||a.signatureExpirationLedger!==d.expiryLedger||a.signature.type==='scvVoid')throw Error('Signed deposit credentials changed.');
 const sigs=scValToNative(a.signature);if(!Array.isArray(sigs)||sigs.length!==1||!(sigs[0].public_key instanceof Uint8Array)||!(sigs[0].signature instanceof Uint8Array)||StrKey.encodeEd25519PublicKey(sigs[0].public_key)!==d.deposit||!Keypair.fromPublicKey(d.deposit).verify(hash(buildAuthorizationEntryPreimage(signed,d.expiryLedger,Networks.TESTNET).toXDR()),sigs[0].signature))throw Error('Invalid exact deposit authorization signature.');const op=d.raw.operations[0];if(op.type!=='invokeHostFunction')throw Error('Unexpected draft.');
 return TransactionBuilder.cloneFrom(d.raw,{networkPassphrase:Networks.TESTNET}).clearOperations().addOperation(Operation.invokeHostFunction({source:op.source,func:op.func,auth:d.sim.result.auth.map(e=>e.toXDR('base64')===d.depositEntry?signed:e)})).build();
}
const scAddr=(v:string)=>Address.fromString(v).toScVal();
async function verifyCode(server:rpc.Server,vault?:string){
 if((await server.getNetwork()).passphrase!==Networks.TESTNET)throw Error('Only TESTNET.');
 const ck=xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({hash:wasm}));
 const keys:xdr.LedgerKey[]=[ck];if(vault&&!eligibleInboundVault(vault))throw Error('Historical test vault is evidence only.');if(vault){keys.push(xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({contract:Address.fromString(vaultAddress(vault)).toScAddress(),key:xdr.ScVal.scvLedgerKeyContractInstance(),durability:xdr.ContractDataDurability.persistent}))); }
 const entries=await server.getLedgerEntries(...keys);
 const code=entries.entries.find(e=>e.val.type==='contractCode');if(!code||code.val.type!=='contractCode'||hex(hash(code.val.contractCode.code))!==REVIEWED_INBOUND_WASM||hex(code.val.contractCode.hash.toXdrObject())!==REVIEWED_INBOUND_WASM)throw Error('Exact compiled R4 code unavailable.');
 if(vault){const i=entries.entries.find(e=>e.val.type==='contractData');if(!i||i.val.type!=='contractData'||Address.fromScAddress(i.val.contractData.contract).toString()!==vault||i.val.contractData.val.type!=='scvContractInstance'||i.val.contractData.val.instance.executable.type!=='contractExecutableWasm'||hex(i.val.contractData.val.instance.executable.wasmHash.toXdrObject())!==REVIEWED_INBOUND_WASM)throw Error('Wrong R4 deployed instance.');}
 const pool=await verifyPool(server);ledgerSpan([entries.latestLedger,pool]);return {min:entries.latestLedger,max:pool};
}
async function readCall(server:rpc.Server,source:string,target:string,method:string,args:xdr.ScVal[]){
 const tx=new TransactionBuilder(await server.getAccount(source),{fee:'100',networkPassphrase:Networks.TESTNET}).addOperation(Operation.invokeHostFunction({func:xdr.HostFunction.hostFunctionTypeInvokeContract(new xdr.InvokeContractArgs({contractAddress:Address.fromString(target).toScAddress(),functionName:method,args}))})).setTimeout(30).build();
 const s=await server.simulateTransaction(tx);if(!rpc.Api.isSimulationSuccess(s)||!s.result||('restorePreamble'in s&&s.restorePreamble))throw Error('Read '+method+' unavailable. No implicit restore.');return {value:scValToNative(s.result.retval),raw:s.result.retval,ledger:s.latestLedger};
}
export async function readR4(server:rpc.Server,vault:string,owner:string,deposit?:string):Promise<InboundState>{
 rejectHistoricalActor(owner);if(deposit)rejectHistoricalActor(deposit);const open=await verifyCode(server,vault),ledgers=[open.min,open.max];
 async function get(method:string){const r=await readCall(server,owner,vault,method,inboundSpec.funcArgsToScVals(method,{}));ledgers.push(r.ledger);return inboundSpec.funcResToNative(method,r.raw);}
 if(await get('get_owner')!==owner||await get('get_asset')!==TEST_TOKEN||await get('get_pool')!==POOL)throw Error('R4 owner, asset or pool mismatch.');
 const rawRule=await get('get_rule'),rule=rawRule==null?null:cleanRule(rawRule,vault);
 const rawAuto=await get('get_auto');let auto=rawAuto==null?null:rawAuto as AutoState;
 if(auto){if(typeof auto.enabled!=='boolean'||typeof auto.deposit!=='string'||typeof auto.nonce!=='bigint'||typeof auto.swept!=='bigint'||typeof auto.total_cap!=='bigint'||auto.swept<0n||auto.swept>auto.total_cap)throw Error('Invalid auto route state.');rejectHistoricalActor(classic(auto.deposit,'deposit'));auto={...auto,rule:cleanRule(auto.rule,vault)};}
 let balance=0n,allowance=0n;
 if(deposit){classic(deposit,'deposit');const b=await readCall(server,owner,TEST_TOKEN,'balance',[scAddr(deposit)]),a=await readCall(server,owner,TEST_TOKEN,'allowance',[scAddr(deposit),scAddr(vault)]);ledgers.push(b.ledger,a.ledger);if(typeof b.value!=='bigint'||typeof a.value!=='bigint'||b.value<0n||a.value<0n||b.value>MAX_AMOUNT||a.value>MAX_AMOUNT)throw Error('Invalid SAC state.');balance=b.value;allowance=a.value;}
 const close=await verifyCode(server,vault);ledgers.push(close.min,close.max);const [,ledger]=ledgerSpan(ledgers);
 return {vault,owner,rule,auto,balance,allowance,ledger};
}
export function matchesAuto(s:InboundState,p:AutoPlan){const a=s.auto;return !!a&&a.enabled&&a.deposit===p.deposit&&a.baseline===p.baseline&&a.min_draw===p.minDraw&&a.max_draw===p.maxDraw&&a.total_cap===p.totalCap&&a.expires===p.expires&&a.swept===0n&&sameVaultRule(a.rule,p.rule)&&sameVaultRule(s.rule,p.rule)&&s.allowance===p.totalCap&&s.ledger<=p.expires;}
async function checkRelease(server:rpc.Server){requireAdmission();if(!R4_UPLOAD_PROOF)throw Error('Actual R4 upload proof not admitted.');const p=R4_UPLOAD_PROOF;verifyCodeProofShape(p);const r=await checkReceipt(p.uploadHash,server);if(r.status!=='SUCCESS'||r.ledger!==p.uploadLedger||!r.envelopeXdr)throw Error('Reviewed R4 upload receipt unavailable.');const t=TransactionBuilder.fromXDR(r.envelopeXdr.toXDR('base64'),Networks.TESTNET);if(!(t instanceof Transaction)||t.operations.length!==1||t.operations[0].type!=='invokeHostFunction'||t.operations[0].func.type!=='hostFunctionTypeUploadContractWasm'||hex(hash(t.operations[0].func.wasm))!==REVIEWED_INBOUND_WASM)throw Error('R4 upload body mismatch.');await verifyCode(server);}
function successful(s:rpc.Api.SimulateTransactionResponse):GoodSimulation{if(!rpc.Api.isSimulationSuccess(s)||!s.result||('restorePreamble'in s&&s.restorePreamble))throw Error('Unsigned simulation refused or requires restoration.');return s as GoodSimulation;}
export class R4Chain{
 constructor(readonly server=new rpc.Server(RPC)){}
 async read(v:string,o:string,d?:string){await checkRelease(this.server);return readR4(this.server,v,o,d);}
 async prepare(input:Input):Promise<PreparedAction|DualDraft>{
 await checkRelease(this.server);
 const {phase,owner,vault,deposit,rule,plan,actor,salt}=input;
 let raw:Transaction;let state:InboundState|null=null;
 if(phase==='deploy'){const built=createR4Deploy(await this.server.getAccount(owner),owner,salt!);if(built.vault!==vault)throw Error('Predicted vault mismatch.');raw=built.tx;}
 else{
  state=await this.read(vault,owner,deposit);
  if(phase==='rule'){if(!rule)throw Error('Missing rule.');raw=buildR4Rule(await this.server.getAccount(owner),owner,vault,rule);}
  else{
    if(!plan||!deposit)throw Error('Missing exact deposit plan.');const p=cleanAutoPlan(plan);
    if(p.vault!==vault||p.owner!==owner||p.deposit!==deposit)throw Error('Plan identity mismatch.');
    if(phase==='approve'||phase==='configure'){if(!sameVaultRule(state.rule,p.rule)||state.balance!==p.baseline||state.auto?.enabled||state.ledger>=p.expires)throw Error('Rule, baseline, expiry or active route changed.');}
    if(phase==='approve'){if(state.allowance!==0n)throw Error('Revoke the existing allowance before granting a new cap.');raw=buildAllowance(await this.server.getAccount(deposit),p);}
    else if(phase==='configure'){if(state.allowance!==p.totalCap)throw Error('Exact allowance not confirmed.');raw=buildConfigure(await this.server.getAccount(owner),p);}
    else if(phase==='stop'){raw=buildStop(await this.server.getAccount(actor!),p,actor!);}
    else {raw=buildAllowance(await this.server.getAccount(deposit),p,true,state.ledger);}
  }
 }
 const before=state;const validate=async()=>{await checkRelease(this.server);if(!before)return;const now=await this.read(vault,owner,deposit);if(plan&&(phase==='configure'||phase==='approve')&&now.ledger>=plan.expires)throw Error('Route expiry passed.');if(!sameVaultRule(now.rule,before.rule)||now.balance!==before.balance||now.allowance!==before.allowance||now.auto?.nonce!==before.auto?.nonce||now.auto?.enabled!==before.auto?.enabled)throw Error('State changed after review. Recheck.');};
 const sim=successful(await this.server.simulateTransaction(raw));
 if(phase==='deploy'&&scValToNative(sim.result.retval)!==vault)throw Error('Constructor returned another vault.');
 const fmt=(n:bigint)=>formatAmount(n).replace(/0+$/,'').replace(/\\.$/,'');const terms=phase==='deploy'?'Create your own R4 vault. Owner '+owner+'. Predicted vault '+vault+'.':phase==='rule'?'Save rule: '+(10000-rule!.savings_bps-rule!.cashout_bps)/100+'% spendable to '+owner+', '+rule!.savings_bps/100+'% to '+(rule!.savings.tag==='Blend'?'Blend':rule!.savings.values[0])+', '+rule!.cashout_bps/100+'% to '+rule!.cashout+'.':phase==='approve'?'Deposit wallet '+deposit+' grants '+fmt(plan!.totalCap)+' test USDC to your vault '+vault+' until ledger '+plan!.expires+'.':phase==='configure'?'Set incoming rule for '+deposit+'. Starting protected balance '+fmt(plan!.baseline)+' test USDC; min '+fmt(plan!.minDraw)+', max '+fmt(plan!.maxDraw)+', total cap '+fmt(plan!.totalCap)+', expiry ledger '+plan!.expires+'. Owner '+owner+' and deposit wallet authorize setup once.':phase==='stop'?'Stop incoming route on '+vault+' using '+raw.source+'. Revoke remaining allowance separately.':'Revoke remaining deposit allowance from '+deposit+' to vault '+vault+' (exact zero).';const summary=terms+' Maximum simulated fee '+fmt(100n+BigInt(sim.minResourceFee))+' test XLM.';
 if(phase==='configure'){const auth=checkConfigureAuth(raw,sim.result.auth,deposit!);const expiryLedger=Math.min(sim.latestLedger+20,plan!.expires);if(expiryLedger<=sim.latestLedger)throw Error('Deposit auth expires too soon.');return Object.freeze({phase:'configure',actor:owner,vault,deposit:deposit!,raw,sim,depositEntry:auth.toXDR('base64'),expiryLedger,summary,validate});}
 checkSingleAuth(raw,sim.result.auth,vault);const assembled=rpc.assembleTransaction(raw,sim).build();return exactAction(raw,assembled,input,summary,validate);
 }
 async finishDual(d:DualDraft,signed:xdr.SorobanAuthorizationEntry,input:Input){await d.validate();const raw=attachConfigureAuth(d,signed),s=successful(await this.server.simulateTransaction(raw));if(s.latestLedger>=d.expiryLedger)throw Error('Deposit auth expired.');const assembled=rpc.assembleTransaction(raw,s).build();const validate=async()=>{await d.validate();const current=await this.server.getLatestLedger();if(current.sequence>=d.expiryLedger)throw Error('Deposit authorization expired. Reprepare.');};return exactAction(raw,assembled,input,d.summary+' Final maximum fee '+formatAmount(BigInt(assembled.fee))+' test XLM',validate);}
}
