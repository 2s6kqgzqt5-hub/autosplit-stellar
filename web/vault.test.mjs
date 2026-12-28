import test from 'node:test';
import assert from 'node:assert/strict';
import {Account,StrKey,Operation,contract,scValToNative,Networks,xdr} from '@stellar/stellar-sdk';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {VAULT_WASM,vaultSpec,cleanRule,sameVaultRule,expectedVaultReceipt,buildVaultCall,positionValuation,parseVaultRequest,makeVaultRequest,verifyVaultCode,VAULT_LIVE_ADMISSION} from './src/vault.ts';
import {TEST_TOKEN} from './src/split.ts';
const C=StrKey.encodeContract(Buffer.alloc(32,7)),G=StrKey.encodeEd25519PublicKey(Buffer.alloc(32,8)),G2=StrKey.encodeEd25519PublicKey(Buffer.alloc(32,9));
const blend={savings:{tag:'Blend'},savings_bps:2000,cashout:G2,cashout_bps:1000};
const wallet={...blend,savings:{tag:'Wallet',values:[G]}};
test('frozen spec is extracted byte-for-byte from exact reviewed WASM',()=>{const b=fs.readFileSync('../AutoSplit-PayVault-R3-review-only.wasm');assert.equal(crypto.createHash('sha256').update(b).digest('hex'),VAULT_WASM);assert.deepEqual(vaultSpec.entries.map(e=>e.toXDR('base64')),contract.Spec.fromWasm(b).entries.map(e=>e.toXDR('base64')));assert.equal(VAULT_LIVE_ADMISSION,false);});
test('typed pay_checked binds entire saved rule, payer and exact amount for Blend and Wallet',()=>{for(const rule of [blend,wallet]){const args=vaultSpec.funcArgsToScVals('pay_checked',{payer:G,amount:5000000000n,expected:rule});const tx=buildVaultCall(new Account(G,'1'),C,'pay_checked',{payer:G,amount:5000000000n,expected:rule});assert.equal(tx.networkPassphrase,Networks.TESTNET);assert.equal(tx.operations.length,1);const call=tx.operations[0].func.invokeContract;assert.equal(Buffer.from(call.functionName.bytes).toString(),'pay_checked');assert.deepEqual(call.args.map(x=>x.toXDR('base64')),args.map(x=>x.toXDR('base64')));assert.equal(scValToNative(call.args[1]),5000000000n);assert.ok(sameVaultRule(cleanRule(vaultSpec.funcResToNative('get_rule',args[2]),C),rule));}});
test('owner set_rule and withdraw use exact ABI, no mutable withdraw recipient',()=>{const tx=buildVaultCall(new Account(G,'1'),C,'withdraw',{amount:500000000n});assert.equal(tx.operations[0].func.invokeContract.args.length,1);assert.equal(scValToNative(tx.operations[0].func.invokeContract.args[0]),500000000n);assert.equal(Buffer.from(buildVaultCall(new Account(G,'1'),C,'set_rule',{r:blend}).operations[0].func.invokeContract.functionName.bytes).toString(),'set_rule');assert.equal(vaultSpec.funcResToNative('get_rule',xdr.ScVal.scvVoid()),null);});
test('split conserves even odd smallest amounts and rejects invalid rule',()=>{const r=expectedVaultReceipt(5000000001n,cleanRule(blend,C));assert.equal(r.spendable+r.savings+r.cashout,5000000001n);assert.equal(r.savings,1000000000n);assert.throws(()=>cleanRule({...blend,savings_bps:9999,cashout_bps:10},C));assert.throws(()=>cleanRule({...blend,cashout:C},C));assert.throws(()=>cleanRule({...blend,savings:{tag:'Wallet',values:[TEST_TOKEN]}},C));});
test('actual supply rate conversion and abstention on mismatched reserve or collateral',()=>{const p={supply:[[3,800000000n]],collateral:[],liabilities:[]};const r={asset:TEST_TOKEN,config:{index:3,decimals:7},scalar:10000000n,data:{b_rate:1250000000000n,last_time:100n}};assert.deepEqual(positionValuation(p,r),{bTokens:800000000n,underlying:1000000000n,rate:1250000000000n,rateTimestamp:100n});assert.throws(()=>positionValuation({...p,liabilities:[[3,1n]]},r));assert.throws(()=>positionValuation({...p,supply:[[2,1n]]},r));assert.throws(()=>positionValuation(p,{...r,asset:C}));assert.throws(()=>positionValuation(p,{...r,data:{...r.data,b_rate:0n}}));});
test('payment links strictly bind vault and owner, no unknown/duplicate/malicious input',()=>{const u=makeVaultRequest('https://example.test/vault.html',C,G,'500.0');assert.deepEqual(parseVaultRequest(new URL(u).search),{vault:C,owner:G,amount:'500'});for(const q of ['?vault=bad&owner='+G,'?vault='+C+'&owner='+G+'&owner='+G2,'?vault='+C+'&owner='+G+'&network=mainnet','?vault='+C+'&owner='+G+'&amount=0','?vault='+C+'&owner='+G+'&amount=1e6'])assert.throws(()=>parseVaultRequest(q));assert.throws(()=>makeVaultRequest('http://example.test/vault.html',C,G,null));});
test('read gate fails before RPC for invalid address, before ledger for mainnet',async()=>{let calls=0;await assert.rejects(verifyVaultCode({getNetwork:()=>{calls++;}},'bad'));assert.equal(calls,0);await assert.rejects(verifyVaultCode({getNetwork:()=>{calls++;return {passphrase:Networks.PUBLIC};},getLedgerEntries:()=>{throw Error('unexpected');}},C),/non-testnet/);assert.equal(calls,1);await assert.rejects(verifyVaultCode({getNetwork:()=>({passphrase:Networks.TESTNET}),getLedgerEntries:()=>({entries:[]})},C),/not deployed/);});




