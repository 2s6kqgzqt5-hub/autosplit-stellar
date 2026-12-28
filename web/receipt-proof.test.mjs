import test from 'node:test';
import assert from 'node:assert/strict';
import {recordedHorizonEvidence,RECORDED_HORIZON_HASH,RECORDED_HORIZON_LEDGER} from './src/receipt-proof.ts';
test('recorded proof exact successful hash AND ledger only',()=>{
 const r={hash:RECORDED_HORIZON_HASH,status:'SUCCESS',ledger:RECORDED_HORIZON_LEDGER};assert.equal(recordedHorizonEvidence(r).href,'./horizon-evidence/');assert.equal(recordedHorizonEvidence(r).destinationHref,'./destination-evidence/');
 for(const bad of [null,{...r,hash:'a'.repeat(64)},{...r,status:'FAILED'},{...r,status:'NOT_FOUND'},{...r,ledger:6493564},{...r,ledger:null},{...r,hash:r.hash.toUpperCase()},{...r,status:'success'}])assert.equal(recordedHorizonEvidence(bad),null);
});
