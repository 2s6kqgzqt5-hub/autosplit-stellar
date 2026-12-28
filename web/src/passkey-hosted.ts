/** Narrow TESTNET-only hosted passkey transport. No secret key, funding, sponsor or auto-submit. */
import {Address,Contract,Networks,Operation,StrKey,Transaction,TransactionBuilder,rpc,hash,nativeToScVal,xdr} from '@stellar/stellar-sdk';
import {ACCOUNT_HASH,VERIFIER,verifySmartAccountDependencies,passkeyRule} from './passkey.ts';
import {RPC,REVIEWED_WASM,verifyDeployment} from './split.ts';
import {verifyWallet,type Wallet,type Prepared,hashHex} from './wallet.ts';
export const HOST_ORIGIN='https://2s6kqgzqt5-hub.github.io';
export const HOST_RP='2s6kqgzqt5-hub.github.io';
export const HOST_PATH='/autosplit-stellar/passkey-wallet.html';
export const TARGET='CC6U4AKMXXBIJFS4NXLED24CKERPOBHRG3WB6RTLZW6ZHQOIFCW33MTR';
export const MAX_FEE=20_000_000n; // 2 test XLM maximum per envelope; displayed before wallet sign
const NET=Networks.TESTNET;
export type PublicCredential={credentialId:string;publicKey:Uint8Array;contractId:string};
export type Payload={func:xdr.HostFunction;auth:xdr.SorobanAuthorizationEntry[]};
export function assertHost(origin:string,path:string,secure:boolean,topLevel:boolean,search=''){if(!secure||!topLevel||origin!==HOST_ORIGIN||path!==HOST_PATH||search!=='')throw Error('Hosted testnet passkey is available only on the reviewed top-level HTTPS page. Localhost has its own separate demo.');}
function eq(a:{toXDR(format:'base64'):string},b:{toXDR(format:'base64'):string}){return a.toXDR('base64')===b.toXDR('base64');}
function byteEq(a:Uint8Array,b:Uint8Array){return a.length===b.length&&a.every((v,i)=>v===b[i]);}
function bytes64url(s:string){if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Invalid credential identifier.');const b=atob(s.replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0));}
function addressCred(a:xdr.SorobanAuthorizationEntry){const c=a.credentials;if(c.type==='sorobanCredentialsAddress')return c.address;if(c.type==='sorobanCredentialsAddressV2')return c.addressV2;throw Error('Unexpected source/delegated authorization.');}
function oneAddressAuth(p:Payload,actor:string,signed:boolean){if(p.auth.length!==1)throw Error('Expected exactly one authorization.');const a=p.auth[0],c=addressCred(a);if(Address.fromScAddress(c.address).toString()!==actor||a.rootInvocation.subInvocations.length!==0||(signed&&c.signature.type==='scvVoid'))throw Error('Wrong authorization actor, signature or invocation tree.');return {a,c};}
function createId(preimage:xdr.ContractIdPreimage){return StrKey.encodeContract(hash(xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({networkId:hash(new TextEncoder().encode(NET)),contractIdPreimage:preimage})).toXDR()));}
export function decodeDeployment(r:{relayerPayload?:{func:string;auth:string[]};signedTransaction?:unknown;submitResult?:unknown},credential:PublicCredential,deployer:string){if(!r.relayerPayload||r.signedTransaction||r.submitResult)throw Error('Expected only an unsigned external-fee-payer deployment payload.');const p={func:xdr.HostFunction.fromXDR(r.relayerPayload.func,'base64'),auth:r.relayerPayload.auth.map(a=>xdr.SorobanAuthorizationEntry.fromXDR(a,'base64'))};verifyCreate(p,credential,deployer);return p;}
export function verifyCreate(p:Payload,credential:PublicCredential,deployer:string){
 if(p.func.type!=='hostFunctionTypeCreateContractV2')throw Error('Expected account deployment only.');
 const create=p.func.createContractV2,pre=create.contractIdPreimage,wasm=create.executable;
 const cid=bytes64url(credential.credentialId),pk=credential.publicKey;
 if(pk.length!==65||pk[0]!==4||pre.type!=='contractIdPreimageFromAddress'||Address.fromScAddress(pre.fromAddress.address).toString()!==deployer||!byteEq(pre.fromAddress.salt.toBytes(),hash(cid))||createId(pre)!==credential.contractId||wasm.type!=='contractExecutableWasm'||xdr.encodeBytes(wasm.wasmHash.toBytes(),'hex')!==ACCOUNT_HASH)throw Error('Wrong deployment account, salt, or executable.');
 const args=create.constructorArgs,signers=args[0]?.type==='scvVec'?args[0].vec:undefined;
 const signer=signers?.length===1&&signers[0].type==='scvVec'?signers[0].vec:undefined;
 const key=new Uint8Array(pk.length+cid.length);key.set(pk);key.set(cid,pk.length);
 if(args.length!==2||!signer||signer.length!==3||signer[0].type!=='scvSymbol'||signer[0].sym.toString()!=='External'||signer[1].type!=='scvAddress'||Address.fromScAddress(signer[1].address).toString()!==VERIFIER||signer[2].type!=='scvBytes'||!byteEq(signer[2].bytes.toBytes(),key)||args[1].type!=='scvMap'||args[1].map?.length!==0)throw Error('Wrong passkey-only constructor signer or policy.');
 const {a}=oneAddressAuth(p,deployer,true),f=a.rootInvocation.function;if(f.type!=='sorobanAuthorizedFunctionTypeCreateContractV2HostFn'||!eq(f.createContractV2HostFn,create))throw Error('Deployment authorization differs from reviewed creation.');
}
export function samplePlan(account:string,payer:string){return passkeyRule(account,TARGET,{savings:account,cashout:payer,savings_bps:2000,cashout_bps:1000});}
export function accountExecute(account:string,payer:string){const plan=samplePlan(account,payer),o=new Contract(account).call('execute',Address.fromString(TARGET).toScVal(),nativeToScVal('set_rule',{type:'symbol'}),xdr.ScVal.scvVec(plan.args));if(o.body.type!=='invokeHostFunction')throw Error('Unsupported execute operation.');return o.body.invokeHostFunctionOp.hostFunction;}
export function verifyRule(p:Payload,account:string,payer:string,signed:boolean){const expected=accountExecute(account,payer);if(!eq(p.func,expected)||p.func.type!=='hostFunctionTypeInvokeContract')throw Error('Rule invocation differs from reviewed sample.');const {a}=oneAddressAuth(p,account,signed),f=a.rootInvocation.function;if(f.type!=='sorobanAuthorizedFunctionTypeContractFn'||!eq(f.contractFn,p.func.invokeContract))throw Error('Rule authorization root differs from exact account execute.');}
export function extractPayload(tx:Transaction):Payload{const o=tx.operations[0];if(tx.operations.length!==1||o.type!=='invokeHostFunction'||o.source!==undefined)throw Error('Expected one host function with no source override.');return {func:o.func,auth:o.auth??[]};}
export function samePayload(a:Payload,b:Payload){return eq(a.func,b.func)&&a.auth.length===b.auth.length&&a.auth.every((v,i)=>eq(v,b.auth[i]));}
export function assertAuthExpiry(p:Payload,latest:number){for(const a of p.auth){const c=addressCred(a);if(c.signatureExpirationLedger<=latest+2)throw Error('Authorization expires too soon. No submission.');}}
export function assertPrepared(tx:Transaction,p:Payload,source:string,deployer:string){if(!StrKey.isValidEd25519PublicKey(source)||source===deployer||tx.source!==source||tx.signatures.length||BigInt(tx.fee)<=0n||BigInt(tx.fee)>MAX_FEE||!samePayload(extractPayload(tx),p))throw Error('Source, fee or exact authorization changed.');}
export async function verifyPins(server=new rpc.Server(RPC)){await verifySmartAccountDependencies(server);await verifyDeployment(server,TARGET,REVIEWED_WASM);}
/** Rebuild only the fee-paying envelope from the connected wallet sequence, preserving the exact signed authorization. */
export async function prepareExternal(w:Wallet,source:string,deployer:string,p:Payload,review:string,validatePayload:()=>void,server=new rpc.Server(RPC)):Promise<Prepared>{
 if(!StrKey.isValidEd25519PublicKey(source)||source===deployer)throw Error('Choose your own funded TESTNET wallet; never use the shared deployer.');
 validatePayload();await verifyWallet(w,source);await verifyPins(server);
 const raw=new TransactionBuilder(await server.getAccount(source),{fee:'100',networkPassphrase:NET}).addOperation(Operation.invokeHostFunction({func:p.func,auth:p.auth})).setTimeout(90).build();
 const sim=await server.simulateTransaction(raw,undefined,'enforce');if(!rpc.Api.isSimulationSuccess(sim)||!sim.result||'restorePreamble' in sim)throw Error('Signed-authorization simulation refused or archived state needs independent restoration.');
 const ext=sim.transactionData.build().ext;if(ext.type==='resourceExt'&&ext.resourceExt.archivedSorobanEntries.length)throw Error('Archived entries need a separately authorized restoration.');
 const tx=rpc.assembleTransaction(raw,sim).build();assertAuthExpiry(p,sim.latestLedger);assertPrepared(tx,p,source,deployer);
 const x=tx.toXDR(),expires=Math.min(Date.now()+60_000,Number(tx.timeBounds?.maxTime??0)*1000);if(!Number.isFinite(expires)||expires<=Date.now())throw Error('Review expired.');
 return {xdr:x,signer:source,review:review+' | maximum test XLM fee: '+(Number(tx.fee)/10_000_000).toFixed(7)+' | exact hash: '+hashHex(tx),expires,validate:async()=>{validatePayload();await verifyPins(server);assertAuthExpiry(p,(await server.getLatestLedger()).sequence);assertPrepared(tx,p,source,deployer);}};
}
