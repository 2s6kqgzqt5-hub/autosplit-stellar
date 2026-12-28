import {Address,Networks,Operation,StrKey,Transaction,TransactionBuilder,hash,rpc,xdr,scValToNative} from '@stellar/stellar-sdk';
import {classic,vaultAddress,vaultSpec,VAULT_WASM,assembleReview,readVault,ledgerSpan,cleanRule,sameVaultRule} from './vault.ts';
import {TEST_TOKEN,RPC} from './split.ts';
import {POOL,verifyPool} from './blend.ts';
import {checkReceipt} from './wallet.ts';
import type {StoragePort} from './custody.ts';
export type CodeProof=Readonly<{uploadHash:string;uploadLedger:number;independentEvidenceSha256:string}>;
/** Neither a query nor a claimed deployment address is an admission credential. */
export const FRESH_WORKER_ADMISSION=true;
export const FRESH_PAYMENT_ADMISSION=true; // Independently verified R3 payment and owner withdrawal, exact historical source proof.
export const PROVEN_CODE_UPLOAD:CodeProof|null=Object.freeze({uploadHash:'2d25d3320e56423bf29a6bec163d2c587ad482471a452543277771b7f84bd5c7',uploadLedger:6493434,independentEvidenceSha256:'fa344d47625e769b6c0a298dc1171b84167bc01c8c892e77ca87b35c91b993eb'});
export type OwnerLifecycleProof=Readonly<{vault:string;owner:string;constructorHash:string;constructorLedger:number;ruleHash:string;ruleLedger:number;independentEvidenceSha256:string}>;
export const PROVEN_OWNER_LIFECYCLE:OwnerLifecycleProof|null=Object.freeze({vault:'CBGLASKZOEHRUWGASIWNPNTOQCRDHZHQCSVU3XESOG6CRUQAV57JBEV7',owner:'GALOROIQB6P6KZDQW6PTPLBZBMTHSX53PMRPPZBT2AYC2COMERTZDUEP',constructorHash:'9120f83dbbd362fef366f2270b3e93b5ec7ca75cbcc5d874244597012df6fb06',constructorLedger:6493559,ruleHash:'4afe3c8bf109b84f1c0e291f57a0937b9ff1133623c84382ed430204684430f2',ruleLedger:6493561,independentEvidenceSha256:'11da6bc74e5d568d013bc958e0902790d662be55f15afc84dd0efdbc5c40df14'});
/** Disposable historical proof instances are NEVER eligible as user vaults. */
export const HISTORICAL_TEST_VAULTS=Object.freeze(['CAP76L3B5TO6KOXHEBWKHF44ISDWZQ3SCRLVQSVD4C44TPMZ6GFMLQJW','CBGLASKZOEHRUWGASIWNPNTOQCRDHZHQCSVU3XESOG6CRUQAV57JBEV7']);
export function eligibleUserVault(v:string){return !HISTORICAL_TEST_VAULTS.includes(v);}
/** Actual historical lifecycle, not user wallet-extension acceptance. */
export const PROVEN_PAYMENT_LIFECYCLE=Object.freeze({vault:'CBGLASKZOEHRUWGASIWNPNTOQCRDHZHQCSVU3XESOG6CRUQAV57JBEV7',payer:'GBN3NXTBSYLI6NQVM5EAB25KGIP2ET7VH3TKC5TASY3GWN2LN477W3EW',cashout:'GDQ5UYPKRS5CM2GIFNVIBYJ7I24ZXLY7YT4EXVHYQ7WKA3NQJHNREOCF',payHash:'789e7454a5019cf7e119e19602cfeef60aadad436667d9deeb2ddaf36dd775bc',payLedger:6493563,withdrawHashes:Object.freeze(['4d79f4ce69f8a30b30b4d3b949d8d8ee5f0d594f4ca3e4362bf06260ee43408b','67fd8cea7ee785b2bc3e669f99f39f01f19b39a75f214229a317c62590a6e5bf']),withdrawLedgers:Object.freeze([6493565,6493568]),evidenceSha256:'11da6bc74e5d568d013bc958e0902790d662be55f15afc84dd0efdbc5c40df14'});
const hex=(a:Uint8Array)=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');
const bytes=(s:string)=>Uint8Array.from(s.match(/../g)!.map(n=>parseInt(n,16)));
const wasm=bytes(VAULT_WASM);
const validHash=(v:string)=>/^[a-f0-9]{64}$/.test(v);
export function verifyCodeProofShape(p:CodeProof){if(!p||!validHash(p.uploadHash)||!validHash(p.independentEvidenceSha256)||!Number.isSafeInteger(p.uploadLedger)||p.uploadLedger<=0)throw Error('Independent code-upload proof missing or invalid.');}
export async function verifyUploadedCode(proof:CodeProof,server=new rpc.Server(RPC)){
 verifyCodeProofShape(proof);
 if((await server.getNetwork()).passphrase!==Networks.TESTNET)throw Error('Reviewed code must be on Stellar TESTNET.');
 const receipt=await checkReceipt(proof.uploadHash,server);
 if(receipt.status!=='SUCCESS'||receipt.ledger!==proof.uploadLedger||!receipt.envelopeXdr)throw Error('Exact reviewed code upload receipt not verified.');
 const tx=TransactionBuilder.fromXDR(receipt.envelopeXdr.toXDR('base64'),Networks.TESTNET);
 if(!(tx instanceof Transaction)||tx.operations.length!==1||tx.signatures.length===0)throw Error('Exact signed upload envelope required.');
 const op=tx.operations[0];
 if(op.type!=='invokeHostFunction'||op.func.type!=='hostFunctionTypeUploadContractWasm'||hex(hash(op.func.wasm))!==VAULT_WASM)throw Error('Receipt does not upload the reviewed R3 WASM.');
 const key=xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({hash:wasm}));
 const opening=await server.getLedgerEntries(key);
 if(opening.entries.length!==1)throw Error('Reviewed WASM code not available; deploy unavailable. No implicit upload/restore.');
 const entry=opening.entries[0].val;
 if(entry.type!=='contractCode'||hex(entry.contractCode.hash.toXdrObject())!==VAULT_WASM||hex(hash(entry.contractCode.code))!==VAULT_WASM)throw Error('Uploaded code bytes/hash do not match reviewed R3.');
 const poolLedger=await verifyPool(server);
 const closing=await server.getLedgerEntries(key);
 const value=closing.entries[0]?.val;
 if(closing.entries.length!==1||value?.type!=='contractCode'||hex(value.contractCode.hash.toXdrObject())!==VAULT_WASM||hex(hash(value.contractCode.code))!==VAULT_WASM)throw Error('Reviewed code availability changed.');
 const [minLedger,ledger]=ledgerSpan([opening.latestLedger,poolLedger,closing.latestLedger]);
 return {proof,ledger,minLedger};
}
export function constructorArgs(owner:string){return vaultSpec.funcArgsToScVals('__constructor',{owner:classic(owner,'worker owner'),asset:TEST_TOKEN,pool:POOL});}
export function predictedVault(owner:string,salt:Uint8Array){
 classic(owner,'worker owner');if(salt.length!==32)throw Error('Deployment salt must contain 32 bytes.');
 const preimage=xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({address:Address.fromString(owner).toScAddress(),salt}));
 return StrKey.encodeContract(hash(xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({networkId:hash(new TextEncoder().encode(Networks.TESTNET)),contractIdPreimage:preimage})).toXDR()));
}
export function buildOwnVaultDeploy(account:Awaited<ReturnType<rpc.Server['getAccount']>>,owner:string,salt:Uint8Array){
 if(account.accountId()!==classic(owner,'worker owner'))throw Error('Deployment account does not match worker.');
 const vault=predictedVault(owner,salt);
 const tx=new TransactionBuilder(account,{fee:'100',networkPassphrase:Networks.TESTNET}).addOperation(Operation.createCustomContract({address:Address.fromString(owner),wasmHash:wasm,salt,constructorArgs:constructorArgs(owner)})).setTimeout(90).build();
 return {tx,vault};
}
/** One atomic constructor; no separate initialize function exists. Read-only unsigned simulation only. */
export async function prepareOwnVault(owner:string,salt:Uint8Array,proof:CodeProof,server=new rpc.Server(RPC)){
 const first=await verifyUploadedCode(proof,server),{tx,vault}=buildOwnVaultDeploy(await server.getAccount(owner),owner,salt);
 const sim=await server.simulateTransaction(tx);
 if(!rpc.Api.isSimulationSuccess(sim)||!sim.result||('restorePreamble' in sim&&sim.restorePreamble)||scValToNative(sim.result.retval)!==vault)throw Error('Constructor simulation refused or returned a different predicted vault. No transaction sent.');
 const last=await verifyUploadedCode(proof,server);ledgerSpan([first.minLedger,first.ledger,sim.latestLedger,last.minLedger,last.ledger]);
 return {vault,owner,salt:new Uint8Array(salt),...assembleReview(tx,sim),ledger:sim.latestLedger,validate:()=>verifyUploadedCode(proof,server)};
}
export const OWN_VAULT_INTENT='autosplit.testnet.ownvault.intent.v1';
export type OwnVaultIntent={version:1;hash:string;owner:string;vault:string;created:number};
export function readOwnIntent(s:StoragePort):OwnVaultIntent|null{
 const raw=s.getItem(OWN_VAULT_INTENT);if(raw===null)return null;const p=JSON.parse(raw) as OwnVaultIntent;
 if(p.version!==1||!validHash(p.hash)||!Number.isSafeInteger(p.created)||p.created<=0)throw Error('Own-vault deployment journal invalid.');
 classic(p.owner,'worker owner');vaultAddress(p.vault);return p;
}
export function beginOwnIntent(s:StoragePort,p:{hash:string;owner:string;vault:string}){
 if(readOwnIntent(s))throw Error('Previous own-vault deployment intent unresolved.');
 const value={version:1 as const,hash:p.hash,owner:classic(p.owner,'worker owner'),vault:vaultAddress(p.vault),created:Date.now()};if(!validHash(value.hash))throw Error('Exact deployment hash missing.');
 s.setItem(OWN_VAULT_INTENT,JSON.stringify(value));if(readOwnIntent(s)?.hash!==p.hash)throw Error('Could not persist deployment intent; no transaction sent.');
}
export async function reconcileOwnIntent(s:StoragePort,proof:CodeProof,server=new rpc.Server(RPC)){
 const p=readOwnIntent(s);if(!p)throw Error('No recorded own-vault deployment intent.');
 const receipt=await checkReceipt(p.hash,server);
 if(receipt.status!=='SUCCESS'&&receipt.status!=='FAILED')throw Error('Deployment outcome not verified. No retry.');
 if(!receipt.envelopeXdr)throw Error('Exact constructor receipt envelope missing.');const tx=TransactionBuilder.fromXDR(receipt.envelopeXdr.toXDR('base64'),Networks.TESTNET);if(!(tx instanceof Transaction)||tx.signatures.length===0)throw Error('Exact signed constructor envelope required.');assertConstructorBody(tx,p.owner,p.vault);
 if(receipt.status==='FAILED')return {intent:p,status:'FAILED' as const};
 if(receipt.returnValue&&scValToNative(receipt.returnValue)!==p.vault)throw Error('Constructor receipt return value does not match predicted vault.');
 await verifyUploadedCode(proof,server);const state=await readVault(p.vault,p.owner,p.owner,server);
 if(state.identity.vault!==p.vault||state.identity.owner!==p.owner)throw Error('Deployed vault identity does not match worker.');
 return {intent:p,status:'SUCCESS' as const,state};
}
export function clearOwnIntent(s:StoragePort,hash:string){if(readOwnIntent(s)?.hash!==hash)return false;s.removeItem(OWN_VAULT_INTENT);return readOwnIntent(s)===null;}


