import {mountInbound} from '../src/inbound-ui.ts';
import {fixture} from './inbound-fixture.ts';
const f=fixture(localStorage);
(globalThis as unknown as {inboundFixture:unknown}).inboundFixture={select:f.select,addresses:f.addresses,log:f.log,unknown:f.unknown,advance:f.advance};
mountInbound({admitted:()=>true,flow:f.flow,connect:f.connect,wallet:f.walletFor,copy:async s=>{(globalThis as unknown as {copiedInbound:string}).copiedInbound=s;}});
document.querySelector('header p:last-child')!.textContent='SYNTHETIC QA ONLY — do not use as live proof';
