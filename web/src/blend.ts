import {Address,Asset,Contract,Networks,StrKey,TransactionBuilder,contract,rpc,scValToNative,xdr,SorobanDataBuilder} from '@stellar/stellar-sdk';
import {MAX_AMOUNT,RPC,TEST_TOKEN,formatAmount} from './split.ts';
import frozen from './blend-spec.json' with { type: 'json' };
export const POOL='CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF';
export const POOL_HASH='a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e';
export type SavingsAction='supply'|'withdraw';
const spec=new contract.Spec(frozen.entries);
const hashHex=(a:Uint8Array)=>Array.from(a,n=>n.toString(16).padStart(2,'0')).join('');
export function blendArgsForOwner(worker:string,amount:bigint,action:SavingsAction){
 if(!(StrKey.isValidEd25519PublicKey(worker)||StrKey.isValidContract(worker))||amount<=0n||amount>MAX_AMOUNT||!['supply','withdraw'].includes(action))throw Error('Invalid worker, amount or savings action.');
 return spec.funcArgsToScVals('submit',{from:worker,spender:worker,to:worker,requests:[{address:TEST_TOKEN,amount,request_type:action==='supply'?0:1}]});
}
export function blendArgs(worker:string,amount:bigint,action:SavingsAction){if(!StrKey.isValidEd25519PublicKey(worker))throw Error('Invalid classic worker.');return blendArgsForOwner(worker,amount,action);}
function key(id:string){return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({contract:Address.fromString(id).toScAddress(),key:xdr.ScVal.scvLedgerKeyContractInstance(),durability:xdr.ContractDataDurability.persistent}));}
export async function verifyPool(server:rpc.Server){
 if((await server.getNetwork()).passphrase!==Networks.TESTNET)throw Error('Refusing a non-testnet RPC.');
 const r=await server.getLedgerEntries(key(POOL),key(TEST_TOKEN));
 if(r.entries.length!==2)throw Error('Pool or test token not found.');
 const entries=r.entries.map(e=>{const v=e.val;if(v.type!=='contractData'||v.contractData.val.type!=='scvContractInstance')throw Error('Wrong ledger entry.');return {id:Address.fromScAddress(v.contractData.contract).toString(),instance:v.contractData.val.instance};});
 const pool=entries.find(x=>x.id===POOL)?.instance,token=entries.find(x=>x.id===TEST_TOKEN)?.instance;
 if(!pool||pool.executable.type!=='contractExecutableWasm'||hashHex(pool.executable.wasmHash.toXdrObject())!==POOL_HASH)throw Error('Blend deployment changed from the reviewed testnet V2 pool.');
 const info=token?.storage?.find(x=>scValToNative(x.key)==='METADATA');const meta=info?scValToNative(info.val):null;
 if(!token||token.executable.type!=='contractExecutableStellarAsset'||meta?.symbol!=='USDC'||meta?.decimal!==7)throw Error('Test token identity or decimals changed.');
 return r.latestLedger;
}
/** Testnet withdrawal guard: ledger state changed after simulation and used 996 vs 968 write bytes in a verified failed transaction. Add bounded capacity only, not auth or footprint. The fee reserve is included in the exact envelope reviewed before signing. */
export function blendWithdrawalMargin<T extends rpc.Api.SimulateTransactionSuccessResponse>(sim:T):T {
 const before=sim.transactionData.build(),r=before.resources;
 const extra=Math.min(4096,Math.max(256,Math.ceil(r.writeBytes/4)));
 if(!Number.isSafeInteger(r.writeBytes)||r.writeBytes<0||r.writeBytes+extra>0xffffffff)throw Error('Invalid withdrawal write budget.');
 const reserve=100000n; // up to 0.01 test XLM, not an automatic retry
 const transactionData=new SorobanDataBuilder(before).setResources(r.instructions,r.diskReadBytes,r.writeBytes+extra).setResourceFee(BigInt(before.resourceFee)+reserve);
 return {...sim,transactionData,minResourceFee:(BigInt(sim.minResourceFee)+reserve).toString()};
}
export const BLEND_USDC_ISSUER='GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56';
/** Read-only prerequisite check against the exact testnet asset. No wallet changes, funding, or trustline creation. */
export async function inspectBlendFunding(worker:string,amount:bigint,action:SavingsAction,server=new rpc.Server(RPC)){
 if(!StrKey.isValidEd25519PublicKey(worker)||amount<=0n||amount>MAX_AMOUNT)throw Error('Enter a valid worker and positive savings amount.');
 const asset=new Asset('USDC',BLEND_USDC_ISSUER);if(asset.contractId(Networks.TESTNET)!==TEST_TOKEN)throw Error('Reviewed Blend asset identity differs.');
 const sc=Address.fromString(worker).toScAddress();if(sc.type!=='scAddressTypeAccount')throw Error('Classic worker required.');const id=sc.accountId;const ak=xdr.LedgerKey.account(new xdr.LedgerKeyAccount({accountId:id})),tk=xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({accountId:id,asset:asset.toTrustLineXdrObject()}));
 const entries=(await server.getLedgerEntries(ak,tk)).entries;const a=entries.find(e=>e.key.toXDR('base64')===ak.toXDR('base64'))?.val,line=entries.find(e=>e.key.toXDR('base64')===tk.toXDR('base64'))?.val;
 if(!a||a.type!=='account')throw Error('Worker testnet wallet is not funded. Add free test XLM using Stellar Lab, then reconnect.');
 if(!line||line.type!=='trustline')throw Error('This wallet has no trustline for the exact Blend test USDC. Use the Blend testnet faucet, not Circle test USDC, then check your wallet.');
 if((line.trustLine.flags&1)!==1)throw Error('The exact Blend test USDC trustline is not authorized. Check it in your testnet wallet.');
 const bal=BigInt(line.trustLine.balance.toString()),xlm=BigInt(a.account.balance.toString());
 if(xlm<=0n)throw Error('Add test XLM for fees and account reserves before using Blend.');
 if(action==='supply'&&bal<amount)throw Error('Your wallet has '+formatAmount(bal)+' exact Blend test USDC; supply needs '+formatAmount(amount)+'. Receive a routed payment or use the free Blend testnet faucet.');
 return {balance:bal,xlm};
}
function refusal(sim:unknown,label:string){const r=sim as {error?:unknown;restorePreamble?:unknown};if(r.restorePreamble)throw Error(label+' requires archived ledger restoration; AutoSplit will not restore automatically.');const code=typeof r.error==='string'?r.error.replace(/[\r\n]+/g,' ').slice(0,200):'No detailed RPC reason returned';throw Error(label+' refused by testnet simulation ('+code+'). No transaction sent. Check exact Blend USDC trustline, available balance, XLM fees and pool liquidity; for withdrawal, check your supplied position.');}
export async function prepareSavings(worker:string,amount:bigint,action:SavingsAction,server=new rpc.Server(RPC)){
 const args=blendArgs(worker,amount,action);await verifyPool(server);const readiness=await inspectBlendFunding(worker,amount,action,server);
 const c=new Contract(POOL),account=await server.getAccount(worker);
 const get=new TransactionBuilder(account,{fee:'100',networkPassphrase:Networks.TESTNET}).addOperation(c.call('get_reserve_list')).setTimeout(30).build();
 const r=await server.simulateTransaction(get);if(!rpc.Api.isSimulationSuccess(r)||!r.result||'restorePreamble' in r&&r.restorePreamble)refusal(r,'Blend reserve check');if(!((scValToNative((r as rpc.Api.SimulateTransactionSuccessResponse).result!.retval) as string[]).includes(TEST_TOKEN)))throw Error('Verified test USDC reserve unavailable.');
 const tx=new TransactionBuilder(await server.getAccount(worker),{fee:'100',networkPassphrase:Networks.TESTNET}).addOperation(c.call('submit',...args)).setTimeout(90).build();
 const sim=await server.simulateTransaction(tx);if(!rpc.Api.isSimulationSuccess(sim)||!sim.result||'restorePreamble' in sim&&sim.restorePreamble)throw refusal(sim,'Blend '+action);
 await verifyPool(server);
 const reviewed=action==='withdraw'?blendWithdrawalMargin(sim):sim;
 return {xdr:rpc.assembleTransaction(tx,reviewed).build().toXDR(),ledger:sim.latestLedger,readiness};
}

