import {openSync,closeSync,fsyncSync,readFileSync,writeSync,unlinkSync,realpathSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {runOnce} from '../keeper-oneshot/oneshot.mjs';
import {WASM} from '../keeper-oneshot/keeper-core.mjs';
const OUT={mode:'DRY_RUN_ONLY',submissions:0};
const err=e=>String(e?.message??e);
const hex=/^[a-f0-9]{64}$/;
function lastJournal(path,pin){
 const raw=readFileSync(path,'utf8');if(raw&&!raw.endsWith('\n'))throw Error('partial journal record; stop');
 let active=null,last=null;for(const line of raw.split('\n').filter(Boolean)){
 const r=JSON.parse(line);if(r.vault!==pin.vault||r.keeper!==pin.keeper||r.wasm!==WASM||!hex.test(r.hash)||!['PENDING','UNKNOWN','SETTLED','FAILED'].includes(r.status))throw Error('invalid journal record or identity');
 if(['PENDING','UNKNOWN'].includes(r.status)){if(active&&active.hash!==r.hash)throw Error('multiple unresolved journal hashes');active=r;}
 else{if(!active||active.hash!==r.hash||String(active.nonce)!==String(r.nonce))throw Error('unmatched terminal journal record');active=null;}
 last=r;
 }return {active,last};
}
function classify(reason){
 if(/underfunded|below minimum/i.test(reason))return 'WAITING_FOR_FUNDS';
 if(/mixed\/stale ledger|stale ledger close|ledger close time|same snapshot ledger|timestamp HTTP|timeout|fetch failed|network error|unavailable/i.test(reason))return 'TRANSIENT';
 return 'STOPPED';
}
// This public runner cannot execute. It passes only read+simulate methods, never a signer, sender or reconciler.
export async function supervise({pin,sdk,adapter,journalPath,maxFee,intervalMs=30_000,maxPolls=480,maxConsecutiveErrors=5,signal,emit=()=>{},sleep=(ms,sig)=>delay(ms,undefined,{signal:sig})}){
 let lock,lockPath,polls=0,errors=0,lastKey=null;
 const finish=(status,reason,extra={})=>{const r={...OUT,status,reason,polls,...extra};emit(r);return r};
 try{
  if(!Number.isInteger(intervalMs)||intervalMs<1||intervalMs>300_000||!Number.isInteger(maxPolls)||maxPolls<1||maxPolls>2880||!Number.isInteger(maxConsecutiveErrors)||maxConsecutiveErrors<1||maxConsecutiveErrors>10)throw Error('invalid bounded polling settings');
  if(!pin||pin.wasm!==WASM||!sdk.StrKey.isValidContract(pin.vault)||!sdk.StrKey.isValidEd25519PublicKey(pin.keeper)||!/^[1-9]\d*$/.test(String(maxFee)))throw Error('invalid exact R4 pin or fee cap');
  const path=realpathSync(journalPath);lockPath=path+'.watch.lock';lock=openSync(lockPath,'wx');writeSync(lock,JSON.stringify({mode:'DRY_RUN_ONLY',pid:process.pid,vault:pin.vault,started:new Date().toISOString()}));fsyncSync(lock);
  const readOnly={read:adapter.read.bind(adapter),simulate:adapter.simulate.bind(adapter)};
  emit({...OUT,status:'WATCH_STARTED',vault:pin.vault,intervalMs,maxPolls});
  for(;polls<maxPolls;){
    if(signal?.aborted)return finish('STOPPED','operator stop signal');
    polls++;
    const before=lastJournal(path,pin);
    if(before.active)return finish('PENDING_CUSTODY','unresolved prior hash; no retry or journal change',{hash:before.active.hash});
    if(before.last?.status==='FAILED')return finish('STOPPED','prior verified failure requires independent review',{hash:before.last.hash});
    const result=await runOnce({pin,sdk,adapter:readOnly,journalPath:path,execute:false,maxFee});
    const after=lastJournal(path,pin);if(after.active)return finish('PENDING_CUSTODY','journal changed during read; no retry',{hash:after.active.hash});
    if(after.last?.status==='FAILED')return finish('STOPPED','prior verified failure requires independent review',{hash:after.last.hash});
    if(JSON.stringify(before.last)!==JSON.stringify(after.last))return finish('STOPPED','journal changed during observation; restart after review');
    if(signal?.aborted)return finish('STOPPED','operator stop signal');
    if(result.status==='DRY_RUN'){
     errors=0;const key=JSON.stringify([result.args,result.remainingAfter,result.allocation]);
     if(key!==lastKey){emit({...OUT,status:'ELIGIBLE_DRY_RUN',vault:pin.vault,ledger:result.ledger,args:result.args,allocation:result.allocation,fee:result.fee,simulationHash:result.hash,reason:'simulation only; not queued, signed, activated or submitted'});lastKey=key;}
    }else if(result.status==='DECLINE'){
     const type=classify(result.reason);if(type==='STOPPED')return finish(type,result.reason);
     if(type==='TRANSIENT'){errors++;emit({...OUT,status:'BACKOFF',reason:result.reason,consecutiveErrors:errors});if(errors>=maxConsecutiveErrors)return finish('STOPPED','consecutive transient error budget exhausted');}
     else{errors=0;if(lastKey!=='waiting'){emit({...OUT,status:'WAITING_FOR_FUNDS',reason:result.reason});lastKey='waiting';}}
    }else return finish('STOPPED','unexpected one-shot result; no action');
    if(polls>=maxPolls)break;
    try{await sleep(Math.min(intervalMs*(2**errors),300_000),signal)}catch(e){if(signal?.aborted)return finish('STOPPED','operator stop signal');throw e;}
  }
  return finish('STOPPED','bounded polling session completed');
 }catch(e){return finish('STOPPED',err(e));}finally{if(lock!==undefined){closeSync(lock);try{unlinkSync(lockPath)}catch{}}}
}
