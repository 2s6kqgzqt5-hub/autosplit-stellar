import {Address,Contract,Networks,StrKey,TransactionBuilder,contract,rpc,scValToNative,xdr} from '@stellar/stellar-sdk';
import {MAX_AMOUNT,RPC,TEST_TOKEN,calculate,checkedBps,formatAmount,parseAmount} from './split.ts';
import {POOL,verifyPool,blendWithdrawalMargin} from './blend.ts';
import frozen from './vault-spec.json' with {type:'json'};
import blendFrozen from './blend-spec.json' with {type:'json'};
export const VAULT_WASM='96a8359348689b21754c5221b0612b7d55c140ca846bdcb5172dfe67b9422132';
if(frozen.wasmSha256!==VAULT_WASM)throw Error('Unreviewed ABI.');
export const VAULT_LIVE_ADMISSION=false; // A separate actual approved testnet acceptance is required; no URL/input override.
export const vaultSpec=new contract.Spec(frozen.entries);
const blendSpec=new contract.Spec(blendFrozen.entries);
const RATE_SCALE=1_000_000_000_000n;
export type VaultRule={savings:{tag:'Blend'}|{tag:'Wallet';values:[string]};savings_bps:number;cashout:string;cashout_bps:number};
export type VaultReceipt={spendable:bigint;savings:bigint;cashout:bigint;rule:VaultRule};
export type VaultIdentity={vault:string;owner:string;asset:string;pool:string;ledger:number;minLedger:number};
export type VaultRead={identity:VaultIdentity;rule:VaultRule|null;bTokens:bigint;underlying:bigint;idle:bigint;rate:bigint;rateTimestamp:bigint;ledgerRange:[number,number];ledgerCloseTime:bigint;rateAgeSeconds:bigint};
export type VaultAction='set_rule'|'clear_rule'|'pay_checked'|'withdraw'|'sweep_idle'|'maintain';
export type VaultRequest=Readonly<{vault:string;owner:string;amount:string|null}>;
const validAddress=(s:string)=>StrKey.isValidEd25519PublicKey(s)||StrKey.isValidContract(s);
export function classic(s:string,label:string){if(!/^G[A-Z2-7]{55}$/.test(s)||!StrKey.isValidEd25519PublicKey(s))throw Error('Enter a valid classic '+label+' testnet address.');return s;}
export function vaultAddress(s:string){if(!/^C[A-Z2-7]{55}$/.test(s)||!StrKey.isValidContract(s)||s===POOL||s===TEST_TOKEN)throw Error('Enter the deployed reviewed PayVault contract C-address, not a pool or asset.');return s;}
export function cleanRule(raw:unknown,vault:string):VaultRule{
 const r=raw as VaultRule;
 if(!r||!r.savings||!validAddress(r.cashout)||[vault,POOL,TEST_TOKEN].includes(r.cashout))throw Error('Invalid cash-out destination.');
 checkedBps(r.savings_bps,r.cashout_bps);
 let savings:VaultRule['savings'];
 if(r.savings.tag==='Blend')savings={tag:'Blend'};
 else if(r.savings.tag==='Wallet'&&r.savings.values?.length===1&&validAddress(r.savings.values[0])&&![vault,POOL,TEST_TOKEN].includes(r.savings.values[0]))savings={tag:'Wallet',values:[r.savings.values[0]]};
 else throw Error('Invalid savings destination.');
 return {savings,savings_bps:r.savings_bps,cashout:r.cashout,cashout_bps:r.cashout_bps};
}
export function sameVaultRule(a:VaultRule|null,b:VaultRule|null){
 if(a===null||b===null)return a===b;
 return a.cashout===b.cashout&&a.cashout_bps===b.cashout_bps&&a.savings_bps===b.savings_bps&&a.savings.tag===b.savings.tag&&(a.savings.tag==='Blend'||(b.savings.tag==='Wallet'&&a.savings.values[0]===b.savings.values[0]));
}
const amountValid=(n:bigint)=>{if(n<=0n||n>MAX_AMOUNT)throw Error('Invalid positive test amount.');return n;};
export function expectedVaultReceipt(amount:bigint,rule:VaultRule){return {...calculate(amount,rule.savings_bps,rule.cashout_bps),rule};}
function validReceipt(raw:unknown,expected:VaultReceipt,vault:string):VaultReceipt{
 const r=raw as VaultReceipt;
 const rule=cleanRule(r?.rule,vault);
 if(!sameVaultRule(rule,expected.rule)||r.spendable!==expected.spendable||r.savings!==expected.savings||r.cashout!==expected.cashout)throw Error('Vault simulation receipt does not match the saved rule and exact expected allocation.');
 return {...r,rule};
}
function unwrap(value:unknown):unknown{
 const r=value as {isOk?:()=>boolean;unwrap?:()=>unknown};
 if(!r||typeof r.isOk!=='function'||typeof r.unwrap!=='function'||!r.isOk())throw Error('Vault contract returned an error.');
 return r.unwrap();
}
export function buildVaultCall(account:Awaited<ReturnType<rpc.Server['getAccount']>>,vault:string,action:VaultAction,args:Record<string,unknown>){
 vaultAddress(vault);const c=new Contract(vault);
 return new TransactionBuilder(account,{fee:'100',networkPassphrase:Networks.TESTNET}).addOperation(c.call(action,...vaultSpec.funcArgsToScVals(action,args))).setTimeout(90).build();
}
function readCall(account:Awaited<ReturnType<rpc.Server['getAccount']>>,target:string,method:string,args:xdr.ScVal[]){
 return new TransactionBuilder(account,{fee:'100',networkPassphrase:Networks.TESTNET}).addOperation(new Contract(target).call(method,...args)).setTimeout(30).build();
}
const hashHex=(a:Uint8Array)=>Array.from(a,n=>n.toString(16).padStart(2,'0')).join('');
export async function verifyVaultCode(server:rpc.Server,vault:string){
 vaultAddress(vault);
 if((await server.getNetwork()).passphrase!==Networks.TESTNET)throw Error('Refusing non-testnet RPC.');
 const key=xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({contract:Address.fromString(vault).toScAddress(),key:xdr.ScVal.scvLedgerKeyContractInstance(),durability:xdr.ContractDataDurability.persistent}));
 const r=await server.getLedgerEntries(key);
 if(r.entries.length!==1)throw Error('Vault not deployed or unavailable; R3 code is uploaded, no live instance admission.');
 const v=r.entries[0].val;
 if(v.type!=='contractData'||Address.fromScAddress(v.contractData.contract).toString()!==vault||v.contractData.val.type!=='scvContractInstance')throw Error('Vault ledger entry identity invalid.');
 const e=v.contractData.val.instance.executable;
 if(e.type!=='contractExecutableWasm'||hashHex(e.wasmHash.toXdrObject())!==VAULT_WASM)throw Error('Vault WASM is not the exact reviewed R3 artifact.');
 const poolLedger=await verifyPool(server);ledgerSpan([r.latestLedger,poolLedger]);return {min:r.latestLedger,max:poolLedger};
}
async function getRead(server:rpc.Server,source:string,target:string,method:string,args:xdr.ScVal[]){
 const res=await server.simulateTransaction(readCall(await server.getAccount(source),target,method,args));
 if(!rpc.Api.isSimulationSuccess(res)||!res.result||('restorePreamble' in res&&res.restorePreamble))throw Error('Read-only '+method+' failed or needs restoration; no action sent.');
 return {val:res.result.retval,ledger:res.latestLedger};
}
async function vaultGet(server:rpc.Server,source:string,vault:string,method:string,args:Record<string,unknown>={}){
 const r=await getRead(server,source,vault,method,vaultSpec.funcArgsToScVals(method,args));
 return {value:vaultSpec.funcResToNative(method,r.val),ledger:r.ledger};
}
export async function verifyVaultIdentity(server:rpc.Server,vault:string,source:string,expectedOwner?:string):Promise<VaultIdentity>{
 classic(source,'read source');const opening=await verifyVaultCode(server,vault);
 const owner=await vaultGet(server,source,vault,'get_owner'),asset=await vaultGet(server,source,vault,'get_asset'),pool=await vaultGet(server,source,vault,'get_pool');
 if(typeof owner.value!=='string'||!validAddress(owner.value)||asset.value!==TEST_TOKEN||pool.value!==POOL||[vault,POOL,TEST_TOKEN].includes(owner.value))throw Error('Vault owner, pool or asset identity invalid.');
 if(expectedOwner!==undefined&&owner.value!==expectedOwner)throw Error('Vault owner no longer matches requested payment link.');
 const closing=await verifyVaultCode(server,vault);
 const [minLedger,ledger]=ledgerSpan([opening.min,opening.max,owner.ledger,asset.ledger,pool.ledger,closing.min,closing.max]);
 return {vault,owner:owner.value,asset:TEST_TOKEN,pool:POOL,ledger,minLedger};
}
function pairs(value:unknown):[number,bigint][]{
 const a=value instanceof Map?[...value.entries()]:Array.isArray(value)?value:null;
 if(!a)throw Error('Malformed Blend position map.');
 const seen=new Set<number>();return a.map(v=>{
  if(!Array.isArray(v)||v.length!==2||typeof v[0]!=='number'||!Number.isInteger(v[0])||v[0]<0||v[0]>0xffffffff||typeof v[1]!=='bigint'||v[1]<0n||seen.has(v[0]))throw Error('Malformed Blend position entry.');
  seen.add(v[0]);return [v[0],v[1]];
 });
}
export function positionValuation(positions:unknown,reserve:unknown){
 const p=positions as {supply:unknown;collateral:unknown;liabilities:unknown},r=reserve as {asset:string;config:{index:number;decimals:number};scalar:bigint;data:{b_rate:bigint;last_time:bigint}};
 if(!r||r.asset!==TEST_TOKEN||r.config?.index!==3||r.config.decimals!==7||r.scalar!==10_000_000n||typeof r.data?.b_rate!=='bigint'||r.data.b_rate<=0n||typeof r.data.last_time!=='bigint'||r.data.last_time<=0n)throw Error('Blend reserve identity or rate unverifiable.');
 const supply=pairs(p.supply),collateral=pairs(p.collateral),liabilities=pairs(p.liabilities);
 if(collateral.some(x=>x[1]!==0n)||liabilities.some(x=>x[1]!==0n)||supply.some(x=>x[0]!==3&&x[1]!==0n))throw Error('Unexpected collateral/liability/other reserve positions; do not present this as a clean savings vault.');
 const bTokens=supply.find(x=>x[0]===3)?.[1]??0n;
 const underlying=bTokens*r.data.b_rate/RATE_SCALE;
 if(underlying>MAX_AMOUNT)throw Error('Blend amount outside valid token range.');
 return {bTokens,underlying,rate:r.data.b_rate,rateTimestamp:r.data.last_time};
}
export async function readVault(vault:string,source:string,expectedOwner?:string,server=new rpc.Server(RPC)):Promise<VaultRead>{
 const identity=await verifyVaultIdentity(server,vault,source,expectedOwner);
 const rr=await vaultGet(server,source,vault,'get_rule');
 const rule=rr.value===null?null:cleanRule(rr.value,vault);
 const pos=await getRead(server,source,POOL,'get_positions',blendSpec.funcArgsToScVals('get_positions',{address:vault}));
 const res=await getRead(server,source,POOL,'get_reserve',blendSpec.funcArgsToScVals('get_reserve',{asset:TEST_TOKEN}));
 const v=positionValuation(blendSpec.funcResToNative('get_positions',pos.val),blendSpec.funcResToNative('get_reserve',res.val));
 const bal=await getRead(server,source,TEST_TOKEN,'balance',[Address.fromString(vault).toScVal()]);
 const idle=scValToNative(bal.val);
 if(typeof idle!=='bigint'||idle<0n)throw Error('Unable to verify idle reviewed token balance.');
 const closing=await verifyVaultIdentity(server,vault,source,identity.owner);
 const latest=await server.getLatestLedger(); const freshness=rateFreshness(v.rateTimestamp,latest);
 const [min,max]=ledgerSpan([identity.minLedger,identity.ledger,rr.ledger,pos.ledger,res.ledger,bal.ledger,closing.minLedger,closing.ledger,latest.sequence]);
 return {identity:closing,rule,...v,...freshness,idle,ledgerRange:[min,max]};
}
export async function prepareVaultPayment(vault:string,expectedOwner:string,payer:string,amount:bigint,expectedSnapshot:VaultRule,server=new rpc.Server(RPC)){
 classic(payer,'payer');amountValid(amount);const snapshot=cleanRule(expectedSnapshot,vault);
 const identity=await verifyVaultIdentity(server,vault,payer,expectedOwner);
 if(identity.owner===payer)throw Error('Worker cannot pay their own vault.');
 const r=await vaultGet(server,payer,vault,'get_rule');
 const rule=requireDisplayedRule(snapshot,r.value,vault);
 const expected=expectedVaultReceipt(amount,rule);
 const preview=await vaultGet(server,payer,vault,'preview',{amount});
 validReceipt(unwrap(preview.value),expected,vault);
 const tx=buildVaultCall(await server.getAccount(payer),vault,'pay_checked',{payer,amount,expected:rule});
 const sim=await server.simulateTransaction(tx);
 if(!rpc.Api.isSimulationSuccess(sim)||!sim.result||('restorePreamble' in sim&&sim.restorePreamble))throw Error('Payment simulation refused or needs restoration; no transfer submitted.');
 const receipt=validReceipt(unwrap(vaultSpec.funcResToNative('pay_checked',sim.result.retval)),expected,vault);
 const closing=await verifyVaultIdentity(server,vault,payer,expectedOwner);ledgerSpan([identity.minLedger,identity.ledger,r.ledger,preview.ledger,sim.latestLedger,closing.minLedger,closing.ledger]);
 const validate=async()=>{const opening=await verifyVaultIdentity(server,vault,payer,expectedOwner);const current=await vaultGet(server,payer,vault,'get_rule');const last=await verifyVaultIdentity(server,vault,payer,expectedOwner);ledgerSpan([opening.minLedger,opening.ledger,current.ledger,last.minLedger,last.ledger]);ensureUnexpired(tx.timeBounds?.maxTime);requireDisplayedRule(rule,current.value,vault);};
 return {identity,rule,receipt,ledger:sim.latestLedger,...assembleReview(tx,sim),validate};
}
export async function prepareVaultOwner(vault:string,source:string,action:Exclude<VaultAction,'pay_checked'>,args:Record<string,unknown>,server=new rpc.Server(RPC)){
 classic(source,'owner');const identity=await verifyVaultIdentity(server,vault,source,source);
 if(action==='set_rule')args={r:cleanRule(args.r,vault)};
 else if(action==='withdraw'||action==='sweep_idle'){if(typeof args.amount!=='bigint')throw Error('Enter exact amount.');args={amount:amountValid(args.amount)};}
 else args={};
 const tx=buildVaultCall(await server.getAccount(source),vault,action,args);
 const sim=await server.simulateTransaction(tx);
 if(!rpc.Api.isSimulationSuccess(sim)||('restorePreamble' in sim&&sim.restorePreamble))throw Error('Owner action simulation refused or needs restoration; no transaction sent.');
 const closing=await verifyVaultIdentity(server,vault,source,identity.owner);ledgerSpan([identity.minLedger,identity.ledger,sim.latestLedger,closing.minLedger,closing.ledger]);
 const reviewed=action==='withdraw'?blendWithdrawalMargin(sim):sim;
 return {identity,ledger:sim.latestLedger,...assembleReview(tx,reviewed),validate:async()=>{await verifyVaultIdentity(server,vault,source,identity.owner);ensureUnexpired(tx.timeBounds?.maxTime);}};
}
function compactAmount(v:string){if(v.length>48)throw Error('Amount too long.');return formatAmount(parseAmount(v)).replace(/0+$/,'').replace(/\.$/,'');}
export function parseVaultRequest(search:string):VaultRequest|null{
 if(!search)return null;if(search.length>620)throw Error('Invalid vault request.');
 const q=new URLSearchParams(search);
 if([...q.keys()].some(k=>!['vault','owner','amount'].includes(k))||q.getAll('vault').length!==1||q.getAll('owner').length!==1||q.getAll('amount').length>1)throw Error('Unsupported or duplicate vault link parameters.');
 const vault=vaultAddress(q.get('vault')??''),owner=classic(q.get('owner')??'','worker');
 return Object.freeze({vault,owner,amount:q.has('amount')?compactAmount(q.get('amount')??''):null});
}
export function makeVaultRequest(base:string,vault:string,owner:string,amount:string|null){
 const u=new URL(base);if(u.username||u.password||(u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))))throw Error('Require HTTPS or loopback.');
 u.search='';u.hash='';u.searchParams.set('vault',vaultAddress(vault));u.searchParams.set('owner',classic(owner,'worker'));if(amount!==null)u.searchParams.set('amount',compactAmount(amount));return u.toString();
}

