import {openSync,closeSync,fsyncSync,readFileSync,writeSync,unlinkSync} from 'node:fs';
import {prepare,NETWORK,WASM,canonicalRule} from './keeper-core.mjs';
const json=o=>JSON.stringify(o,(_,v)=>typeof v==='bigint'?String(v):v);
const halt=reason=>({status:'DECLINE',reason});
function append(path,record){const fd=openSync(path,'a');try{const b=Buffer.from(json(record)+'\n');let i=0;while(i<b.length)i+=writeSync(fd,b,i,b.length-i);fsyncSync(fd);}finally{closeSync(fd)}}
function journal(path,pin){const s=readFileSync(path,'utf8');if(s&&!s.endsWith('\n'))throw Error('journal partial tail');const entries=s.split('\n').filter(Boolean).map(JSON.parse);for(const rec of entries)if(rec.vault!==pin.vault||rec.keeper!==pin.keeper||rec.wasm!==WASM)throw Error('journal identity mismatch');return entries.at(-1)??null;}
const hash=tx=>Buffer.from(tx.hash()).toString('hex');
function envelope(sdk,xdr,pin,plan,maxFee,signed=false){
 const tx=sdk.TransactionBuilder.fromXDR(xdr,NETWORK);if(!(tx instanceof sdk.Transaction)||tx.source!==pin.keeper||tx.operations.length!==1||!/^\d+$/.test(tx.fee)||BigInt(tx.fee)<=0n||BigInt(tx.fee)>BigInt(maxFee))throw Error('wrong source, count, envelope type or fee cap');
 const op=tx.operations[0],f=op.func?.invokeContract;if(op.type!=='invokeHostFunction'||op.source&&op.source!==pin.keeper||!f||sdk.Address.fromScAddress(f.contractAddress).toString()!==pin.vault||Buffer.from(f.functionName.bytes).toString()!=='sweep_auto'||op.auth?.length!==0)throw Error('unexpected target, method or external auth');
 if(f.args.map(a=>a.type).join(',')!=='scvU64,scvI128,scvI128'||json(f.args.map(a=>String(sdk.scValToNative(a))))!==json(plan.args))throw Error('sweep args changed');
 const end=Number(tx.timeBounds?.maxTime);if(!Number.isFinite(end)||end<=Math.floor(Date.now()/1000)||end>Math.floor(Date.now()/1000)+180)throw Error('missing/stale/excessive time bounds');
 if(signed){if(tx.signatures.length!==1||!sdk.Keypair.fromPublicKey(pin.keeper).verify(tx.hash(),tx.signatures[0].signature))throw Error('only verified keeper signature permitted');}else if(tx.signatures.length!==0)throw Error('simulation envelope already signed');
 return tx;
}
function receipt(r,plan,pin){if(!r||String(r.nonce)!==plan.args[0]||r.deposit!==pin.deposit||json(canonicalRule(r.split?.rule))!==json(canonicalRule(pin.rule))||String(r.amount)!==plan.args[2]||String(r.remaining)!==plan.remainingAfter||['spendable','savings','cashout'].some(k=>String(r.split?.[k])!==plan.allocation[k]))throw Error('simulation/receipt allocation or nonce mismatch');}
export async function runOnce({pin,sdk,adapter,journalPath,execute=false,maxFee}){
 let lock;
 try{
  if(!pin||pin.wasm!==WASM||!sdk.StrKey.isValidContract(pin.vault)||!sdk.StrKey.isValidEd25519PublicKey(pin.keeper)||!/^\d+$/.test(String(maxFee))||BigInt(maxFee)<=0n)throw Error('invalid reviewed pin or fee budget');
  // Live mode is only deliberately injected by the separate, pre-authorized test harness.
  if(execute!==false&&execute!=='AUTHORIZED_DISPOSABLE_TESTNET')throw Error('unknown execute mode');
  if(execute){lock=openSync(journalPath+'.lock','wx');fsyncSync(lock);}
  const previous=journal(journalPath,pin);const base={vault:pin.vault,keeper:pin.keeper,wasm:WASM};
  if(previous&&['PENDING','UNKNOWN'].includes(previous.status)){
   if(!execute)return halt('pending outcome; dry-run never reconciles journal');
   let tr;try{tr=await adapter.reconcile(previous.hash)}catch{return {status:'UNKNOWN',hash:previous.hash}};
   if(!tr||tr.txHash!==previous.hash||!['SUCCESS','FAILED'].includes(tr.status)||!tr.envelopeXdr)return {status:'UNKNOWN',hash:previous.hash};
   const tx=sdk.TransactionBuilder.fromXDR(tr.envelopeXdr,NETWORK);if(hash(tx)!==previous.hash)return {status:'UNKNOWN',hash:previous.hash};
   if(tr.status==='SUCCESS'){try{receipt(tr.receipt,previous.plan,pin);const post=await adapter.read(pin);const a=previous.plan.args;if(post.vault!==pin.vault||post.wasm!==WASM||post.owner!==pin.owner||post.deposit!==pin.deposit||String(post.nonce)!==String(BigInt(a[0])+1n)||String(post.remaining)!==previous.plan.remainingAfter||String(post.allowance)!==previous.plan.remainingAfter||String(post.balance)!==String(BigInt(a[1])-BigInt(a[2])))throw Error('post-state mismatch');}catch{return {status:'UNKNOWN',hash:previous.hash}};}
   append(journalPath,{...base,nonce:previous.nonce,hash:previous.hash,plan:previous.plan,status:tr.status==='SUCCESS'?'SETTLED':'FAILED'});
   return {status:tr.status==='SUCCESS'?'SETTLED':'FAILED',hash:previous.hash,reconciled:true};
  }
  if(previous?.status==='FAILED')return halt('verified failed prior attempt; independent review required');
  const snapshot=await adapter.read(pin),plan=prepare(pin,snapshot,previous);if(plan.status!=='PREPARED_ONLY')return plan;
  const sim=await adapter.simulate(pin,structuredClone(plan));if(sim.status!=='SUCCESS'||sim.ledger!==plan.ledger)throw Error('simulation refused or not same snapshot ledger');receipt(sim.receipt,plan,pin);
  const unsigned=envelope(sdk,sim.unsignedXdr,pin,plan,maxFee);const preparedHash=hash(unsigned);
  if(!execute)return {...plan,status:'DRY_RUN',fee:unsigned.fee,hash:preparedHash};
  const signedXdr=await adapter.sign(sim.unsignedXdr);const signed=envelope(sdk,signedXdr,pin,plan,maxFee,true);if(hash(signed)!==preparedHash)throw Error('signed envelope mutated');
  // The only irreversible call below; exact hash custody is fsynced first. Never persist private keys.
  const pending={...base,nonce:plan.args[0],hash:preparedHash,plan,status:'PENDING'};append(journalPath,pending);
  try{await adapter.send(signedXdr);}catch{return {status:'UNKNOWN',hash:preparedHash}};
  // Do not optimistically declare success based on submission endpoint. A subsequent call reconciles.
  return {status:'PENDING',hash:preparedHash,nonce:plan.args[0]};
 }catch(error){return halt(String(error.message));}
 finally{if(lock!==undefined){closeSync(lock);try{unlinkSync(journalPath+'.lock')}catch{}}}
}


