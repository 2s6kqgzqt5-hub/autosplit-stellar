/** Experimental testnet integration. Disabled unless the deployment operator
 * has explicitly configured a verified origin and an approved sponsor. */
import {Address,StrKey,Networks,rpc,xdr} from '@stellar/stellar-sdk';
import {RPC,encodeRule,verifyDeployment,REVIEWED_WASM,checkedBps,type Rule} from './split.ts';
import {POOL,verifyPool,blendArgsForOwner,type SavingsAction} from './blend.ts';
import type {SmartAccountKit} from 'smart-account-kit';
export const ACCOUNT_HASH='c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1';
export const VERIFIER_HASH='e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76';
export const VERIFIER='CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F';
type Config={enabled:string|undefined,origin:string|undefined,relayer:string|undefined};
export function validatePasskeyConfig(c:Config,actualOrigin:string,secure:boolean){
 if(c.enabled!=='true'||!secure||!c.origin||c.origin!==actualOrigin||!c.origin.startsWith('https://'))throw Error('Passkey not enabled on this reviewed HTTPS origin.');
 if(!c.relayer)throw Error('No approved testnet fee sponsor configured.');
 const r=new URL(c.relayer);if(r.protocol!=='https:'||r.username||r.password||r.search||r.hash)throw Error('Invalid testnet sponsor URL.');
 return {origin:c.origin,relayer:r.toString()};
}
type Plan={target:string;method:'set_rule'|'clear_rule'|'submit';args:xdr.ScVal[];description:string;worker:string};
function address(id:string){return Address.fromString(id).toScVal();}
export function passkeyRule(worker:string,target:string,rule:Rule|null):Plan{
 if(!StrKey.isValidContract(worker)||!StrKey.isValidContract(target)||worker===target)throw Error('Invalid smart-account worker or split contract.');
 if(rule){checkedBps(rule.savings_bps,rule.cashout_bps);if(rule.savings===target||rule.cashout===target)throw Error('Cannot route savings or cash-out into the split contract.');}
 return {target,method:rule?'set_rule':'clear_rule',args:rule?[address(worker),encodeRule(rule)]:[address(worker)],description:rule?'Set savings '+rule.savings_bps/100+'% to '+rule.savings+' and cash-out '+rule.cashout_bps/100+'% to '+rule.cashout:'Clear rule: future payments go to worker.',worker};
}
export function passkeySavings(worker:string,amount:bigint,action:SavingsAction):Plan{
 if(!StrKey.isValidContract(worker))throw Error('Invalid passkey worker.');
 return {target:POOL,method:'submit',args:blendArgsForOwner(worker,amount,action),description:(action==='supply'?'Supply ':'Request withdrawal of ')+amount.toString()+' base units of test USDC; owned by worker.',worker};
}
export async function verifySmartAccountDependencies(server=new rpc.Server(RPC)){
 if((await server.getNetwork()).passphrase!==Networks.TESTNET)throw Error('Non-testnet RPC refused.');
 const key=xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({contract:Address.fromString(VERIFIER).toScAddress(),key:xdr.ScVal.scvLedgerKeyContractInstance(),durability:xdr.ContractDataDurability.persistent}));
 const v=await server.getLedgerEntries(key);
 if(v.entries.length!==1||v.entries[0].val.type!=='contractData'||Address.fromScAddress(v.entries[0].val.contractData.contract).toString()!==VERIFIER)throw Error('Expected testnet WebAuthn verifier missing.');
 const data=v.entries[0].val.contractData.val;if(data.type!=='scvContractInstance'||data.instance.executable.type!=='contractExecutableWasm'||Array.from(data.instance.executable.wasmHash.toXdrObject(),n=>n.toString(16).padStart(2,'0')).join('')!==VERIFIER_HASH)throw Error('Testnet WebAuthn verifier code changed.');
 const wasm=await server.getContractWasmByHash(ACCOUNT_HASH,'hex');
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(wasm))),n=>n.toString(16).padStart(2,'0')).join('');
 if(digest!==ACCOUNT_HASH)throw Error('Smart-account WASM identity changed.');
}
export async function initPasskey(c:Config,origin:string,secure:boolean){
 const reviewed=validatePasskeyConfig(c,origin,secure);
 await verifySmartAccountDependencies();
 const {SmartAccountKit,IndexedDBStorage}=await import('smart-account-kit');
 return new SmartAccountKit({rpcUrl:RPC,networkPassphrase:Networks.TESTNET,accountWasmHash:ACCOUNT_HASH,acceptedWasmHashes:[ACCOUNT_HASH],acceptedBirthWasmHashes:[ACCOUNT_HASH],webauthnVerifierAddress:VERIFIER,allowedOrigins:[reviewed.origin],relayerUrl:reviewed.relayer,storage:new IndexedDBStorage(),signatureExpirationLedgers:12});
}
/** Read/prepare only until the user's explicit passkey action. */
export async function preparePasskey(kit:SmartAccountKit,plan:Plan,server=new rpc.Server(RPC)){
 if(!kit.isConnected||kit.contractId!==plan.worker)throw Error('Connect the exact worker smart account.');
 if(plan.method==='submit'){if(plan.target!==POOL)throw Error('Unexpected savings pool.');await verifyPool(server);}
 else await verifyDeployment(server,plan.target,REVIEWED_WASM);
 const tx=await kit.execute(plan.target,plan.method,plan.args);
 if(!tx.simulation||!rpc.Api.isSimulationSuccess(tx.simulation))throw Error('Passkey operation simulation refused.');
 return tx;
}
