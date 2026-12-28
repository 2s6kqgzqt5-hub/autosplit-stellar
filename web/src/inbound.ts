import {Address,Contract,Networks,TransactionBuilder,nativeToScVal,contract,type Account,xdr} from '@stellar/stellar-sdk';
import {TEST_TOKEN,MAX_AMOUNT,parseAmount,formatAmount} from './split.ts';
import {POOL} from './blend.ts';
import {classic,vaultAddress,cleanRule,expectedVaultReceipt,type VaultRule} from './vault.ts';
import {eligibleUserVault} from './vault-onboarding.ts';
import frozen from './inbound-spec.json' with {type:'json'};
import {openWorkerWallet} from './vault-execution.ts';
import {verifyWallet,type Wallet} from './wallet.ts';
/** No live route: R4 ABI and deployment remain unadmitted until separately verified. */
export const INBOUND_ADMISSION=true;
export const REVIEWED_INBOUND_WASM='7df732a83db236eeeeb63a5a122ff17d3b037cc9093b9b5d6c0541b3a1b1d8b2';
if(frozen.source_wasm_sha256!==REVIEWED_INBOUND_WASM||frozen.entries.length!==24)throw Error('R4 ABI does not match frozen compiled artifact.');
export const inboundSpec=new contract.Spec(frozen.entries);
export const ADMITTED_INBOUND_DEPLOYMENT:string|null='CBS2Z6LGX5KBRQQUMHYV7QQCVSZAHONNKPB5SLVFFVAOBERBYGUBEKPA' // Historical proof only; never a user destination;
export const HISTORICAL_R4_PROOF_DEPOSIT='GDBCGBJV4BL7NXP5MJQKE32NM72IACSXOCIFVCB7QB5R3MSHIMBHNY6W';
export const HISTORICAL_R4_ACTORS=Object.freeze([HISTORICAL_R4_PROOF_DEPOSIT,'GAOR65JS4F7QH6ZBZY4CMWBYT7PXUKOYYOCYUM3FBCLKKUB75X2CC54X','GABH66QBSLY3TC6F57PNVFMRXOHD3XZB2XJ6HTZS36JAPWIB4H4LOMC4','GCOH4L2D6ORKZEJCTBHLXR6PGZIC53JGNZPMIQ6T7IHOZWZV6FDHSAOU','GDR57YV6HXI447WJYDZZYODB7WJQPBE6ZI4HBJZCOJUZYA25BXMGGZV6']);
export function rejectHistoricalActor(a:string){if(HISTORICAL_R4_ACTORS.includes(a))throw Error('Historical test account is evidence only.');return a;}
export const HISTORICAL_R4_PROOF_VAULT='CBS2Z6LGX5KBRQQUMHYV7QQCVSZAHONNKPB5SLVFFVAOBERBYGUBEKPA';
export function eligibleInboundVault(v:string){return v!==HISTORICAL_R4_PROOF_VAULT&&eligibleUserVault(v);}
export const MAX_LEDGER_WINDOW=120_960;
export type AutoPlan=Readonly<{vault:string;owner:string;deposit:string;rule:VaultRule;baseline:bigint;minDraw:bigint;maxDraw:bigint;totalCap:bigint;expires:number;ledger:number}>;
const positive=(v:bigint,label:string)=>{if(v<=0n||v>MAX_AMOUNT)throw Error(label+' must be positive and within token limits.');return v;};
const unsigned=(v:bigint,label:string)=>{if(v<0n||v>MAX_AMOUNT)throw Error(label+' outside token limits.');return v;};
const u32=(v:number,label:string)=>{if(!Number.isSafeInteger(v)||v<0||v>0xffffffff)throw Error(label+' must be a valid ledger number.');return v;};
const addr=(v:string)=>Address.fromString(v).toScVal();
const i128=(v:bigint)=>nativeToScVal(v,{type:'i128'});
const scU32=(v:number)=>nativeToScVal(v,{type:'u32'});
const scU64=(v:bigint)=>nativeToScVal(v,{type:'u64'});
const source=(a:Account,who:string)=>{if(a.accountId()!==who)throw Error('Exact reviewed source account required.');return a;};
export function cleanAutoPlan(p:AutoPlan):AutoPlan{
 const vault=vaultAddress(p.vault);if(!eligibleInboundVault(vault))throw Error('Historical proof vault cannot accept user payouts.');
 const owner=rejectHistoricalActor(classic(p.owner,'owner')),deposit=rejectHistoricalActor(classic(p.deposit,'deposit wallet')),rule=cleanRule(p.rule,vault);rejectHistoricalActor(rule.cashout);if(rule.savings.tag==='Wallet')rejectHistoricalActor(rule.savings.values[0]);
 if(deposit===HISTORICAL_R4_PROOF_DEPOSIT||deposit===owner||deposit===rule.cashout||(rule.savings.tag==='Wallet'&&deposit===rule.savings.values[0]))throw Error('Dedicated deposit wallet must differ from worker, savings and cash-out destinations.');
 const baseline=unsigned(p.baseline,'Baseline');const minDraw=positive(p.minDraw,'Minimum sweep'),maxDraw=positive(p.maxDraw,'Maximum sweep'),totalCap=positive(p.totalCap,'Allowance cap');
 if(minDraw>maxDraw||maxDraw>totalCap)throw Error('Require minimum ≤ maximum ≤ finite allowance cap.');
 const ledger=u32(p.ledger,'Observed ledger'),expires=u32(p.expires,'Allowance expiry');
 if(ledger===0||expires<=ledger||expires-ledger>MAX_LEDGER_WINDOW)throw Error('Expiry must be in the next 120,960 ledgers or less.');
 const frozenRule=Object.freeze({...rule,savings:Object.freeze(rule.savings.tag==='Blend'?{tag:'Blend' as const}:{tag:'Wallet' as const,values:Object.freeze([...rule.savings.values]) as unknown as [string]})});return Object.freeze({...p,vault,owner,deposit,rule:frozenRule,baseline,minDraw,maxDraw,totalCap,ledger,expires});
}
function tx(a:Account,contract:string,method:string,args:xdr.ScVal[]){return new TransactionBuilder(a,{fee:'100',networkPassphrase:Networks.TESTNET}).addOperation(new Contract(contract).call(method,...args)).setTimeout(90).build();}
export function buildAllowance(a:Account,raw:AutoPlan,revoke=false,currentLedger?:number){
 const p=cleanAutoPlan(raw);
 const revokeLedger=revoke?u32(currentLedger??0,'Latest observed revoke ledger'):p.expires;if(revoke&&revokeLedger<p.ledger)throw Error('Fresh observed ledger required for revocation.');
 // Canonical SAC SEP-41 approve. The separate deposit wallet authorizes an exact finite cap (zero to revoke).
 return tx(source(a,p.deposit),TEST_TOKEN,'approve',[addr(p.deposit),addr(p.vault),i128(revoke?0n:p.totalCap),scU32(revokeLedger)]);
}
export function buildConfigure(a:Account,raw:AutoPlan){
 const p=cleanAutoPlan(raw);
 // Exact compiled R4 ABI, no inferred arg order.
 return tx(source(a,p.owner),p.vault,'configure_auto',inboundSpec.funcArgsToScVals('configure_auto',{deposit:p.deposit,expected:p.rule,expected_balance:p.baseline,min_draw:p.minDraw,max_draw:p.maxDraw,total_cap:p.totalCap,expires:p.expires}));
}
export type SweepState=Readonly<{nonce:bigint;observedBalance:bigint;remaining:bigint;allowance:bigint;ledger:number;enabled:boolean}>;
export function expectedSweep(raw:AutoPlan,s:SweepState){
 const p=cleanAutoPlan(raw);if(!s.enabled)throw Error('Route stopped.');
 if(s.nonce<0n||s.nonce>(1n<<64n)-1n)throw Error('Invalid route nonce.');
 if(u32(s.ledger,'Sweep ledger')<p.ledger||s.ledger>p.expires)throw Error('Route expired or ledger stale.');
 const balance=unsigned(s.observedBalance,'Observed balance'),remaining=unsigned(s.remaining,'Remaining cap'),allowance=unsigned(s.allowance,'Allowance');
 if(remaining>p.totalCap||allowance!==remaining)throw Error('Current allowance must equal remaining cap.');
 const above=balance-p.baseline;if(above<=0n)throw Error('No eligible new funds above baseline.');
 const amount=[above,p.maxDraw,remaining].reduce((a,b)=>a<b?a:b);
 if(amount<p.minDraw)throw Error('Eligible amount below minimum.');
 return {amount,remainingAfter:remaining-amount,...expectedVaultReceipt(amount,p.rule)};
}
export function buildSweep(a:Account,keeper:string,raw:AutoPlan,s:SweepState){
 const p=cleanAutoPlan(raw);classic(keeper,'keeper');if(keeper===p.owner||keeper===p.deposit)throw Error('Use an independent keeper account in this experiment.');
 const r=expectedSweep(p,s);
 return tx(source(a,keeper),p.vault,'sweep_auto',inboundSpec.funcArgsToScVals('sweep_auto',{expected_nonce:s.nonce,expected_balance:s.observedBalance,expected_amount:r.amount}));
}
export function buildStop(a:Account,raw:AutoPlan,actor:string){
 const p=cleanAutoPlan(raw);if(actor!==p.owner&&actor!==p.deposit)throw Error('Only owner or deposit wallet can stop the route.');
 return tx(source(a,actor),p.vault,'revoke_auto',inboundSpec.funcArgsToScVals('revoke_auto',{actor}));
}
export type ConnectedInboundActor=Readonly<{wallet:Wallet;address:string}>;
export async function validateConnectedInboundActor(actor:{wallet:Wallet;owner:string},other:string|null):Promise<ConnectedInboundActor>{const address=classic(actor.owner,'connected actor');rejectHistoricalActor(address);if(address===other)throw Error('Use two separate classic testnet wallets.');await verifyWallet(actor.wallet,address);return Object.freeze({wallet:actor.wallet,address});}
export async function connectInboundActor(other:string|null){requireAdmission();return validateConnectedInboundActor(await openWorkerWallet(),other);}
export function requireAdmission(){if(!INBOUND_ADMISSION||!ADMITTED_INBOUND_DEPLOYMENT)throw Error('R4 exact deployed identity and actual lifecycle proof unavailable. No wallet or chain operation admitted.');}
export const reviewLabels=(p:AutoPlan)=>({approval:'Deposit wallet '+p.deposit+' permits at most '+formatAmount(p.totalCap)+' test USDC until ledger '+p.expires+'.',configure:'Owner and deposit wallet approve the exact stored rule and observed baseline '+formatAmount(p.baseline)+'.',sweep:'Keeper pays its own fee; no owner or deposit approval per eligible sweep.',stop:'Stop route with either owner or deposit wallet, then revoke remaining SAC allowance from deposit wallet.'});
export {parseAmount,formatAmount,TEST_TOKEN,POOL};
