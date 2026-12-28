/** Local, non-secret journal: persists an in-flight testnet hash before submit.
 * No signed envelope or secret is stored. A corrupted/unavailable journal blocks sends. */
export const JOURNAL='autosplit.testnet.pending.v1';
export type Pending={version:1;hash:string;created:number};
export type StoragePort=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const validHash=(h:unknown):h is string=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
export function readPending(s:StoragePort):Pending|null{
 const raw=s.getItem(JOURNAL);if(raw===null)return null;
 const p=JSON.parse(raw) as Pending;
 if(!p||p.version!==1||!validHash(p.hash)||!Number.isFinite(p.created)||p.created<=0)throw Error('Submission journal is invalid. Resolve it before another payment.');
 return p;
}
export function beginPending(s:StoragePort,hash:string):Pending {
 if(!validHash(hash))throw Error('Invalid transaction hash.');
 if(readPending(s))throw Error('Previous submission is unresolved. Check its transaction hash.');
 const record:Pending={version:1,hash,created:Date.now()};s.setItem(JOURNAL,JSON.stringify(record));
 if(readPending(s)?.hash!==hash)throw Error('Unable to persist submission receipt; nothing sent.');
 return record;
}
export function resolvePending(s:StoragePort,hash:string,status:string){
 if(status!=='SUCCESS'&&status!=='FAILED')return false;
 const old=readPending(s);if(!old||old.hash!==hash)return false;
 s.removeItem(JOURNAL);return readPending(s)===null;
}
