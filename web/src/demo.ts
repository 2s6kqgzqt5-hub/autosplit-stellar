import {calculate,checkedBps} from './split.ts';
export type Demo = {payer:bigint;worker:bigint;savings:bigint;cashout:bigint;count:number;s:number;c:number};
export const newDemo=():Demo=>({payer:500_0000000n,worker:0n,savings:0n,cashout:0n,count:0,s:2000,c:1000});
export function demoRule(d:Demo,s:number,c:number):Demo {checkedBps(s,c);return {...d,s,c};}
export function demoPay(d:Demo,n:bigint):Demo {
  if(n>d.payer)throw Error('Demo payer balance is too small. No balance changed.');
  const a=calculate(n,d.s,d.c);
  return {...d,payer:d.payer-n,worker:d.worker+a.spendable,savings:d.savings+a.savings,cashout:d.cashout+a.cashout,count:d.count+1};
}
