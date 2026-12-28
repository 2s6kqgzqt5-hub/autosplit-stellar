// Display-only view adapter. Source numeric text stays unchanged for accessibility and existing tests.
// No price, amount, rule, wallet or transaction writes.
const ids=['spend','save','cash','demoWorker','demoSavings','demoCashout'] as const;
const tidy=(value:string)=>/^\d+\.\d+$/.test(value) ? value.replace(/0+$/,'').replace(/\.$/,'') : value;
for(const id of ids){
 const source=document.getElementById(id);
 if(!source)continue;
 const label=document.createElement('strong');
 label.className='compact-amount';
 label.setAttribute('aria-hidden','true');
 source.classList.add('precise-amount');
 source.after(label);
 const update=()=>{const raw=source.textContent??'—';label.textContent=tidy(raw);label.title=raw;};
 new MutationObserver(update).observe(source,{childList:true,characterData:true,subtree:true});
 update();
}
// Only actual simulator result changes change the visual settlement state.
const result=document.getElementById('demoStatus'),rail=document.querySelector<HTMLElement>('.routing'),ledger=document.querySelector<HTMLElement>('.ledger');
if(result&&rail&&ledger){
 let previous=0;
 const displaySettlement=()=>{
  const count=Number((result.textContent??'').match(/(\d+) simulated payment\(s\)/)?.[1]??0);
  if(result.classList.contains('error'))return;
  ledger.dataset.settled=count>0?'true':'false';
  if(count>previous){rail.classList.remove('animate-route');requestAnimationFrame(()=>rail.classList.add('animate-route'));}
  else rail.classList.remove('animate-route');
  previous=count;
 };
 new MutationObserver(displaySettlement).observe(result,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['class']});
 displaySettlement();
}