import type {StoragePort} from './custody.ts';
export const PASSKEY_JOURNAL='autosplit.testnet.passkey.pending.v1';
export type PendingPasskey={v:1;intent:string;account:string;created:number;hash?:string};
const hex=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export function readPasskeyPending(s:StoragePort):PendingPasskey|null{
 const raw=s.getItem(PASSKEY_JOURNAL);if(raw===null)return null;const p=JSON.parse(raw) as PendingPasskey;
 if(p.v!==1||!hex(p.intent)||typeof p.account!=='string'||!p.account||!Number.isFinite(p.created)||(p.hash!==undefined&&!hex(p.hash)))throw Error('Passkey intent journal invalid; resolve before another action.');
 return p;
}
export function startPasskeyPending(s:StoragePort,intent:string,account:string){
 if(readPasskeyPending(s)||!hex(intent)||!account)throw Error('Passkey action pending or invalid. No new attempt.');
 const p:PendingPasskey={v:1,intent,account,created:Date.now()};s.setItem(PASSKEY_JOURNAL,JSON.stringify(p));if(readPasskeyPending(s)?.intent!==intent)throw Error('Unable to persist intent.');
}
export function bindPasskeyHash(s:StoragePort,intent:string,hash:string){
 const p=readPasskeyPending(s);if(!p||p.intent!==intent||!hex(hash))throw Error('Cannot bind relayer result.');
 s.setItem(PASSKEY_JOURNAL,JSON.stringify({...p,hash}));if(readPasskeyPending(s)?.hash!==hash)throw Error('Cannot persist hash.');
}
export function resolvePasskeyPending(s:StoragePort,hash:string,status:string){
 const p=readPasskeyPending(s);if(p?.hash!==hash||(status!=='SUCCESS'&&status!=='FAILED'))return false;s.removeItem(PASSKEY_JOURNAL);return readPasskeyPending(s)===null;
}
