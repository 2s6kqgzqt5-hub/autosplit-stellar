import test from 'node:test';import assert from 'node:assert/strict';import {fixture,addresses} from './tests/inbound-fixture.ts';import {predictedVault} from './src/vault-onboarding.ts';
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
test('positive separate owner/deposit enrollment, dual authorization, exact readback, stop and revoke',async()=>{
 const f=fixture(mem()),{flow,log}=f,o=addresses.owner,d=addresses.deposit;const salt=new Uint8Array(32).fill(6),vault=predictedVault(o,salt);
 const rule={savings:{tag:'Blend'},savings_bps:2000,cashout_bps:1000,cashout:addresses.cashout};
 const step=async(input,actor)=>{f.select(actor);await flow.prepare(input,()=>true);assert.equal(flow.hasSigned,false);await flow.sign(await f.walletFor(addresses[actor]));assert.equal(flow.hasSigned,true);await flow.send(await f.walletFor(addresses[actor]));assert.ok(flow.pending);await flow.reconcile();assert.equal(flow.pending,null);};
 await flow.prepare({phase:'deploy',owner:o,vault,salt},()=>true);assert.equal(log.length,0);f.select('wrong');await assert.rejects(()=>flow.sign(f.wallet),/reviewed account/);f.select('owner');await flow.sign(f.wallet);assert.equal(log.length,1);await flow.send(f.wallet);assert.equal(log.length,2);await assert.rejects(()=>flow.prepare({phase:'deploy',owner:o,vault,salt},()=>true),/unresolved/);f.unknown(true);assert.equal(await flow.reconcile(),'NOT_FOUND');assert.ok(flow.pending);f.unknown(false);assert.equal(await flow.reconcile(),'SUCCESS');assert.equal(flow.state.vault,vault);
 await step({phase:'rule',owner:o,vault,rule},'owner');assert.deepEqual(flow.state.rule,rule);
 const plan={vault,owner:o,deposit:d,rule,baseline:5_000_000n,minDraw:10_000_000n,maxDraw:50_000_000n,totalCap:100_000_000n,ledger:102,expires:1200};
 await step({phase:'approve',owner:o,vault,deposit:d,plan},'deposit');assert.equal(flow.state.allowance,plan.totalCap);flow.invalidate();const afterApprove=await flow.resume(o);assert.equal(afterApprove.plan.deposit,d);assert.equal(afterApprove.state.allowance,plan.totalCap);await assert.rejects(()=>flow.copyableDeposit(),/No exact configured/);
 f.select('owner');await flow.prepare({phase:'configure',owner:o,vault,deposit:d,plan},()=>true);assert.equal(flow.needsDepositAuth,true);assert.equal(flow.hasSigned,false);await assert.rejects(()=>flow.captureDeposit(f.wallet),/reviewed account/);
 f.select('deposit');await flow.captureDeposit(f.wallet);assert.equal(flow.needsDepositAuth,false);assert.equal(flow.hasSigned,false);assert.ok(log.at(-1).startsWith('auth:'));
 await assert.rejects(()=>flow.sign(f.wallet),/reviewed account/);f.select('owner');await flow.sign(f.wallet);await flow.send(f.wallet);await flow.reconcile();assert.equal(await flow.copyableDeposit(),d);flow.invalidate();assert.equal(flow.reference.vault,vault);const restored=await flow.resume(o);assert.equal(restored.plan.deposit,d);assert.equal(await flow.copyableDeposit(),d);assert.equal(log.filter(x=>x.startsWith('auth:')).length,1);
 await step({phase:'stop',owner:o,vault,deposit:d,plan,actor:o},'owner');assert.equal(flow.state.auto.enabled,false);await assert.rejects(()=>flow.copyableDeposit(),/No exact configured/);
 await step({phase:'revoke',owner:o,vault,deposit:d,plan},'deposit');assert.equal(flow.state.allowance,0n);assert.equal(log.filter(x=>x.startsWith('submit:')).length,6);
 // Old disabled auto record persists. Fresh allowance can use a different deposit and cap.
 flow.invalidate();const closed=await flow.resume(o);assert.equal(closed.plan,null);const plan2={...plan,deposit:addresses.wrong,totalCap:200_000_000n,ledger:110,expires:1300};await step({phase:'approve',owner:o,vault,deposit:addresses.wrong,plan:plan2},'wrong');flow.invalidate();const cycle2=await flow.resume(o);assert.equal(cycle2.plan.deposit,addresses.wrong);assert.equal(cycle2.plan.totalCap,200_000_000n);assert.equal(cycle2.state.allowance,200_000_000n);assert.equal(cycle2.state.auto.enabled,false);await assert.rejects(()=>flow.copyableDeposit(),/No exact configured/);
});

