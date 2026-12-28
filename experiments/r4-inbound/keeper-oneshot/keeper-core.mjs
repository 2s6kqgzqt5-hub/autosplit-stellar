import assert from 'node:assert/strict';
export const NETWORK='Test SDF Network ; September 2015';
export const ASSET='CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU';
export const POOL='CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF';
export const WASM='7df732a83db236eeeeb63a5a122ff17d3b037cc9093b9b5d6c0541b3a1b1d8b2';
export const MAX=(1n<<127n)-1n;
const integer=(v)=>{if(typeof v==='number'&&!Number.isSafeInteger(v))throw Error('unsafe integer');if(!/^(0|[1-9]\d*)$/.test(String(v)))throw Error('invalid unsigned integer');return BigInt(v)};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const canonicalRule=r=>{if(!r||!r.savings||!['Blend','Wallet'].includes(r.savings.tag)||typeof r.cashout!=='string'||!Number.isInteger(r.savings_bps)||!Number.isInteger(r.cashout_bps)||r.savings_bps<0||r.cashout_bps<0||r.savings_bps+r.cashout_bps>10000)throw Error('invalid rule');return {savings:r.savings.tag==='Blend'?{tag:'Blend'}:{tag:'Wallet',values:[r.savings.values?.[0]]},savings_bps:r.savings_bps,cashout:r.cashout,cashout_bps:r.cashout_bps}};
export function prepare(pin,s,previous=null){
 try{
  if(s.network!==NETWORK||s.asset!==ASSET||s.pool!==POOL||s.vault!==pin.vault||pin.wasm!==WASM||s.wasm!==WASM||s.owner!==pin.owner||s.deposit!==pin.deposit||s.keeper!==pin.keeper||s.keeper===s.owner||s.keeper===s.deposit||s.owner===s.deposit)throw Error('identity/source mismatch');
  if(!Array.isArray(s.ledgers)||s.ledgers.length<2||s.ledgers.some(v=>!Number.isSafeInteger(v)||v<=0)||Math.max(...s.ledgers)!==Math.min(...s.ledgers))throw Error('mixed/stale ledger');
  const ledger=s.ledgers[0];if(!Number.isFinite(s.readAt)||!Number.isFinite(s.closeAt)||s.readAt-s.closeAt>60_000||s.closeAt-s.readAt>5_000)throw Error('stale ledger close time');
  if(previous?.status==='UNKNOWN'||previous?.status==='PENDING')throw Error('prior submission unresolved; verify exact hash before retry');
  if(previous?.nonce!==undefined&&integer(s.nonce)<=integer(previous.nonce))throw Error('already prepared/settled nonce; no repeat');
  if(s.enabled!==true)throw Error('route disabled');
  for(const key of ['baseline','minDraw','maxDraw','totalCap','expires'])if(integer(s[key])!==integer(pin[key]))throw Error('policy rewrite '+key);
  if(!eq(canonicalRule(s.rule),canonicalRule(pin.rule)))throw Error('saved rule changed');
  const [baseline,min,max,cap,expires,balance,remaining,allowance,nonce]=['baseline','minDraw','maxDraw','totalCap','expires','balance','remaining','allowance','nonce'].map(k=>integer(s[k]));
  if([baseline,min,max,cap,balance,remaining,allowance].some(v=>v>MAX)||nonce>(1n<<64n)-1n||expires>0xffffffffn||min<=0n||max<min||cap<max||remaining>cap)throw Error('invalid cap/policy');
  if(BigInt(ledger)>expires)throw Error('route expired');if(allowance!==remaining)throw Error('allowance changed/revoked');if(balance<baseline)throw Error('protected baseline violated');
  const draw=[balance-baseline,max,remaining].reduce((a,b)=>a<b?a:b);if(draw<min)throw Error('underfunded/below minimum');
  const r=canonicalRule(s.rule);const savings=draw*BigInt(r.savings_bps)/10000n,cashout=draw*BigInt(r.cashout_bps)/10000n;
  return {status:'PREPARED_ONLY',method:'sweep_auto',args:[String(nonce),String(balance),String(draw)],ledger,allocation:{spendable:String(draw-savings-cashout),savings:String(savings),cashout:String(cashout)},remainingAfter:String(remaining-draw),source:pin.keeper,origin:'GENERIC_DEDICATED_BALANCE_NOT_AIRTM_PROVEN'};
 }catch(error){return {status:'DECLINE',reason:String(error.message)}}
}



