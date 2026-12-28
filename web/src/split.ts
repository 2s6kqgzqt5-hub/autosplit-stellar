import { Address, Contract, Networks, TransactionBuilder, nativeToScVal, scValToNative, rpc, xdr } from '@stellar/stellar-sdk';

export const TESTNET = Networks.TESTNET;
export const REVIEWED_WASM = 'c9d1692c073303e65c5752c3d548669f6bb56ad4ca28a5464d816864fb6f2cb3';
export const RPC = 'https://soroban-testnet.stellar.org';
export const TEST_TOKEN = 'CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU';
export const SCALE = 10_000_000n;
export const MAX_AMOUNT = (1n << 127n) - 1n;
export type Rule = { savings: string; cashout: string; savings_bps: number; cashout_bps: number };
export type Allocation = { spendable: bigint; savings: bigint; cashout: bigint };

export function parseAmount(input: string): bigint {
    if (!/^(0|[1-9][0-9]*)(\.[0-9]{1,7})?$/.test(input)) throw Error('Enter a positive amount, up to seven decimal places.');
    const [whole, frac=''] = input.split('.');
    const n = BigInt(whole)*SCALE + BigInt(frac.padEnd(7, '0') || '0');
    if (n <= 0n || n > MAX_AMOUNT) throw Error('Amount outside the valid token range.');
    return n;
}
export function formatAmount(n: bigint): string { return `${n/SCALE}.${(n%SCALE).toString().padStart(7,'0')}`; }
export function checkedBps(s: number, c: number) {
    if (!Number.isInteger(s) || !Number.isInteger(c) || s<0 || c<0 || s+c>10000) throw Error('Savings and cash-out must total at most 100%.');
}
export function calculate(amount: bigint, s: number, c: number): Allocation {
    checkedBps(s,c);if(amount<=0n||amount>MAX_AMOUNT)throw Error('Invalid amount.');
    const savings=amount*BigInt(s)/10000n,cashout=amount*BigInt(c)/10000n;
    return {savings,cashout,spendable:amount-savings-cashout};
}
export function checkAddress(id:string):string {
    const a=Address.fromString(id);return a.toString();
}
export function encodeRule(rule: Rule | null): xdr.ScVal {
    if(rule===null)return xdr.ScVal.scvVoid();
    checkedBps(rule.savings_bps,rule.cashout_bps);
    return xdr.ScVal.scvMap([
        new xdr.ScMapEntry({key:nativeToScVal('cashout',{type:'symbol'}),val:Address.fromString(rule.cashout).toScVal()}),
        new xdr.ScMapEntry({key:nativeToScVal('cashout_bps',{type:'symbol'}),val:nativeToScVal(rule.cashout_bps,{type:'u32'})}),
        new xdr.ScMapEntry({key:nativeToScVal('savings',{type:'symbol'}),val:Address.fromString(rule.savings).toScVal()}),
        new xdr.ScMapEntry({key:nativeToScVal('savings_bps',{type:'symbol'}),val:nativeToScVal(rule.savings_bps,{type:'u32'})})
    ]);
}
function decodeRule(v: xdr.ScVal): Rule|null {
    if(v.type==='scvVoid') return null;
    const o=scValToNative(v) as Rule;
    const r={savings:checkAddress(o.savings),cashout:checkAddress(o.cashout),savings_bps:Number(o.savings_bps),cashout_bps:Number(o.cashout_bps)};
    checkedBps(r.savings_bps,r.cashout_bps);return r;
}
function hex(a:Uint8Array):string{return Array.from(a,n=>n.toString(16).padStart(2,'0')).join('');}
function checkDeploymentInput(contractId: string, expectedWasmHash: string) {
    if(!/^C[A-Z2-7]{55}$/.test(contractId)||!(/^[a-f0-9]{64}$/i.test(expectedWasmHash)))throw Error('A verified deployed contract ID and WASM hash are required.');
    if(expectedWasmHash.toLowerCase()!==REVIEWED_WASM)throw Error('WASM is not the exact reviewed build.');
    try{checkAddress(contractId);}catch{throw Error('Enter a valid deployed contract ID.');}
}
function validateAccount(id:string,label:string,classic=false){
    try{checkAddress(id);}catch{throw Error('Enter a valid '+label+' testnet address.');}
    if(classic&&!id.startsWith('G'))throw Error('Classic '+label+' account required for this unsigned-envelope path.');
}
export async function verifyDeployment(server: rpc.Server, contractId: string, expectedWasmHash: string) {
    checkDeploymentInput(contractId,expectedWasmHash);
    if((await server.getNetwork()).passphrase!==TESTNET)throw Error('Refusing a non-testnet RPC.');
    const key=xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
        contract:Address.fromString(contractId).toScAddress(),
        key:xdr.ScVal.scvLedgerKeyContractInstance(),durability:xdr.ContractDataDurability.persistent
    }));
    const response=await server.getLedgerEntries(key);
    if(response.entries.length!==1)throw Error('Contract is missing or unavailable.');
    const entry=response.entries[0].val;
    if(entry.type!=='contractData'||entry.contractData.val.type!=='scvContractInstance')throw Error('Malformed contract instance.');
    const instance=entry.contractData.val.instance;
    const executable=instance.executable;
    if(executable.type!=='contractExecutableWasm'||hex(executable.wasmHash.toXdrObject())!==expectedWasmHash.toLowerCase())throw Error('Deployed WASM differs from reviewed hash.');
    const tokenEntry=instance.storage?.find(e=>{const key=scValToNative(e.key);return Array.isArray(key)&&key.length===1&&key[0]==='Token';});
    if(!tokenEntry||scValToNative(tokenEntry.val)!==TEST_TOKEN)throw Error('Wrong or unverified test token.');
    return response.latestLedger;
}
function txFor(account: Awaited<ReturnType<rpc.Server['getAccount']>>, contract:Contract, method:string,args:xdr.ScVal[]){
    return new TransactionBuilder(account,{fee:'100',networkPassphrase:TESTNET}).addOperation(contract.call(method,...args)).setTimeout(90).build();
}
/** Prepare only. No credential access or transaction submission. The deployment hash must be reviewed independently. */
export async function preparePayment(contractId:string,expectedWasmHash:string,payer:string,worker:string,amount:bigint,requireSavedRule=false){
    checkDeploymentInput(contractId,expectedWasmHash);validateAccount(payer,'payer',true);validateAccount(worker,'worker');calculate(amount,0,0);
    const server=new rpc.Server(RPC);await verifyDeployment(server,contractId,expectedWasmHash);
    const c=new Contract(contractId);
    const account=await server.getAccount(payer);
    const get=txFor(account,c,'get_rule',[Address.fromString(worker).toScVal()]);
    const read=await server.simulateTransaction(get);
    if(!rpc.Api.isSimulationSuccess(read)||!read.result)throw Error('Unable to read active rule.');
    const rule=decodeRule(read.result.retval); if(requireSavedRule&&rule===null)throw Error("No saved worker rule found. Ask the worker to save their rule; payment stopped.");
    const allocation=calculate(amount,rule?.savings_bps??0,rule?.cashout_bps??0);
    const pay=txFor(await server.getAccount(payer),c,'pay_checked',[Address.fromString(payer).toScVal(),Address.fromString(worker).toScVal(),nativeToScVal(amount,{type:'i128'}),encodeRule(rule)]);
    const sim=await server.simulateTransaction(pay);
    if(!rpc.Api.isSimulationSuccess(sim)||!sim.result)throw Error('Payment simulation refused. No transaction was sent.');
    const actual=scValToNative(sim.result.retval) as Allocation;
    if(actual.spendable!==allocation.spendable||actual.savings!==allocation.savings||actual.cashout!==allocation.cashout)throw Error('Simulation split does not match the reviewed rule.');
    await verifyDeployment(server,contractId,expectedWasmHash);
    const prepared=rpc.assembleTransaction(pay,sim).build();
    return {allocation,rule,ledger:sim.latestLedger,xdr:prepared.toXDR()};
}
/** Explicit read-only check. Does not submit, sign, or obtain credentials. */
export async function readSavedRule(contractId:string,expectedWasmHash:string,source:string,worker:string){
    checkDeploymentInput(contractId,expectedWasmHash);validateAccount(source,'source',true);validateAccount(worker,'worker');
    const server=new rpc.Server(RPC);await verifyDeployment(server,contractId,expectedWasmHash);
    const c=new Contract(contractId);const get=txFor(await server.getAccount(source),c,'get_rule',[Address.fromString(worker).toScVal()]);
    const read=await server.simulateTransaction(get);
    if(!rpc.Api.isSimulationSuccess(read)||!read.result)throw Error('Unable to read active rule.');
    const rule=decodeRule(read.result.retval);
    await verifyDeployment(server,contractId,expectedWasmHash);
    return {rule,ledger:read.latestLedger};
}
export async function prepareRule(contractId:string,expectedWasmHash:string,worker:string,rule:Rule|null){
    checkDeploymentInput(contractId,expectedWasmHash);validateAccount(worker,'worker',true);
    const c=new Contract(contractId);
    const args=[Address.fromString(worker).toScVal()];
    if(rule!==null){if(rule.savings===contractId||rule.cashout===contractId)throw Error('Cannot send funds into the split contract.');args.push(encodeRule(rule));}
    const server=new rpc.Server(RPC);await verifyDeployment(server,contractId,expectedWasmHash);
    const tx=txFor(await server.getAccount(worker),c,rule?'set_rule':'clear_rule',args);
    const sim=await server.simulateTransaction(tx);
    if(!rpc.Api.isSimulationSuccess(sim))throw Error('Rule simulation rejected. No transaction was sent.');
    await verifyDeployment(server,contractId,expectedWasmHash);
    const prepared=rpc.assembleTransaction(tx,sim).build();
    return {ledger:sim.latestLedger,xdr:prepared.toXDR()};
}
