import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {prepare,NETWORK,ASSET,POOL,WASM} from './keeper-core.mjs';
const readJson=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const output=o=>console.log(JSON.stringify(o,(_,v)=>typeof v==='bigint'?String(v):v,2));
const RPC='https://soroban-testnet.stellar.org';
const POOL_HASH='a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e';
export async function readSnapshot(pin,sdk){
 const {Account,Address,Contract,StrKey,TransactionBuilder,scValToNative,rpc,xdr}=sdk;
 for(const k of ['owner','deposit','keeper'])if(!StrKey.isValidEd25519PublicKey(pin[k]))throw Error('invalid G address: '+k);
 if(!StrKey.isValidContract(pin.vault)||pin.wasm!==WASM||[ASSET,POOL].includes(pin.vault))throw Error('exact reviewed R4 identity required');
 const checkDest=v=>StrKey.isValidEd25519PublicKey(v)||StrKey.isValidContract(v);
 if(!checkDest(pin.rule?.cashout)||pin.rule?.savings?.tag==='Wallet'&&!checkDest(pin.rule.savings.values?.[0]))throw Error('invalid destination');
 const server=new rpc.Server(RPC),ledgers=[];
 if((await server.getNetwork()).passphrase!==NETWORK)throw Error('refusing wrong network');
 const start=await server.getLatestLedger();ledgers.push(start.sequence);
 const key=id=>xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({contract:Address.fromString(id).toScAddress(),key:xdr.ScVal.scvLedgerKeyContractInstance(),durability:xdr.ContractDataDurability.persistent}));
 const hex=v=>Buffer.from(v.toXdrObject()).toString('hex');
 async function identity(){const rr=await server.getLedgerEntries(key(pin.vault),key(ASSET),key(POOL));ledgers.push(rr.latestLedger);if(rr.entries.length!==3)throw Error('vault/asset/pool unavailable');const entries=Object.fromEntries(rr.entries.map(e=>{const v=e.val;if(v.type!=='contractData'||v.contractData.val.type!=='scvContractInstance')throw Error('bad instance entry');return [Address.fromScAddress(v.contractData.contract).toString(),v.contractData.val.instance]}));for(const [id,h] of [[pin.vault,WASM],[POOL,POOL_HASH]]){const e=entries[id]?.executable;if(e?.type!=='contractExecutableWasm'||hex(e.wasmHash)!==h)throw Error('unreviewed instance WASM');}const token=entries[ASSET];const m=token?.storage?.find(x=>scValToNative(x.key)==='METADATA');const meta=m?scValToNative(m.val):null;if(token?.executable.type!=='contractExecutableStellarAsset'||meta?.symbol!=='USDC'||meta?.decimal!==7)throw Error('unreviewed SAC identity');}
 await identity();const a=await server.getAccount(pin.keeper);if(a.accountId()!==pin.keeper)throw Error('wrong keeper source account');
 async function read(target,method,args=[]){const tx=new TransactionBuilder(new Account(a.accountId(),a.sequenceNumber()),{fee:'100',networkPassphrase:NETWORK}).addOperation(new Contract(target).call(method,...args)).setTimeout(30).build();const sim=await server.simulateTransaction(tx);if(!rpc.Api.isSimulationSuccess(sim)||!sim.result||sim.restorePreamble||sim.result.auth?.length)throw Error('read simulation failed, auth or restoration required: '+method);ledgers.push(sim.latestLedger);return scValToNative(sim.result.retval);}
 const owner=await read(pin.vault,'get_owner'),asset=await read(pin.vault,'get_asset'),pool=await read(pin.vault,'get_pool');
 const auto=await read(pin.vault,'get_auto'),rule=await read(pin.vault,'get_rule');if(!auto||!rule)throw Error('no auto route/rule');
 const cleanRule=r=>({savings:{tag:r.savings?.[0],...(r.savings?.[0]==='Wallet'?{values:[r.savings[1]]}:{})},savings_bps:r.savings_bps,cashout:r.cashout,cashout_bps:r.cashout_bps});
 if(JSON.stringify(cleanRule(auto.rule))!==JSON.stringify(cleanRule(rule)))throw Error('auto and saved rule differ');
 const addr=v=>Address.fromString(v).toScVal();const balance=await read(ASSET,'balance',[addr(pin.deposit)]),allowance=await read(ASSET,'allowance',[addr(pin.deposit),addr(pin.vault)]);
 await identity();const end=await server.getLatestLedger();ledgers.push(end.sequence);
 const lr=await fetch(RPC,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getHealth'})});if(!lr.ok)throw Error('ledger timestamp HTTP failure');const ld=(await lr.json()).result;if(ld?.status!=='healthy'||ld.latestLedger!==start.sequence)throw Error('cannot corroborate ledger close time');
 const closeAt=Number(ld.latestLedgerCloseTime)*1000;if(!Number.isFinite(closeAt)||closeAt<=0)throw Error('invalid ledger close time');
 return {network:NETWORK,vault:pin.vault,wasm:WASM,owner,asset,pool,deposit:auto.deposit,keeper:pin.keeper,rule:cleanRule(rule),baseline:auto.baseline,minDraw:auto.min_draw,maxDraw:auto.max_draw,totalCap:auto.total_cap,expires:auto.expires,nonce:auto.nonce,enabled:auto.enabled,balance,allowance,remaining:BigInt(auto.total_cap)-BigInt(auto.swept),ledgers,closeAt,readAt:Date.now()};
}
export function makeReadAdapter(sdk){
 const {Address,Contract,TransactionBuilder,nativeToScVal,scValToNative,rpc}=sdk;
 const server=new rpc.Server(RPC);
 return {read:pin=>readSnapshot(pin,sdk),simulate:async(pin,plan)=>{
  if((await server.getNetwork()).passphrase!==NETWORK)throw Error('wrong network');
  const source=await server.getAccount(pin.keeper);if(source.accountId()!==pin.keeper)throw Error('wrong source');
  const args=[nativeToScVal(BigInt(plan.args[0]),{type:'u64'}),nativeToScVal(BigInt(plan.args[1]),{type:'i128'}),nativeToScVal(BigInt(plan.args[2]),{type:'i128'})];
  const tx=new TransactionBuilder(source,{fee:'100',networkPassphrase:NETWORK}).addOperation(new Contract(pin.vault).call('sweep_auto',...args)).setTimeout(90).build();
  const sim=await server.simulateTransaction(tx);if(!rpc.Api.isSimulationSuccess(sim)||!sim.result||sim.restorePreamble||sim.result.auth?.length)throw Error('sweep simulation refused/auth/restore');
  const r=scValToNative(sim.result.retval);const sr=r.split.rule;const rule={savings:{tag:sr.savings[0],...(sr.savings[0]==='Wallet'?{values:[sr.savings[1]]}:{})},savings_bps:sr.savings_bps,cashout:sr.cashout,cashout_bps:sr.cashout_bps};
  return {status:'SUCCESS',ledger:sim.latestLedger,receipt:{...r,split:{...r.split,rule}},unsignedXdr:rpc.assembleTransaction(tx,sim).build().toXDR()};
 }};
}
