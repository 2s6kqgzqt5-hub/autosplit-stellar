import test from 'node:test';
import assert from 'node:assert/strict';
import {StrKey,Networks,Address,Account,xdr,nativeToScVal,rpc} from '@stellar/stellar-sdk';
import {parsePaymentRequest,makePaymentRequest,sameSavedRule,requireCurrentSavedRule,REQUEST_CONTRACT} from './src/request.ts';
import {signReviewed,sendReviewed} from './src/wallet.ts';
import {REVIEWED_WASM,TEST_TOKEN,readSavedRule,preparePayment,encodeRule} from './src/split.ts';
const w=StrKey.encodeEd25519PublicKey(Buffer.alloc(32,1)),s=StrKey.encodeEd25519PublicKey(Buffer.alloc(32,2)),c=StrKey.encodeEd25519PublicKey(Buffer.alloc(32,3));
const rule={savings:s,cashout:c,savings_bps:2000,cashout_bps:1000};
test('reusable link includes only validated public worker; optional amount omitted',()=>{
 const u=new URL(makePaymentRequest('https://example.org/autosplit/?junk=old#ignored',w,null));assert.equal(u.pathname,'/autosplit/');assert.deepEqual([...u.searchParams.keys()],['pay']);assert.deepEqual(parsePaymentRequest(u.search),{worker:w,amount:null});
});
test('explicit requested amount retains all significant decimals and no rounding',()=>{
 const u=new URL(makePaymentRequest('http://localhost:4173/',w,'0.0000001'));assert.equal(u.searchParams.get('amount'),'0.0000001');assert.deepEqual(parsePaymentRequest(u.search),{worker:w,amount:'0.0000001'});assert.equal(new URL(makePaymentRequest('https://a.test/',w,'500.0000000')).searchParams.get('amount'),'500');
});
test('strict hostile query and address rejection',()=>{
 const invalid=['?pay=x','?pay='+encodeURIComponent('<img src=x onerror=alert(1)>'),'?...','?amount=500','?pay='+w+'&pay='+w,'?pay='+w+'&amount=1&amount=2','?pay='+w+'&contract='+REQUEST_CONTRACT,'?pay='+w+'&network=mainnet','?pay='+w+'&payer='+w,'?pay='+w+'&amount=0','?pay='+w+'&amount=-1','?pay='+w+'&amount=1e9','?pay='+w+'&amount=0.00000001','?pay='+w+'&amount='+('9'.repeat(100)),'?pay='+w+'&redirect=https://evil.test','?pay='+w+'&amount='];
 for(const q of invalid)assert.throws(()=>parsePaymentRequest(q),q);
 for(const origin of ['http://example.org','javascript:alert(1)','https://user:secret@example.org/'])assert.throws(()=>makePaymentRequest(origin,w,null));
 assert.equal(parsePaymentRequest(''),null);
});
test('rule identity compares destinations and both proportions; null is not a saved rule',()=>{
 assert.ok(sameSavedRule(rule,{...rule}));for(const changed of [null,{...rule,savings:c},{...rule,cashout:s},{...rule,savings_bps:1999},{...rule,cashout_bps:1001}])assert.equal(sameSavedRule(rule,changed),false);
});
test('verified saved rule reader only runs get_rule; payer link stops on absent rule before pay_checked',async()=>{
 const proto=rpc.Server.prototype,keys=['getNetwork','getLedgerEntries','getAccount','simulateTransaction'],old=Object.fromEntries(keys.map(k=>[k,proto[k]]));let methods=[],ruleToRead=rule,deployReads=0;
 proto.getNetwork=async()=>({passphrase:Networks.TESTNET});
 proto.getLedgerEntries=async()=>{deployReads++;return {latestLedger:123,entries:[{val:{type:'contractData',contractData:{val:{type:'scvContractInstance',instance:{executable:{type:'contractExecutableWasm',wasmHash:{toXdrObject:()=>Buffer.from(REVIEWED_WASM,'hex')}},storage:[{key:xdr.ScVal.scvVec([nativeToScVal('Token',{type:'symbol'})]),val:Address.fromString(TEST_TOKEN).toScVal()}]}}}}}]};};
 proto.getAccount=async(id)=>new Account(id,'1');proto.simulateTransaction=async(tx)=>{const name=Buffer.from(tx.operations[0].func.invokeContract.functionName.bytes).toString('utf8');methods.push(name??'unknown');return {transactionData:{},latestLedger:123,result:{retval:encodeRule(ruleToRead)}}};
 try{
  const result=await readSavedRule(REQUEST_CONTRACT,REVIEWED_WASM,w,w);assert.deepEqual(result,{rule,ledger:123});assert.equal(deployReads,2);assert.deepEqual(methods,["get_rule"]);
  ruleToRead=null;await assert.rejects(preparePayment(REQUEST_CONTRACT,REVIEWED_WASM,s,w,500n,true),/No saved worker rule found/);assert.deepEqual(methods,["get_rule","get_rule"]);assert.equal(deployReads,3);
 }finally{for(const k of keys)proto[k]=old[k];}
});
test('stale saved rule blocks actual wallet sign and submit validation before wallet or RPC',async()=>{
 let walletCalls=0,networkCalls=0,reads=0;const wallet={getAddress:async()=>{walletCalls++;return {address:w}},getNetworkDetails:async()=>{walletCalls++;return {networkPassphrase:Networks.TESTNET}},signTransaction:async()=>{walletCalls++;throw Error('must not sign')}};
 const prepared={xdr:'not-needed',signer:w,review:'fixture',expires:Date.now()+50000,validate:()=>requireCurrentSavedRule(rule,async()=>{reads++;return {rule:{...rule,cashout_bps:1001}}})};
 await assert.rejects(signReviewed(wallet,prepared,()=>true),/Saved worker rule changed/);
 await assert.rejects(sendReviewed(wallet,prepared,'not-needed',()=>true,{getNetwork:async()=>{networkCalls++;throw Error('must not send')},sendTransaction:async()=>{networkCalls++;throw Error('must not send')}}),/Saved worker rule changed/);
 assert.equal(walletCalls,0);assert.equal(networkCalls,0);assert.equal(reads,2);
});