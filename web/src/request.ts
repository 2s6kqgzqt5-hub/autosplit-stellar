import { StrKey } from '@stellar/stellar-sdk';
import { parseAmount, formatAmount, type Rule } from './split.ts';
export const REQUEST_CONTRACT='CC6U4AKMXXBIJFS4NXLED24CKERPOBHRG3WB6RTLZW6ZHQOIFCW33MTR';
export type PaymentRequest = {worker:string; amount:string|null};
export function requestWorker(value:string):string{
 if(!/^G[A-Z2-7]{55}$/.test(value)||!StrKey.isValidEd25519PublicKey(value))throw Error('Enter a valid public worker G-address.');
 return value;
}
function requestAmount(value:string):string{
 if(value.length>48)throw Error('Requested amount is too long.');
 return formatAmount(parseAmount(value)).replace(/0+$/,'').replace(/\.$/,'');
}
export function parsePaymentRequest(search:string):PaymentRequest|null{
 if(!search)return null;if(search.length>512)throw Error('Invalid or oversized payment request.');
 const q=new URLSearchParams(search);
 if([...q.keys()].some(k=>k!=='pay'&&k!=='amount'))throw Error('Unsupported payment request field.');
 if(q.getAll('pay').length!==1||q.getAll('amount').length>1)throw Error('Payment request needs exactly one worker and at most one amount.');
 const worker=requestWorker(q.get('pay')??'');const amount=q.has('amount')?requestAmount(q.get('amount')??''):null;
 return {worker,amount};
}
export function makePaymentRequest(base:string,worker:string,amount:string|null):string{
 const u=new URL(base);
 if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error('Share links require HTTPS or localhost.');
 if(u.username||u.password)throw Error('Unsupported link origin.');
 u.search='';u.hash='';u.searchParams.set('pay',requestWorker(worker));
 if(amount!==null)u.searchParams.set('amount',requestAmount(amount));
 return u.toString();
}
export function sameSavedRule(a:Rule,b:Rule|null):boolean{
 return b!==null&&a.savings===b.savings&&a.cashout===b.cashout&&a.savings_bps===b.savings_bps&&a.cashout_bps===b.cashout_bps;
}
/** Used as the prepared wallet guard before both sign and send; the contract also compares the rule atomically. */
export async function requireCurrentSavedRule(expected:Rule,read:()=>Promise<{rule:Rule|null}>):Promise<void>{
 const latest=await read();
 if(!sameSavedRule(expected,latest.rule))throw Error('Saved worker rule changed. Review and simulate again.');
}