import {Address,Networks,TransactionBuilder,Contract,hash,rpc,xdr} from '@stellar/stellar-sdk';
import {classic,vaultAddress,vaultSpec,VAULT_WASM,verifyVaultIdentity,cleanRule,sameVaultRule,ledgerSpan,buildVaultCall,assembleReview,type VaultRule} from './vault.ts';
import {RPC} from './split.ts';
/** R2 reviewed source Key::Rule is a persistent #[contracttype] no-payload enum variant. */
export const RULE_KEY_XDR=xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Rule')]).toXDR('base64');
export const MAINTENANCE_ADMISSION=false; // Future R3 live renewal proof required independently.
export const REVIEWED_R3_TARGET_LEDGERS=120960;
export const REVIEWED_R3_THRESHOLD_LEDGERS=60480;
const hex=(a:Uint8Array)=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');
const hashBytes=Uint8Array.from(VAULT_WASM.match(/../g)!.map(x=>parseInt(x,16)));
export function healthKeys(vault:string){
 const address=Address.fromString(vaultAddress(vault)).toScAddress();
 return [
  xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({contract:address,key:xdr.ScVal.scvLedgerKeyContractInstance(),durability:xdr.ContractDataDurability.persistent})),
  xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({hash:hashBytes})),
  xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({contract:address,key:xdr.ScVal.fromXDR(RULE_KEY_XDR,'base64'),durability:xdr.ContractDataDurability.persistent})),
 ];
}
export type VaultHealth={vault:string;owner:string;rule:VaultRule;ledger:number;minLedger:number;closeTime:number;instanceLiveUntil:number;codeLiveUntil:number;ruleLiveUntil:number;minRemaining:number;estimatedDays:number;maintenanceDue:boolean};
type Entry=Awaited<ReturnType<rpc.Server['getLedgerEntries']>>['entries'][number];
function ttl(e:Entry|undefined,label:string){
 if(!e)throw Error(label+' not live or unavailable (could require restoration). No automatic restore or replacement.');
 const t=e.liveUntilLedgerSeq;
 if(t===undefined||!Number.isSafeInteger(t)||t<=0)throw Error(label+' TTL not supplied by RPC. Maintenance unavailable.');
 return t;
}
const entryKey=(e:Entry)=>e.key?.toXDR('base64');
async function snapshot(server:rpc.Server,vault:string){
 const keys=healthKeys(vault);
 const r=await server.getLedgerEntries(...keys);
 const entries=keys.map(k=>r.entries.find(e=>entryKey(e)===k.toXDR('base64')));
 if(r.entries.length!==3||new Set(r.entries.map(entryKey)).size!==3) {
  // Missing rule is ambiguous: never-set, cleared or archived. Do not assume a new rule.
  for(let i=0;i<3;i++)ttl(entries[i],['Vault instance','Reviewed code','Persistent saved rule'][i]);
  throw Error('Unexpected TTL ledger-entry set.');
 }
 const [i,c,k]=entries;
 const instanceTTL=ttl(i,'Vault instance'),codeTTL=ttl(c,'Reviewed code'),ruleTTL=ttl(k,'Persistent saved rule');
 if(!i||!c||!k)throw Error('Health entries unavailable.');
 const iv=i.val,cv=c.val,kv=k.val;
 if(iv.type!=='contractData'||Address.fromScAddress(iv.contractData.contract).toString()!==vault||iv.contractData.val.type!=='scvContractInstance'||iv.contractData.val.instance.executable.type!=='contractExecutableWasm'||hex(iv.contractData.val.instance.executable.wasmHash.toXdrObject())!==VAULT_WASM)throw Error('Vault instance code identity changed.');
 if(cv.type!=='contractCode'||hex(cv.contractCode.hash.toXdrObject())!==VAULT_WASM||hex(hash(cv.contractCode.code))!==VAULT_WASM)throw Error('Reviewed code bytes identity changed.');
 if(kv.type!=='contractData'||Address.fromScAddress(kv.contractData.contract).toString()!==vault||kv.contractData.key.toXDR('base64')!==RULE_KEY_XDR||kv.contractData.durability.name!=='persistent')throw Error('Persistent rule identity changed.');
 const rule=cleanRule(vaultSpec.funcResToNative('get_rule',kv.contractData.val),vault);
 return {ledger:r.latestLedger,instanceTTL,codeTTL,ruleTTL,rule};
}
/** Observe exact code, instance, and separate persistent rule TTL; never restore. */
export async function readVaultHealth(vault:string,source:string,expectedOwner?:string,server=new rpc.Server(RPC)):Promise<VaultHealth>{
 vaultAddress(vault);classic(source,'read source');
 if((await server.getNetwork()).passphrase!==Networks.TESTNET)throw Error('Refusing non-testnet health read.');
 const start=await snapshot(server,vault);
 const identity=await verifyVaultIdentity(server,vault,source,expectedOwner);
 const tx=new TransactionBuilder(await server.getAccount(source),{fee:'100',networkPassphrase:Networks.TESTNET}).addOperation(new Contract(vault).call('get_rule')).setTimeout(30).build();
 const sim=await server.simulateTransaction(tx);
 if(!rpc.Api.isSimulationSuccess(sim)||!sim.result||'restorePreamble' in sim&&sim.restorePreamble)throw Error('Rule read requires restoration or failed. No automatic restore.');
 const rule=cleanRule(vaultSpec.funcResToNative('get_rule',sim.result.retval),vault);
 const end=await snapshot(server,vault),latest=await server.getLatestLedger();
 const [minLedger,ledger]=ledgerSpan([start.ledger,identity.minLedger,identity.ledger,sim.latestLedger,end.ledger,latest.sequence]);
 if(!/^\d{1,12}$/.test(latest.closeTime))throw Error('Ledger close time unavailable.');
 const closeTime=Number(latest.closeTime),now=Math.floor(Date.now()/1000);
 if(!Number.isSafeInteger(closeTime)||closeTime>now+15||now-closeTime>120)throw Error('Ledger close time stale or future.');
 if(!sameVaultRule(start.rule,rule)||!sameVaultRule(end.rule,rule))throw Error('Stored saved rule changed during health read.');
 if(start.instanceTTL!==end.instanceTTL||start.codeTTL!==end.codeTTL||start.ruleTTL!==end.ruleTTL)throw Error('TTL changed during read; recheck.');
 const minRemaining=Math.min(end.instanceTTL,end.codeTTL,end.ruleTTL)-ledger;
 if(minRemaining<=0)throw Error('TTL expired or too close to current ledger; maintenance unavailable without verified restoration.');
 return {vault,owner:identity.owner,rule,ledger,minLedger,closeTime,instanceLiveUntil:end.instanceTTL,codeLiveUntil:end.codeTTL,ruleLiveUntil:end.ruleTTL,minRemaining,estimatedDays:minRemaining*5/86400,maintenanceDue:minRemaining<=REVIEWED_R3_THRESHOLD_LEDGERS};
}
/** No authorization/restore: prepare exact unsigned owner-maintain invocation only. */
export async function prepareMaintenance(vault:string,owner:string,shown:VaultHealth,server=new rpc.Server(RPC)){
 if(shown.vault!==vault||shown.owner!==classic(owner,'worker owner'))throw Error('Health snapshot does not match exact owner/vault.');
 const h=await readVaultHealth(vault,owner,owner,server);
 if(!sameVaultRule(h.rule,shown.rule)||!sameTTL(h,shown))throw Error('Saved rule or absolute TTL changed; recheck health.');if(!h.maintenanceDue)throw Error('Maintenance not due; no renewal prepared.');
 const tx=buildVaultCall(await server.getAccount(owner),vault,'maintain',{});
 const sim=await server.simulateTransaction(tx);
 if(!rpc.Api.isSimulationSuccess(sim)||'restorePreamble' in sim&&sim.restorePreamble)throw Error('Maintenance simulation needs restoration or failed. No transaction sent.');
 const last=await readVaultHealth(vault,owner,owner,server);ledgerSpan([h.minLedger,h.ledger,sim.latestLedger,last.minLedger,last.ledger]);
 if(!sameVaultRule(last.rule,h.rule)||!sameTTL(last,h)||!last.maintenanceDue)throw Error('Saved rule or absolute TTL changed; recheck health.');
 return {vault,owner,health:h,ledger:sim.latestLedger,...assembleReview(tx,sim),validate:async()=>{const fresh=await readVaultHealth(vault,owner,owner,server);if(!sameVaultRule(fresh.rule,h.rule)||!sameTTL(fresh,h)||!fresh.maintenanceDue)throw Error('Saved rule or absolute TTL changed; recheck health.');}};
}


function sameTTL(a:VaultHealth,b:VaultHealth){return a.instanceLiveUntil===b.instanceLiveUntil&&a.codeLiveUntil===b.codeLiveUntil&&a.ruleLiveUntil===b.ruleLiveUntil&&a.maintenanceDue===b.maintenanceDue;}