test('exact AddressV2 dual auth tampering, wrong root and extra authorization refused',async()=>{
 const {xdr,StrKey,TransactionBuilder,Networks}=await import('@stellar/stellar-sdk');const {authorizeDeposit,attachConfigureAuth,checkConfigureAuth,checkSingleAuth}=await import('./src/inbound-chain.ts');
 const f=fixture(mem()),o=addresses.owner,d=addresses.deposit,v=StrKey.encodeContract(new Uint8Array(32).fill(17));
 const rule={savings:{tag:'Blend'},savings_bps:2000,cashout_bps:1000,cashout:addresses.cashout};
 const plan={vault:v,owner:o,deposit:d,rule,baseline:0n,minDraw:1n,maxDraw:10n,totalCap:100n,ledger:100,expires:1000};
 const draft=await f.chain.prepare({phase:'configure',owner:o,vault:v,deposit:d,plan});
 const entries=draft.sim.result.auth;assert.throws(()=>checkConfigureAuth(draft.raw,[...entries,entries[0]],d),/Expected exact/);
 assert.throws(()=>checkConfigureAuth(draft.raw,entries,addresses.wrong),/deposit/);
 f.select('deposit');const signed=await authorizeDeposit(draft,f.wallet,()=>true);
 const raw=attachConfigureAuth(draft,signed);assert.equal(raw.operations[0].auth.length,2);
 const c=signed.credentials.value;
 const changed=new xdr.SorobanAuthorizationEntry({credentials:xdr.SorobanCredentials.sorobanCredentialsAddressV2(new xdr.SorobanAddressCredentials({address:c.address,nonce:c.nonce,signatureExpirationLedger:c.signatureExpirationLedger,signature:xdr.ScVal.scvVec([])})),rootInvocation:signed.rootInvocation});
 assert.throws(()=>attachConfigureAuth(draft,changed),/Invalid exact deposit/);
 const single=await f.chain.prepare({phase:'rule',owner:o,vault:v,rule});const tx=TransactionBuilder.fromXDR(single.unsigned,Networks.TESTNET),op=tx.operations[0];const rootInvocation=new xdr.SorobanAuthorizedInvocation({function:xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(op.func.invokeContract),subInvocations:[]});const one=new xdr.SorobanAuthorizationEntry({credentials:xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),rootInvocation});assert.doesNotThrow(()=>checkSingleAuth(tx,[one],v));assert.throws(()=>checkSingleAuth(tx,[one,one],v),/exactly one/);
});
test('reload with approved allowance, changed baseline or expired window permits stop/revoke recovery without copy',async()=>{
 const f=fixture(mem()),{flow}=f,o=addresses.owner,d=addresses.deposit,salt=new Uint8Array(32).fill(9),vault=predictedVault(o,salt),rule={savings:{tag:'Blend'},savings_bps:2000,cashout_bps:1000,cashout:addresses.cashout};
 const step=async(input,actor)=>{f.select(actor);await flow.prepare(input,()=>true);await flow.sign(f.wallet);await flow.send(f.wallet);await flow.reconcile();};
 await step({phase:'deploy',owner:o,vault,salt},'owner');await step({phase:'rule',owner:o,vault,rule},'owner');const plan={vault,owner:o,deposit:d,rule,baseline:5_000_000n,minDraw:1n,maxDraw:10n,totalCap:100n,ledger:102,expires:1200};await step({phase:'approve',owner:o,vault,deposit:d,plan},'deposit');
 f.advance({balance:6_000_000n,ledger:1201});flow.invalidate();const r=await flow.resume(o);assert.equal(r.plan.deposit,d);assert.equal(r.state.allowance,100n);assert.equal(r.state.ledger,1201);await assert.rejects(()=>flow.copyableDeposit(),/No exact configured/);await step({phase:'revoke',owner:o,vault,deposit:d,plan:r.plan},'deposit');assert.equal(flow.state.allowance,0n);flow.invalidate();assert.equal((await flow.resume(o)).plan,null);
});