import {Address,nativeToScVal,SorobanDataBuilder,TransactionBuilder} from '@stellar/stellar-sdk';
import {POOL,POOL_HASH} from './src/blend.ts';
import {bindVaultRequest,rateFreshness,ruleDescription,assembleReview,verifyVaultIdentity,ledgerSpan,ensureUnexpired} from './src/vault.ts';
test('immutable link rejects DOM-style changed amount, vault, zero and invalid values; equivalent decimals allowed',()=>{
 const req=parseVaultRequest('?vault='+C+'&owner='+G+'&amount=500');
 assert.ok(Object.isFrozen(req));
 assert.throws(()=>bindVaultRequest(req,C,'600'),/amount was changed/);
 assert.throws(()=>bindVaultRequest(req,StrKey.encodeContract(Buffer.alloc(32,33)),'500'),/contract was changed/);
 assert.throws(()=>bindVaultRequest(req,C,'0'));
 assert.deepEqual(bindVaultRequest(req,C,'500.0000000'),{vault:C,owner:G,amount:5000000000n});
 assert.equal(bindVaultRequest(parseVaultRequest('?vault='+C+'&owner='+G),C,'123').amount,1230000000n);
});
test('exact unsigned simulation envelope exposes full fee breakdown and real expiry',()=>{
 const tx=buildVaultCall(new Account(G,'1'),C,'pay_checked',{payer:G,amount:5000000000n,expected:wallet});
 const sim={_parsed:true,transactionData:new SorobanDataBuilder().setResources(12345,12,968).setResourceFee(17649),minResourceFee:'17649',result:{auth:[],retval:xdr.ScVal.scvVoid()},latestLedger:500,events:[]};
 const p=assembleReview(tx,sim);
 const parsed=TransactionBuilder.fromXDR(p.xdr,Networks.TESTNET);
 assert.equal(p.inclusionFee,100n);assert.equal(p.resourceFee,17649n);assert.equal(p.maximumFee,17749n);
 assert.equal(BigInt(parsed.fee),p.maximumFee);assert.equal(parsed.signatures.length,0);
 assert.equal(Number(parsed.timeBounds.maxTime),p.expiresAt);
 assert.throws(()=>ensureUnexpired('1'),/expiry/);assert.throws(()=>ensureUnexpired(undefined),/expiry/);
});
test('wallet and cashout identities displayed in full, Blend route not a fake personal address',()=>{
 assert.match(ruleDescription(wallet),new RegExp('Personal wallet '+G));
 assert.match(ruleDescription(wallet),new RegExp(G2));
 assert.match(ruleDescription(blend),/Vault-owned Blend supply/);
});
test('freshness checks actual observed ledger and reserve update; rejects zero/stale/future',()=>{
 const now=1_800_000_000_000,ledger={sequence:500,closeTime:'1800000000'};
 assert.deepEqual(rateFreshness(1799999990n,ledger,now),{ledgerCloseTime:1800000000n,rateAgeSeconds:10n});
 for(const bad of [0n,1799900000n,1800000001n])assert.throws(()=>rateFreshness(bad,ledger,now));
 assert.throws(()=>rateFreshness(1799999000n,{...ledger,closeTime:'1799999001'},now),/stale/);
 assert.throws(()=>rateFreshness(1799999990n,{...ledger,closeTime:'1800000090'},now),/future/);
 assert.throws(()=>positionValuation({supply:[],collateral:[],liabilities:[]},{asset:TEST_TOKEN,config:{index:3,decimals:7},scalar:10000000n,data:{b_rate:1250000000000n,last_time:0n}}));
});
test('reviewer reproduced identity getter ledger 1 vs 500; exact mocked RPC now rejects, consistent ledger accepted',async()=>{
 const entry=(id,executable,storage=[])=>({val:{type:'contractData',contractData:{contract:Address.fromString(id).toScAddress(),val:{type:'scvContractInstance',instance:{executable,storage}}}}});
 const wasm=h=>({type:'contractExecutableWasm',wasmHash:{toXdrObject:()=>Buffer.from(h,'hex')}});
 const token=entry(TEST_TOKEN,{type:'contractExecutableStellarAsset'},[{key:nativeToScVal('METADATA',{type:'symbol'}),val:nativeToScVal({symbol:'USDC',decimal:7},{type:{symbol:['symbol','string'],decimal:['symbol','u32']}})}]);
 let ownerLedger=1;
 const f={getNetwork:async()=>({passphrase:Networks.TESTNET}),getLedgerEntries:async(...keys)=>({entries:keys.length===1?[entry(C,wasm(VAULT_WASM))]:[entry(POOL,wasm(POOL_HASH)),token],latestLedger:500}),getAccount:async id=>new Account(id,'100'),simulateTransaction:async tx=>{const method=Buffer.from(tx.operations[0].func.invokeContract.functionName.bytes).toString();const value={get_owner:G,get_asset:TEST_TOKEN,get_pool:POOL}[method];return {transactionData:{},latestLedger:method==='get_owner'?ownerLedger:500,result:{retval:Address.fromString(value).toScVal()}};}};
 await assert.rejects(verifyVaultIdentity(f,C,G2,G),/mixed\/stale/); ownerLedger=500;
 assert.equal((await verifyVaultIdentity(f,C,G2,G)).ledger,500);
 assert.throws(()=>ledgerSpan([500,505]),/mixed\/stale/);assert.throws(()=>ledgerSpan([500,499]),/mixed\/stale/);assert.throws(()=>ledgerSpan([500,NaN]),/mixed\/stale/);
});


