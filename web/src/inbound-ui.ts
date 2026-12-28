import {TEST_TOKEN,INBOUND_ADMISSION,requireAdmission,connectInboundActor,parseAmount,MAX_LEDGER_WINDOW,cleanAutoPlan,type AutoPlan} from './inbound.ts';
import {checkedBps} from './split.ts';
import {classic,cleanRule,sameVaultRule,type VaultRule} from './vault.ts';
import {predictedVault} from './vault-onboarding.ts';
import {openTestnetWallet} from './vault-execution.ts';
import {browserFlow,InboundFlow} from './inbound-flow.ts';
import type {Input,AuthWallet,InboundState} from './inbound-chain.ts';
import type {Wallet} from './wallet.ts';
const e=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const v=(id:string)=>e<HTMLInputElement>(id).value.trim();
const b=(id:string)=>e<HTMLButtonElement>(id);
const text=(id:string,s:string)=>e(id).textContent=s;
function pct(id:string){const s=v(id);if(!/^\d{1,3}(\.\d{1,2})?$/.test(s))throw Error('Enter valid percentages.');return Math.round(Number(s)*100);}
export type UiPorts={admitted:()=>boolean;flow:InboundFlow;connect:(other:string|null)=>Promise<{address:string;wallet:Wallet}>;wallet:(actor:string)=>Promise<AuthWallet>;copy:(s:string)=>Promise<void>};
export function mountInbound(p:UiPorts){
 const {flow}=p;let owner='',deposit='',vault='',ruleSaved=false,plan:AutoPlan|null=null,state:InboundState|null=null,busy=false,phase:Input['phase']|null=null;let reviewInput:Input|null=null;let revision=0;
 const active=()=>p.admitted();
 function rule():VaultRule{return cleanRule({savings:v('mode')==='Blend'?{tag:'Blend'}:{tag:'Wallet',values:[v('savingAddress')]},savings_bps:pct('savingPct'),cashout_bps:pct('cashPct'),cashout:v('cashout')},vault);}
 function draw(){try{const s=pct('savingPct'),c=pct('cashPct');checkedBps(s,c);const fmt=(n:number)=>String(n/100)+'%';text('allocationText',[fmt(10000-s-c)+' spendable',fmt(s)+' savings',fmt(c)+' cash-out'].join(' · '));Array.from(e('allocation').children).forEach((x,i)=>(x as HTMLElement).style.width=([10000-s-c,s,c][i]/100)+'%');const min=parseAmount(v('minDraw')),max=parseAmount(v('maxDraw')),cap=parseAmount(v('totalCap'));if(min>max||max>cap)throw Error('Require minimum ≤ maximum ≤ finite cap.');if(!/^\d+$/.test(v('days'))||Number(v('days'))<1||Number(v('days'))*17280>MAX_LEDGER_WINDOW)throw Error('Choose 1–7 approximate days. Exact expiry is ledger-based.');text('policyStatus','Finite cap '+v('totalCap')+' test USDC. Actual expiry requires a verified current ledger and deposit baseline.');}
 catch(err){text('policyStatus',err instanceof Error?err.message:'Invalid draft.');if(/percent|total at most/i.test(String(err))){text('allocationText','Invalid allocation');Array.from(e('allocation').children).forEach(x=>(x as HTMLElement).style.width='0');}}e('savingAddressLabel').hidden=v('mode')!=='Wallet';}
 function pending(){try{return flow.pending!==null;}catch{return true;}}
 function refresh(){
  const enabled=active()&&!busy&&!flow.blocked(),haveVault=!!vault&&!!owner;
  b('connectOwner').disabled=!enabled;b('connectDeposit').disabled=!enabled||!haveVault||!ruleSaved;
  for(const id of ['savingPct','cashPct','minDraw','maxDraw','totalCap','days','mode','cashout','savingAddress'])e<HTMLInputElement>(id).disabled=!!state?.allowance||pending();let previous=false;try{previous=flow.reference?.owner===owner;}catch{previous=true;text('policyStatus','Stored own-vault reference invalid. Open the known address instead.');}b('newVault').disabled=!enabled||!owner||!!vault||previous;b('resumeAction').disabled=!enabled||!owner;b('reviewRule').disabled=!enabled||!haveVault;
  b('approveRoute').disabled=!enabled||!ruleSaved||!deposit||!haveVault||!!plan;
  b('configureRoute').disabled=!enabled||!plan||!state||state.allowance!==plan.totalCap||state.balance!==plan.baseline||state.ledger>=plan.expires||!sameVaultRule(state.rule,plan.rule)||!!state.auto?.enabled||!!flow.activation;
  b('depositAuth').hidden=!flow.needsDepositAuth;b('depositAuth').disabled=!enabled||!flow.needsDepositAuth;
  b('signAction').hidden=!flow.prepared||flow.hasSigned;b('signAction').disabled=!enabled||!flow.prepared||flow.hasSigned;
  b('sendAction').hidden=!flow.hasSigned;b('sendAction').disabled=!enabled||!flow.hasSigned;
  b('checkAction').hidden=!pending();b('checkAction').disabled=!active()||busy||!pending();b('discardAction').hidden=!(flow.prepared||flow.needsDepositAuth);b('discardAction').disabled=!enabled||!(flow.prepared||flow.needsDepositAuth);
  b('copyPayout').disabled=!enabled||!flow.activation;b('stopRoute').disabled=!enabled||!plan||!state?.auto?.enabled;
  b('revokeAllowance').disabled=!enabled||!plan||!state||state.allowance===0n;
  e('transactionPanel').hidden=!(flow.prepared||flow.needsDepositAuth||pending()||!!phase);
  if(!flow.activation)e<HTMLInputElement>('payout').value='';
 }
 function reset(){revision++;flow.invalidate();plan=null;ruleSaved=false;state=null;phase=null;draw();refresh();}
 for(const id of ['savingPct','cashPct','minDraw','maxDraw','totalCap','days','mode','cashout','savingAddress'])e(id).addEventListener('input',()=>{revision++;flow.invalidate();if(['savingPct','cashPct','mode','cashout','savingAddress'].includes(id))ruleSaved=false;if(!state?.allowance)plan=null;phase=null;draw();refresh();});
 async function act(f:()=>Promise<unknown>){if(busy)return;busy=true;refresh();try{if(!active())requireAdmission();await f();text('txStatus',flow.status);}catch(err){const m=err instanceof Error?err.message:'Operation refused.';text('policyStatus',m);text('txStatus',m);}finally{busy=false;refresh();}}
 const base=(ph:Input['phase']):Input=>({phase:ph,owner,vault,deposit:deposit||undefined});
 async function prepare(i:Input){const r=revision;phase=i.phase;reviewInput=i;const x=await flow.prepare(i,()=>revision===r);text('reviewTerms',x.summary);e('transactionPanel').hidden=false;e('transactionPanel').scrollIntoView({block:'start'});}
 b('connectOwner').onclick=()=>void act(async()=>{const x=await p.connect(deposit||null);if(owner&&owner!==x.address)throw Error('Wrong owner wallet; retain current owner.');owner=x.address;e<HTMLInputElement>('owner').value=owner;});
 b('connectDeposit').onclick=()=>void act(async()=>{const x=await p.connect(owner);if(plan&&deposit&&deposit!==x.address)throw Error('Wrong deposit wallet; retain current deposit.');deposit=x.address;e<HTMLInputElement>('deposit').value=deposit;});
 b('newVault').onclick=()=>void act(async()=>{const salt=crypto.getRandomValues(new Uint8Array(32));const predicted=predictedVault(owner,salt);await prepare({...base('deploy'),vault:predicted,salt});});
 b('resumeAction').onclick=()=>void act(async()=>{if(!owner)throw Error('Connect the owner first.');const r=await flow.resume(owner,v('resumeVault')||undefined);state=r.state;vault=state.vault;plan=r.plan;deposit=plan?.deposit||state.auto?.deposit||'';ruleSaved=!!state.rule;e<HTMLInputElement>('ownVault').value=vault;e<HTMLInputElement>('deposit').value=deposit;if(state.rule){e<HTMLSelectElement>('mode').value=state.rule.savings.tag;e<HTMLInputElement>('savingPct').value=String(state.rule.savings_bps/100);e<HTMLInputElement>('cashPct').value=String(state.rule.cashout_bps/100);e<HTMLInputElement>('cashout').value=state.rule.cashout;if(state.rule.savings.tag==='Wallet')e<HTMLInputElement>('savingAddress').value=state.rule.savings.values[0];}if(plan){e<HTMLInputElement>('minDraw').value=String(Number(plan.minDraw)/1e7);e<HTMLInputElement>('maxDraw').value=String(Number(plan.maxDraw)/1e7);e<HTMLInputElement>('totalCap').value=String(Number(plan.totalCap)/1e7);}draw();if(flow.activation)e<HTMLInputElement>('payout').value=await flow.copyableDeposit();text('keeperStatus',state.auto?.enabled?'Verified route state. Keeper service not verified or running.':plan&&state.allowance>0n?'Prior allowance recovered. Configure if terms still match, or revoke.':'No enabled route.');});b('reviewRule').onclick=()=>void act(()=>prepare({...base('rule'),rule:rule()}));
 b('approveRoute').onclick=()=>void act(async()=>{if(!owner||!vault||!deposit||!ruleSaved||plan)throw Error('Verify owner vault, saved rule and separate deposit wallet first.');const fresh=await flow.d.chain.read(vault,owner,deposit);if(!fresh.rule)throw Error('Save the actual rule first.');const draft=rule();const minDraw=parseAmount(v('minDraw')),maxDraw=parseAmount(v('maxDraw')),totalCap=parseAmount(v('totalCap'));if(!/^\d+$/.test(v('days'))||Number(v('days'))<1||Number(v('days'))>7)throw Error('Choose 1–7 days.');plan=cleanAutoPlan({vault,owner,deposit,rule:draft,baseline:fresh.balance,minDraw,maxDraw,totalCap,ledger:fresh.ledger,expires:fresh.ledger+Number(v('days'))*17280});try{await prepare({...base('approve'),plan});}catch(err){plan=null;throw err;}});
 b('configureRoute').onclick=()=>void act(()=>{if(!plan||state?.allowance!==plan.totalCap)throw Error('Exact finite allowance must be confirmed first.');return prepare({...base('configure'),plan});});
 b('depositAuth').onclick=()=>void act(async()=>{const w=await p.wallet(deposit);const x=await flow.captureDeposit(w);text('reviewTerms',x.summary);});
 b('signAction').onclick=()=>void act(async()=>{const x=flow.prepared;if(!x)throw Error('Review first.');await flow.sign(await p.wallet(x.actor));});
 b('sendAction').onclick=()=>void act(async()=>{const x=flow.prepared;if(!x)throw Error('Review expired.');await flow.send(await p.wallet(x.actor));});
 b('discardAction').onclick=()=>{if(flow.blocked()||busy)return;flow.invalidate();if(!state?.allowance)plan=null;phase=null;refresh();};b('checkAction').onclick=()=>void act(async()=>{const i=flow.pending;if(!i)throw Error('No exact receipt pending.');const status=await flow.reconcile();if(status!=='SUCCESS'&&status!=='FAILED')return;if(status==='FAILED'){if(i.input.phase==='approve')plan=null;return;}state=flow.state;if(!state)throw Error('Missing verified readback.');owner=state.owner;vault=state.vault;deposit=i.input.deposit||deposit;plan=i.input.plan||plan;ruleSaved=!!state.rule;e<HTMLInputElement>('owner').value=owner;e<HTMLInputElement>('deposit').value=deposit;e<HTMLInputElement>('ownVault').value=vault;if(flow.activation){e<HTMLInputElement>('payout').value=await flow.copyableDeposit();text('keeperStatus','Route configured and verified. Keeper service not verified or running.');}else if(i.input.phase==='stop')text('keeperStatus','Route stopped. Revoke remaining allowance separately.');else if(i.input.phase==='revoke'){text('keeperStatus','Allowance revoked.');if(!state.auto?.enabled)plan=null;}});
 b('copyPayout').onclick=()=>void act(async()=>{const address=await flow.copyableDeposit();await p.copy(address);text('policyStatus','Verified deposit address copied. Testnet only.');});
 b('stopRoute').onclick=()=>void act(()=>{if(!plan||!state?.auto?.enabled)throw Error('No verified active route.');return prepare({...base('stop'),plan,actor:v('stopActor')==='deposit'?deposit:owner});});
 b('revokeAllowance').onclick=()=>void act(()=>{if(!plan||!state||state.allowance===0n)throw Error('No verified remaining allowance.');return prepare({...base('revoke'),plan});});
 window.addEventListener('storage',()=>{if(flow.blocked())flow.invalidate();refresh();});
 text('asset',TEST_TOKEN);draw();refresh();
}
export function mountProduction(){mountInbound({admitted:()=>INBOUND_ADMISSION,flow:browserFlow(),connect:connectInboundActor,wallet:async actor=>{requireAdmission();await openTestnetWallet(actor);return await import('@stellar/varial-sdk');},copy:s=>navigator.clipboard.writeText(s)});}
mountProduction();