export function assertConstructorBody(tx:Transaction,owner:string,vault:string){
 if(tx.source!==owner||tx.operations.length!==1)throw Error('Unexpected deployment source/operation.');
 const op=tx.operations[0];
 if(op.type!=='invokeHostFunction'||(op.source!==undefined&&op.source!==owner)||op.func.type!=='hostFunctionTypeCreateContractV2')throw Error('Expected one atomic create-contract-v2 constructor.');
 const c=op.func.createContractV2,pre=c.contractIdPreimage;
 if(c.executable.type!=='contractExecutableWasm'||hex(c.executable.wasmHash.toXdrObject())!==VAULT_WASM||pre.type!=='contractIdPreimageFromAddress'||Address.fromScAddress(pre.fromAddress.address).toString()!==owner)throw Error('Constructor WASM or worker source changed.');
 if(predictedVault(owner,pre.fromAddress.salt.toXdrObject())!==vault||c.constructorArgs.length!==3||c.constructorArgs.some((x,i)=>x.toXDR('base64')!==constructorArgs(owner)[i].toXDR('base64')))throw Error('Constructor owner, asset, pool or derived vault changed.');
 return c;
}





/** Historical constructor and owner set_rule prove only owner setup, never economic payment or withdrawal. */
export async function verifyOwnerLifecycle(p:OwnerLifecycleProof,code:CodeProof,server=new rpc.Server(RPC)){
 if(!p||!validHash(p.constructorHash)||!validHash(p.ruleHash)||!validHash(p.independentEvidenceSha256)||!Number.isSafeInteger(p.constructorLedger)||!Number.isSafeInteger(p.ruleLedger)||p.constructorLedger<=code.uploadLedger||p.ruleLedger<p.constructorLedger)throw Error('Independent owner lifecycle proof missing or invalid.');
 classic(p.owner,'worker owner');vaultAddress(p.vault);await verifyUploadedCode(code,server);
 const deployment=await checkReceipt(p.constructorHash,server);
 if(deployment.status!=='SUCCESS'||deployment.ledger!==p.constructorLedger||!deployment.envelopeXdr)throw Error('Exact successful constructor receipt missing.');
 const deployTx=TransactionBuilder.fromXDR(deployment.envelopeXdr.toXDR('base64'),Networks.TESTNET);
 if(!(deployTx instanceof Transaction)||deployTx.signatures.length===0)throw Error('Signed constructor receipt envelope required.');assertConstructorBody(deployTx,p.owner,p.vault);
 if(deployment.returnValue&&scValToNative(deployment.returnValue)!==p.vault)throw Error('Constructor returned another vault.');
 const settled=await checkReceipt(p.ruleHash,server);
 if(settled.status!=='SUCCESS'||settled.ledger!==p.ruleLedger||!settled.envelopeXdr)throw Error('Exact successful owner rule receipt missing.');
 const ruleTx=TransactionBuilder.fromXDR(settled.envelopeXdr.toXDR('base64'),Networks.TESTNET);
 if(!(ruleTx instanceof Transaction)||ruleTx.source!==p.owner||ruleTx.signatures.length===0||ruleTx.operations.length!==1)throw Error('Expected owner-signed rule operation.');
 const op=ruleTx.operations[0];
 if(op.type!=='invokeHostFunction'||(op.source!==undefined&&op.source!==p.owner)||op.func.type!=='hostFunctionTypeInvokeContract')throw Error('Expected exact rule invocation.');
 const c=op.func.invokeContract;
 if(Address.fromScAddress(c.contractAddress).toString()!==p.vault||new TextDecoder().decode(c.functionName.bytes)!=='set_rule'||c.args.length!==1)throw Error('Rule receipt does not update the reviewed own vault.');
 const receiptRule=cleanRule(vaultSpec.funcResToNative('get_rule',c.args[0]),p.vault);
 const state=await readVault(p.vault,p.owner,p.owner,server);
 return {proof:p,receiptRule,state,ruleMatchesReceipt:sameVaultRule(receiptRule,state.rule)};
}