import {prepareVaultPayment,requireDisplayedRule,VaultRuleChanged} from './src/vault.ts';
test('changed destination alone aborts actual payer preparation before preview or pay_checked; identical rule passes; late change invalidates prepared review',async()=>{
 const entry=(id,executable,storage=[])=>({val:{type:'contractData',contractData:{contract:Address.fromString(id).toScAddress(),val:{type:'scvContractInstance',instance:{executable,storage}}}}});
 const wasm=h=>({type:'contractExecutableWasm',wasmHash:{toXdrObject:()=>Buffer.from(h,'hex')}});
 const token=entry(TEST_TOKEN,{type:'contractExecutableStellarAsset'},[{key:nativeToScVal('METADATA',{type:'symbol'}),val:nativeToScVal({symbol:'USDC',decimal:7},{type:{symbol:['symbol','string'],decimal:['symbol','u32']}})}]);
 const original={...wallet,cashout:G2};
 const dest=StrKey.encodeEd25519PublicKey(Buffer.alloc(32,14));
 const changedCash={...original,cashout:dest},changedSavings={...original,savings:{tag:'Wallet',values:[dest]}};
 let stored=changedCash,calls=[];
 const ruleXdr=r=>vaultSpec.funcArgsToScVals('set_rule',{r})[0];
 const receiptType=vaultSpec.funcs().find(x=>Buffer.from(x.name.bytes).toString()==='preview').outputs[0].result.okType;
 const f={getNetwork:async()=>({passphrase:Networks.TESTNET}),getLedgerEntries:async(...keys)=>({entries:keys.length===1?[entry(C,wasm(VAULT_WASM))]:[entry(POOL,wasm(POOL_HASH)),token],latestLedger:500}),getAccount:async id=>new Account(id,'100'),simulateTransaction:async tx=>{
  const method=Buffer.from(tx.operations[0].func.invokeContract.functionName.bytes).toString();calls.push(method);
  const getters={get_owner:G,get_asset:TEST_TOKEN,get_pool:POOL};
  let retval;
  if(getters[method])retval=Address.fromString(getters[method]).toScVal();
  else if(method==='get_rule')retval=stored?ruleXdr(stored):xdr.ScVal.scvVoid();
  else if(method==='preview'||method==='pay_checked')retval=vaultSpec.nativeToScVal(expectedVaultReceipt(5000000000n,stored),receiptType);
  else throw Error('Unexpected operation '+method);
  return {_parsed:true,transactionData:new SorobanDataBuilder().setResources(12345,12,968).setResourceFee(17649),minResourceFee:'17649',result:{auth:[],retval},latestLedger:500,events:[]};
 }};
 for(const mutation of [changedCash,changedSavings,null]){
  stored=mutation;calls=[];await assert.rejects(prepareVaultPayment(C,G,G2,5000000000n,original,f),VaultRuleChanged);assert.ok(!calls.includes('preview')&&!calls.includes('pay_checked'));
 }
 stored=original;calls=[];const p=await prepareVaultPayment(C,G,G2,5000000000n,original,f);
 assert.ok(sameVaultRule(p.rule,original));assert.ok(calls.includes('preview')&&calls.includes('pay_checked'));
 const tx=TransactionBuilder.fromXDR(p.xdr,Networks.TESTNET);const arg=tx.operations[0].func.invokeContract.args[2];assert.ok(sameVaultRule(vaultSpec.funcResToNative('get_rule',arg),original));assert.equal(tx.signatures.length,0);
 await p.validate();stored=changedSavings;await assert.rejects(p.validate(),VaultRuleChanged);
 assert.throws(()=>requireDisplayedRule(original,changedCash,C),VaultRuleChanged);
});

