import {createRequire} from 'node:module';import {resolve} from 'node:path';import {readFileSync} from 'node:fs';
import {supervise} from './supervisor.mjs';import {makeReadAdapter} from '../keeper-oneshot/reader.mjs';
const out=o=>console.log(JSON.stringify(o,(_,v)=>typeof v==='bigint'?String(v):v));
try{
 const [pinPath,journalPath,sdkDir,maxFee,interval='30',polls='2880',...extra]=process.argv.slice(2);
 if(!pinPath||!journalPath||!sdkDir||!maxFee||extra.length||!/^[1-9]\d*$/.test(maxFee)||!/^\d+$/.test(interval)||!/^\d+$/.test(polls)||Number(interval)<5||Number(interval)>300)throw Error('Usage: node watch.mjs <pin.json> <existing journal.jsonl> <SDK package dir> <max fee stroops> [poll seconds 5-300] [poll count 1-2880]. DRY RUN ONLY.');
 const pin=JSON.parse(readFileSync(pinPath,'utf8').replace(/^\uFEFF/,''));const allowed=new Set(['vault','wasm','owner','deposit','keeper','rule','baseline','minDraw','maxDraw','totalCap','expires']);if(Object.keys(pin).some(k=>!allowed.has(k)))throw Error('unknown pin fields: use public reviewed configuration only (no secrets or endpoint)');
 const sdk=createRequire(resolve(sdkDir,'package.json'))('@stellar/stellar-sdk');const controller=new AbortController();process.once('SIGINT',()=>controller.abort());process.once('SIGTERM',()=>controller.abort());
 const r=await supervise({pin,sdk,adapter:makeReadAdapter(sdk),journalPath,maxFee,intervalMs:Number(interval)*1000,maxPolls:Number(polls),emit:out,signal:controller.signal});if(r.status==='PENDING_CUSTODY')process.exitCode=2;else if(r.reason!=='bounded polling session completed'&&r.reason!=='operator stop signal')process.exitCode=1;
}catch(e){out({mode:'DRY_RUN_ONLY',submissions:0,status:'STOPPED',reason:String(e.message)});process.exitCode=1;}