/** The displayed fields are not authority: immutable validated URL request is. */
export function bindVaultRequest(request:VaultRequest|null,vaultInput:string,amountInput:string){
 const v=vaultAddress(vaultInput);
 if(request&&v!==request.vault)throw Error('Payment request contract was changed; reopen the original link.');
 const amount=parseAmount(amountInput);
 if(request?.amount!==null&&request?.amount!==undefined&&amount!==parseAmount(request.amount))throw Error('Payment request amount was changed; reopen the original link.');
 return {vault:request?.vault??v,owner:request?.owner,amount:request?.amount?parseAmount(request.amount):amount};
}
/** Explicit conservative review policy. A fresh ledger is not a fresh stored reserve rate. */
export const MAX_RATE_AGE=86400n;
export function rateFreshness(rateTimestamp:bigint,latest:{sequence:number;closeTime:string},now=Date.now()){
 if(!Number.isSafeInteger(latest.sequence)||latest.sequence<=0||!/^\d{1,12}$/.test(latest.closeTime))throw Error('Latest ledger time unverifiable.');
 const ledgerCloseTime=BigInt(latest.closeTime),clock=BigInt(Math.floor(now/1000));
 if(ledgerCloseTime>clock+15n||clock-ledgerCloseTime>120n)throw Error('Latest ledger timestamp stale or future; no current position estimate.');
 if(rateTimestamp<=0n||rateTimestamp>ledgerCloseTime)throw Error('Reserve rate timestamp invalid or future.');
 const rateAgeSeconds=ledgerCloseTime-rateTimestamp;
 if(rateAgeSeconds>MAX_RATE_AGE)throw Error('Stored Blend rate exceeds 24h freshness policy; no current value shown.');
 return {ledgerCloseTime,rateAgeSeconds};
}
export function ruleDescription(rule:VaultRule|null){
 if(!rule)return 'No saved rule';
 const savings=rule.savings.tag==='Blend'?'Vault-owned Blend supply':'Personal wallet '+rule.savings.values[0];
 return savings+' '+rule.savings_bps/100+'% / cash-out '+rule.cashout_bps/100+'% to '+rule.cashout;
}
export function assembleReview(tx:ReturnType<typeof buildVaultCall>,sim:rpc.Api.SimulateTransactionSuccessResponse){
 if('restorePreamble' in sim&&sim.restorePreamble)throw Error('Restoration required; unsigned action preparation refused.');
 const prepared=rpc.assembleTransaction(tx,sim).build();
 const inclusionFee=BigInt(tx.fee),maximumFee=BigInt(prepared.fee),resourceFee=BigInt(sim.minResourceFee);
 if(inclusionFee<0n||resourceFee<0n||maximumFee!==inclusionFee+resourceFee)throw Error('Prepared fee mismatch; no review shown.');
 const expiresAt=ensureUnexpired(prepared.timeBounds?.maxTime);return {xdr:prepared.toXDR(),inclusionFee,resourceFee,maximumFee,expiresAt};
}

export function ledgerSpan(values:number[]):[number,number]{
 if(!values.length||values.some((v,i)=>!Number.isSafeInteger(v)||v<=0||(i>0&&v<values[i-1]))||values[values.length-1]-values[0]>4)throw Error('Identity or position reads span mixed/stale ledgers. Recheck.');
 return [values[0],values[values.length-1]];
}
export function ensureUnexpired(value:string|undefined,now=Date.now()){
 if(!value||!/^\d{1,12}$/.test(value))throw Error('Transaction expiry is missing.');
 const seconds=Number(value);
 if(seconds*1000<=now||seconds*1000-now>100_000)throw Error('Unsigned transaction expiry invalid; simulate again.');
 return seconds;
}

export class VaultRuleChanged extends Error {
 constructor(){super('Saved vault rule changed since it was displayed. Read the current rule again before preparing payment.');this.name='VaultRuleChanged';}
}
/** The payer reviews precisely the same canonical rule that is bound to the unsigned envelope. */
export function requireDisplayedRule(expected:VaultRule,actual:unknown,vault:string):VaultRule{
 if(actual===null)throw new VaultRuleChanged();
 const rule=cleanRule(actual,vault);
 if(!sameVaultRule(expected,rule))throw new VaultRuleChanged();
 return rule;
}


