extern crate std;
use super::*;
use soroban_sdk::{testutils::{Address as _, Ledger as _, MockAuth, MockAuthInvoke, AuthorizedFunction, AuthorizedInvocation}, token};

#[contracttype]
#[derive(Clone)]
struct AllowanceKey {owner:Address,spender:Address}
#[contracttype]
struct FixtureAllowance {amount:i128,expires:u32}
#[contract]
struct FixtureToken;
#[contractimpl]
impl FixtureToken {
 pub fn balance(e:Env,id:Address)->i128 {e.storage().persistent().get(&id).unwrap_or(0)}
 pub fn mint(e:Env,id:Address,amount:i128){let b=Self::balance(e.clone(),id.clone());e.storage().persistent().set(&id,&(b+amount));}
 pub fn transfer(e:Env,from:Address,to:Address,amount:i128){from.require_auth();fixture_transfer(&e,&from,&to,amount);}
 pub fn approve(e:Env,from:Address,spender:Address,amount:i128,expiration_ledger:u32){from.require_auth();assert!(amount>=0&&expiration_ledger>=e.ledger().sequence());let k=AllowanceKey{owner:from,spender};e.storage().persistent().set(&k,&FixtureAllowance{amount,expires:expiration_ledger});}
 pub fn allowance(e:Env,from:Address,spender:Address)->i128{let k=AllowanceKey{owner:from,spender};let a:Option<FixtureAllowance>=e.storage().persistent().get(&k);match a{Some(v) if v.expires>=e.ledger().sequence()=>v.amount,_=>0}}
 pub fn transfer_from(e:Env,spender:Address,from:Address,to:Address,amount:i128){spender.require_auth();assert!(amount>0);let k=AllowanceKey{owner:from.clone(),spender};let mut a:FixtureAllowance=e.storage().persistent().get(&k).unwrap();assert!(a.expires>=e.ledger().sequence()&&a.amount>=amount);a.amount-=amount;e.storage().persistent().set(&k,&a);fixture_transfer(&e,&from,&to,amount);}

}
fn fixture_transfer(e:&Env,from:&Address,to:&Address,amount:i128){assert!(amount>=0);let b=FixtureToken::balance(e.clone(),from.clone());assert!(b>=amount);if from!=to{let t=FixtureToken::balance(e.clone(),to.clone());e.storage().persistent().set(from,&(b-amount));e.storage().persistent().set(to,&(t+amount));}}
#[contract]
struct FixturePool;
#[contracttype]
enum PoolKey { RejectSupply, Overdraw, Asset, Position(Address), NoCredit, TinyCredit }
#[contractimpl]
impl FixturePool {
 pub fn __constructor(e:Env,asset:Address,reject:bool,overdraw:bool,no_credit:bool) {e.storage().instance().set(&PoolKey::NoCredit,&no_credit);e.storage().instance().set(&PoolKey::Asset,&asset);e.storage().instance().set(&PoolKey::RejectSupply,&reject);e.storage().instance().set(&PoolKey::Overdraw,&overdraw);}
 pub fn position(e:Env,who:Address)->i128 {e.storage().persistent().get(&PoolKey::Position(who)).unwrap_or(0)}
 pub fn get_positions(e:Env,address:Address)->Positions {let mut supply=Map::new(&e);let p=Self::position(e.clone(),address);if p>0{supply.set(RESERVE_INDEX,p);} Positions{collateral:Map::new(&e),liabilities:Map::new(&e),supply}}
 pub fn get_reserve(e:Env,asset:Address)->Val{let mut cfg=Map::<Symbol,Val>::new(&e);cfg.set(symbol_short!("index"),RESERVE_INDEX.into_val(&e));cfg.set(symbol_short!("decimals"),7u32.into_val(&e));let mut r=Map::<Symbol,Val>::new(&e);r.set(symbol_short!("asset"),asset.into_val(&e));r.set(symbol_short!("config"),cfg.into_val(&e));let mut data=Map::<Symbol,Val>::new(&e);data.set(symbol_short!("b_rate"),1_000_000_000_000_i128.into_val(&e));r.set(symbol_short!("data"),data.into_val(&e));r.into_val(&e)}
 pub fn submit(e:Env,from:Address,spender:Address,to:Address,requests:Vec<Request>)->Positions{
  // Matches the production V2 auth boundary and pocket of fund flows; not full Blend interest math.
  spender.require_auth();if from!=spender {from.require_auth();}
  let a:Address=e.storage().instance().get(&PoolKey::Asset).unwrap();let t=token::Client::new(&e,&a);
  let own=e.current_contract_address();let key=PoolKey::Position(from.clone());let mut position:i128=e.storage().persistent().get(&key).unwrap_or(0);
  for req in requests.iter(){assert_eq!(req.address,a);assert!(req.amount>0);
   match req.request_type {
    0=>{assert!(!e.storage().instance().get::<_,bool>(&PoolKey::RejectSupply).unwrap());let transfer_amount=req.amount+if e.storage().instance().get::<_,bool>(&PoolKey::Overdraw).unwrap(){1}else{0};t.transfer(&spender,&own,&transfer_amount);if !e.storage().instance().get::<_,bool>(&PoolKey::NoCredit).unwrap(){position+=if e.storage().instance().get::<_,bool>(&PoolKey::TinyCredit).unwrap_or(false){1}else{req.amount};}},
    1=>{assert!(position>=req.amount);t.transfer(&own,&to,&req.amount);position-=req.amount;},
    _=>panic!("unexpected request type")
   }
  }
  e.storage().persistent().set(&key,&position);Self::get_positions(e,from)
 }
}
struct Fixture{e:Env, vault:Address,pool:Address,asset:Address,owner:Address,payer:Address,cash:Address,save:Address}
impl Fixture {
 fn new(reject:bool)->Self{Self::new_mode(reject,false,None)}
 fn new_mode(reject:bool,overdraw:bool,wasm:Option<&[u8]>)->Self{Self::new_full(reject,overdraw,false,wasm)}
 fn new_full(reject:bool,overdraw:bool,no_credit:bool,wasm:Option<&[u8]>)->Self{
  let e=Env::default();e.ledger().set_network_id(NETWORK_ID);
  // WASM creation invokes the constructor beneath the host deployment call. Only setup uses
  // non-root recording; actual payment and withdrawal tests replace it with exact auth trees.
  e.mock_all_auths_allowing_non_root_auth();let asset=Address::from_str(&e,ASSET_ID);e.register_at(&asset,FixtureToken,());
  let owner=Address::generate(&e);let payer=Address::generate(&e);let cash=Address::generate(&e);let save=Address::generate(&e);
  let pool=Address::from_str(&e,POOL_ID);e.register_at(&pool,FixturePool,(asset.clone(),reject,overdraw,no_credit));let args=(owner.clone(),asset.clone(),pool.clone());let vault=match wasm{Some(w)=>e.register(w,args),None=>e.register(PayVault,args)};
  FixtureTokenClient::new(&e,&asset).mint(&payer,&1000);
  Self{e,vault,pool,asset,owner,payer,cash,save}
 }
 fn c(&self)->PayVaultClient<'_>{PayVaultClient::new(&self.e,&self.vault)}
 fn b(&self)->(i128,i128,i128,i128,i128,i128){let t=token::Client::new(&self.e,&self.asset);(t.balance(&self.payer),t.balance(&self.owner),t.balance(&self.cash),t.balance(&self.save),t.balance(&self.vault),t.balance(&self.pool))}
 fn rule(&self,blend:bool)->Rule{Rule{savings:if blend{Savings::Blend}else{Savings::Wallet(self.save.clone())},savings_bps:2000,cashout:self.cash.clone(),cashout_bps:1000}}
 fn position(&self,who:&Address)->i128{FixturePoolClient::new(&self.e,&self.pool).position(who)}
 fn exact_payer_auth(&self,r:&Rule,blend:bool){
  let target=if blend {&self.vault}else{&self.save};
  self.e.mock_auths(&[MockAuth{address:&self.payer,invoke:&MockAuthInvoke{
   contract:&self.vault,fn_name:"pay_checked",args:(&self.payer,500_i128,r).into_val(&self.e),
   sub_invokes:&[
    MockAuthInvoke{contract:&self.asset,fn_name:"transfer",args:(&self.payer,&self.owner,350_i128).into_val(&self.e),sub_invokes:&[]},
    MockAuthInvoke{contract:&self.asset,fn_name:"transfer",args:(&self.payer,&self.cash,50_i128).into_val(&self.e),sub_invokes:&[]},
    MockAuthInvoke{contract:&self.asset,fn_name:"transfer",args:(&self.payer,target,100_i128).into_val(&self.e),sub_invokes:&[]},
   ]
  }}]);
 }
}
#[test]
fn payer_only_routes_to_worker_vault_position() {
 let f=Fixture::new(false);let r=f.rule(true);f.c().set_rule(&r);f.exact_payer_auth(&r,true);
 let out=f.c().pay_checked(&f.payer,&500,&r);assert_eq!((out.spendable,out.savings,out.cashout),(350,100,50));
 assert_eq!(f.e.auths().len(),1);assert_eq!(f.e.auths()[0].0,f.payer); // owner not signing this payout
 assert_eq!(f.b(),(500,350,50,0,0,100));assert_eq!(f.position(&f.vault),100);assert_eq!(f.position(&f.owner),0);
}
#[test]
fn personal_savings_payer_only_no_pool_position(){let f=Fixture::new(false);let r=f.rule(false);f.c().set_rule(&r);f.exact_payer_auth(&r,false);f.c().pay_checked(&f.payer,&500,&r);assert_eq!(f.b(),(500,350,50,100,0,0));}
#[test]
fn owner_withdraws_without_payer_and_unauth_denied(){
 let f=Fixture::new(false);let r=f.rule(true);f.c().set_rule(&r);f.exact_payer_auth(&r,true);f.c().pay_checked(&f.payer,&500,&r);
 f.e.mock_auths(&[]);assert!(f.c().try_withdraw(&25).is_err());assert_eq!(f.position(&f.vault),100);
 f.e.mock_auths(&[MockAuth{address:&f.owner,invoke:&MockAuthInvoke{contract:&f.vault,fn_name:"withdraw",args:(25_i128,).into_val(&f.e),sub_invokes:&[]}}]);
 f.c().withdraw(&25);assert_eq!(f.b(),(500,375,50,0,0,75));assert_eq!(f.position(&f.vault),75);
}
#[test]
fn rejected_pool_rolls_back_all_legs(){let f=Fixture::new(true);let r=f.rule(true);f.c().set_rule(&r);f.exact_payer_auth(&r,true);assert!(f.c().try_pay_checked(&f.payer,&500,&r).is_err());assert_eq!(f.b(),(1000,0,0,0,0,0));assert_eq!(f.position(&f.vault),0);}
#[test]
fn stale_rule_rejected_and_owner_rule_cannot_be_changed_without_auth(){let f=Fixture::new(false);let r=f.rule(false);let r2=f.rule(true);f.c().set_rule(&r);f.c().set_rule(&r2);f.exact_payer_auth(&r,false);assert!(f.c().try_pay_checked(&f.payer,&500,&r).is_err());assert_eq!(f.b(),(1000,0,0,0,0,0));f.e.mock_auths(&[]);assert!(f.c().try_set_rule(&r).is_err());assert!(f.c().try_clear_rule().is_err());assert_eq!(f.c().get_rule(),Some(r2));}
#[test]
fn direct_transfer_is_idle_not_automatic_and_worker_can_recover(){let f=Fixture::new(false);let r=f.rule(true);f.c().set_rule(&r);token::Client::new(&f.e,&f.asset).transfer(&f.payer,&f.vault,&10);assert_eq!(f.position(&f.vault),0);assert_eq!(f.b(),(990,0,0,0,10,0));f.e.mock_auths(&[]);assert!(f.c().try_sweep_idle(&10).is_err());f.e.mock_auths(&[MockAuth{address:&f.owner,invoke:&MockAuthInvoke{contract:&f.vault,fn_name:"sweep_idle",args:(10_i128,).into_val(&f.e),sub_invokes:&[]}}]);f.c().sweep_idle(&10);assert_eq!(f.b(),(990,10,0,0,0,0));}
#[test]
fn bad_rule_no_default_and_dust(){let f=Fixture::new(false);assert!(f.c().try_preview(&10).is_err());let mut r=f.rule(false);r.cashout_bps=9000;assert!(f.c().try_set_rule(&r).is_err());let mut r=f.rule(false);r.cashout=f.vault.clone();assert!(f.c().try_set_rule(&r).is_err());f.c().set_rule(&f.rule(false));let out=f.c().preview(&7);assert_eq!((out.spendable,out.savings,out.cashout),(6,1,0));}

#[test]
fn malicious_payer_cannot_withdraw_or_mutate_even_with_their_own_auth(){
 let f=Fixture::new(false);let r=f.rule(true);f.c().set_rule(&r);f.exact_payer_auth(&r,true);f.c().pay_checked(&f.payer,&500,&r);
 f.e.mock_auths(&[MockAuth{address:&f.payer,invoke:&MockAuthInvoke{contract:&f.vault,fn_name:"withdraw",args:(25_i128,).into_val(&f.e),sub_invokes:&[]}}]);
 assert!(f.c().try_withdraw(&25).is_err());
 let replacement=f.rule(false);
 f.e.mock_auths(&[MockAuth{address:&f.payer,invoke:&MockAuthInvoke{contract:&f.vault,fn_name:"set_rule",args:(&replacement,).into_val(&f.e),sub_invokes:&[]}}]);
 assert!(f.c().try_set_rule(&replacement).is_err());assert_eq!(f.c().get_rule(),Some(r));assert_eq!(f.position(&f.vault),100);assert_eq!(f.b(),(500,350,50,0,0,100));
}
#[test]
fn deeper_authorization_rejects_pool_overdraw_even_with_idle_tokens(){let f=Fixture::new_mode(false,true,None);let r=f.rule(true);f.c().set_rule(&r);token::Client::new(&f.e,&f.asset).transfer(&f.payer,&f.vault,&10);f.exact_payer_auth(&r,true);assert!(f.c().try_pay_checked(&f.payer,&500,&r).is_err());assert_eq!(f.b(),(990,0,0,0,10,0));assert_eq!(f.position(&f.vault),0);}
#[test]
fn preserves_preexisting_idle_through_correct_supply(){let f=Fixture::new(false);let r=f.rule(true);f.c().set_rule(&r);token::Client::new(&f.e,&f.asset).transfer(&f.payer,&f.vault,&10);f.exact_payer_auth(&r,true);f.c().pay_checked(&f.payer,&500,&r);assert_eq!(f.b(),(490,350,50,0,10,100));assert_eq!(f.position(&f.vault),100);}
#[test]
fn compiled_wasm_exact_payer_only_and_worker_withdraw(){
 let wasm=include_bytes!("../tests/fixtures/payvault.wasm");
 let f=Fixture::new_mode(false,false,Some(wasm));let r=f.rule(true);f.c().set_rule(&r);f.exact_payer_auth(&r,true);
 f.c().pay_checked(&f.payer,&500,&r);assert_eq!(f.b(),(500,350,50,0,0,100));assert_eq!(f.position(&f.vault),100);
 f.e.mock_auths(&[MockAuth{address:&f.owner,invoke:&MockAuthInvoke{contract:&f.vault,fn_name:"withdraw",args:(25_i128,).into_val(&f.e),sub_invokes:&[]}}]);
 f.c().withdraw(&25);assert_eq!(f.b(),(500,375,50,0,0,75));assert_eq!(f.position(&f.vault),75);
}

#[test]
fn exact_transfer_without_credit_rolls_back_compiled_wasm(){
 let f=Fixture::new_full(false,false,true,Some(include_bytes!("../tests/fixtures/payvault.wasm")));let r=f.rule(true);f.c().set_rule(&r);f.exact_payer_auth(&r,true);
 assert_eq!(f.c().try_pay_checked(&f.payer,&500,&r),Err(Ok(Error::UnexpectedPosition)));
 assert_eq!(f.b(),(1000,0,0,0,0,0));assert_eq!(f.position(&f.vault),0);
}
#[test]
fn rejects_wrong_pool_asset_and_network(){
 let f=Fixture::new(false);
 let bad=Address::generate(&f.e);
 assert_eq!(identity(&f.e,&f.asset,&bad),Err(Error::BadPoolIdentity));
 assert_eq!(identity(&f.e,&bad,&f.pool),Err(Error::BadPoolIdentity));
 f.e.ledger().set_network_id([0;32]);
 assert_eq!(identity(&f.e,&f.asset,&f.pool),Err(Error::BadPoolIdentity));

}
#[test]
fn maintain_is_owner_only_and_preserves_rule(){
 let f=Fixture::new(false);let r=f.rule(false);f.c().set_rule(&r);f.e.mock_auths(&[]);assert!(f.c().try_maintain().is_err());
 f.e.mock_auths(&[MockAuth{address:&f.owner,invoke:&MockAuthInvoke{contract:&f.vault,fn_name:"maintain",args:().into_val(&f.e),sub_invokes:&[]}}]);f.c().maintain();assert_eq!(f.c().get_rule(),Some(r));
}

#[test]
fn compiled_constructor_rejects_wrong_pool_and_asset_and_network(){
 let wasm=include_bytes!("../tests/fixtures/payvault.wasm");
 for mode in 0..3{
  let e=Env::default();e.ledger().set_network_id(if mode==2{[0;32]}else{NETWORK_ID});e.mock_all_auths_allowing_non_root_auth();
  let owner=Address::generate(&e);
  let a=if mode==1{Address::generate(&e)}else{Address::from_str(&e,ASSET_ID)};
  let p=if mode==0{Address::generate(&e)}else{Address::from_str(&e,POOL_ID)};
  assert!(std::panic::catch_unwind(std::panic::AssertUnwindSafe(||e.register(wasm.as_slice(),(owner,a,p)))).is_err());
 }
}

#[test]
fn rolling_ttl_cap_and_network_maximum() {
 let e=Env::default(); e.ledger().set_max_entry_ttl(3_110_400); assert_eq!(ttl_window(&e),120_960);
 e.ledger().set_max_entry_ttl(20_000); assert!(ttl_window(&e)<=20_000);
}
#[test]
fn compiled_wasm_maintenance_renews_without_shortening() {
 use soroban_sdk::testutils::{Deployer as _,storage::Persistent as _};
 let f=Fixture::new_mode(false,false,Some(include_bytes!("../tests/fixtures/payvault.wasm")));
 let r=f.rule(false); f.c().set_rule(&r);
 let ttl_i=f.e.deployer().get_contract_instance_ttl(&f.vault); let ttl_c=f.e.deployer().get_contract_code_ttl(&f.vault);
 let ttl_r=f.e.as_contract(&f.vault,||f.e.storage().persistent().get_ttl(&Key::Rule));
 assert!(ttl_i>=TTL_TARGET_LEDGERS/2 && ttl_i<=TTL_TARGET_LEDGERS);
 assert!(ttl_c>=TTL_TARGET_LEDGERS/2 && ttl_c<=TTL_TARGET_LEDGERS);
 assert!(ttl_r>=TTL_TARGET_LEDGERS/2 && ttl_r<=TTL_TARGET_LEDGERS);
 let later=f.e.ledger().sequence() + ttl_i.min(ttl_c).min(ttl_r) - TTL_TARGET_LEDGERS/4;
 f.e.ledger().set_sequence_number(later);
 f.e.mock_auths(&[MockAuth{address:&f.owner,invoke:&MockAuthInvoke{contract:&f.vault,fn_name:"maintain",args:().into_val(&f.e),sub_invokes:&[]}}]);
 f.c().maintain();assert_eq!(f.c().get_rule(),Some(r));
 assert_eq!(f.e.deployer().get_contract_instance_ttl(&f.vault),TTL_TARGET_LEDGERS);
 assert_eq!(f.e.deployer().get_contract_code_ttl(&f.vault),TTL_TARGET_LEDGERS);
 assert_eq!(f.e.as_contract(&f.vault,||f.e.storage().persistent().get_ttl(&Key::Rule)),TTL_TARGET_LEDGERS);
 // A longer externally extended lifetime must never be shortened by the bounded rolling policy.
 f.e.as_contract(&f.vault,||{f.e.storage().instance().extend_ttl(2*TTL_TARGET_LEDGERS,2*TTL_TARGET_LEDGERS); f.e.storage().persistent().extend_ttl(&Key::Rule,2*TTL_TARGET_LEDGERS,2*TTL_TARGET_LEDGERS);});
 f.e.mock_auths(&[MockAuth{address:&f.owner,invoke:&MockAuthInvoke{contract:&f.vault,fn_name:"maintain",args:().into_val(&f.e),sub_invokes:&[]}}]);
 f.c().maintain();
 assert_eq!(f.e.deployer().get_contract_instance_ttl(&f.vault),2*TTL_TARGET_LEDGERS);
 assert_eq!(f.e.deployer().get_contract_code_ttl(&f.vault),2*TTL_TARGET_LEDGERS);
 assert_eq!(f.e.as_contract(&f.vault,||f.e.storage().persistent().get_ttl(&Key::Rule)),2*TTL_TARGET_LEDGERS);
}

#[test]
fn compiled_wasm_live_default_ttl_does_not_trigger_constructor_or_rule_extension() {
 use soroban_sdk::testutils::{Deployer as _,storage::Persistent as _};
 let e=Env::default();e.ledger().set_network_id(NETWORK_ID);e.ledger().with_mut(|li|li.max_entry_ttl=3_110_400);e.ledger().set_min_persistent_entry_ttl(120_960);
 e.mock_all_auths_allowing_non_root_auth();
 let owner=Address::generate(&e);let asset=Address::from_str(&e,ASSET_ID);let pool=Address::from_str(&e,POOL_ID);
 let id=e.register(include_bytes!("../tests/fixtures/payvault.wasm").as_slice(),(owner.clone(),asset,pool));
 let c=PayVaultClient::new(&e,&id);
 let default_ttl=120_959; // test ledger min TTL includes current ledger; getter excludes it
 assert_eq!(e.deployer().get_contract_instance_ttl(&id),default_ttl);
 assert_eq!(e.deployer().get_contract_code_ttl(&id),default_ttl);
 let r=Rule{savings:Savings::Blend,savings_bps:2000,cashout:Address::generate(&e),cashout_bps:1000};
 c.set_rule(&r);assert_eq!(c.get_rule(),Some(r));
 assert_eq!(e.as_contract(&id,||e.storage().persistent().get_ttl(&Key::Rule)),default_ttl);
}

#[test]
fn r2_vs_current_r4_compiled_constructor_actual_testnet_config_ttl_comparison(){
 use soroban_sdk::testutils::Deployer as _;
 fn ttls(wasm:&[u8])->(u32,u32){
  let e=Env::default();e.ledger().set_network_id(NETWORK_ID);e.ledger().with_mut(|li|li.max_entry_ttl=3_110_400);e.ledger().set_min_persistent_entry_ttl(120_960); e.mock_all_auths_allowing_non_root_auth();
  let owner=Address::generate(&e);let asset=Address::from_str(&e,ASSET_ID);let pool=Address::from_str(&e,POOL_ID); let id=e.register(wasm,(owner,asset,pool));
  (e.deployer().get_contract_instance_ttl(&id),e.deployer().get_contract_code_ttl(&id))
 }
 let r2=ttls(include_bytes!("../tests/fixtures/payvault-r2.wasm"));let r3=ttls(include_bytes!("../tests/fixtures/payvault.wasm"));
 assert_eq!(r2,(3_110_399,3_110_399)); assert_eq!(r3,(120_959,120_959));assert_eq!(r2.0-r3.0,2_989_440);
 std::println!("R2/R3 exact host constructor TTL, actual ledger configuration: R2={:?} R3={:?}, difference={} ledgers each",r2,r3,r2.0-r3.0);
}

// Testnet-public StrKey is used as a simulated G address; no key or live account access.
fn inbound(e:&Env)->Address{Address::from_str(e,"GD6IJA46TBZIC6HR3JHTBTWCK4EEMGJMKKLEO7AMUXUDSQW3NNOTUP6O")}
fn configure(f:&Fixture,blend:bool,baseline:i128,min:i128,max:i128,cap:i128)->(Address,AutoRule){
 let d=inbound(&f.e);let r=f.rule(blend);f.e.mock_all_auths();f.c().set_rule(&r);let t=FixtureTokenClient::new(&f.e,&f.asset);t.mint(&d,&baseline);let expires=f.e.ledger().sequence()+100;t.approve(&d,&f.vault,&cap,&expires);
 let args:Vec<Val>=(&d,&r,baseline,min,max,cap,expires).into_val(&f.e);
 // SDK explicit MockAuth registers a mock contract at the signer, so it cannot register
 // a G account. Record native G auth with mock_all, then assert EXACT tree and both roles.
 f.e.mock_all_auths();
 let a=f.c().configure_auto(&d,&r,&baseline,&min,&max,&cap,&expires);
 let inv=AuthorizedInvocation{function:AuthorizedFunction::Contract((f.vault.clone(),Symbol::new(&f.e,"configure_auto"),args)),sub_invocations:std::vec::Vec::new()};
 let observed=f.e.auths();assert_eq!(observed.len(),2);assert!(observed.contains(&(f.owner.clone(),inv.clone())));assert!(observed.contains(&(d.clone(),inv)));
 assert_eq!(a.baseline,baseline);assert_eq!(a.total_cap,cap);(d,a)
}
fn incoming(f:&Fixture,d:&Address,amount:i128){
 f.e.mock_auths(&[MockAuth{address:&f.payer,invoke:&MockAuthInvoke{contract:&f.asset,fn_name:"transfer",args:(&f.payer,d,amount).into_val(&f.e),sub_invokes:&[]}}]);
 token::Client::new(&f.e,&f.asset).transfer(&f.payer,d,&amount);
}
fn inbound_balance(f:&Fixture,d:&Address)->i128{token::Client::new(&f.e,&f.asset).balance(d)}
fn allowance(f:&Fixture,d:&Address)->i128{token::Client::new(&f.e,&f.asset).allowance(d,&f.vault)}
#[test]
fn auto_classic_incoming_then_permissionless_blend_sweep_exact_bounded_no_recurring_auth(){
 let f=Fixture::new(false);let(d,a)=configure(&f,true,50,100,500,1000);incoming(&f,&d,500);
 assert_eq!(inbound_balance(&f,&d),550);assert_eq!(f.position(&f.vault),0); // ordinary credit does not execute anything
 f.e.mock_auths(&[]);let out=f.c().sweep_auto(&a.nonce,&550,&500);
 assert_eq!(f.e.auths().len(),0);assert_eq!((out.split.spendable,out.split.savings,out.split.cashout),(350,100,50));assert_eq!(inbound_balance(&f,&d),50);assert_eq!(allowance(&f,&d),500);assert_eq!(f.b(),(500,350,50,0,0,100));assert_eq!(f.position(&f.vault),100);assert_eq!(f.position(&f.owner),0);
 let next=f.c().get_auto().unwrap();assert_eq!(next.nonce,a.nonce+1);assert_eq!(next.swept,500);
 assert_eq!(f.c().try_sweep_auto(&a.nonce,&550,&500),Err(Ok(Error::StaleAuto)));assert_eq!(f.c().try_sweep_auto(&next.nonce,&50,&1),Err(Ok(Error::InsufficientNewBalance)));
}
#[test]
fn auto_personal_savings_exact_and_caps_duplicate_concurrency(){
 let f=Fixture::new(false);let(d,a)=configure(&f,false,80,100,400,600);incoming(&f,&d,600);
 f.e.mock_auths(&[]);assert_eq!(f.c().try_sweep_auto(&a.nonce,&680,&401),Err(Ok(Error::StaleAuto)));
 f.c().sweep_auto(&a.nonce,&680,&400);assert_eq!(inbound_balance(&f,&d),280);assert_eq!(allowance(&f,&d),200);
 let n=f.c().get_auto().unwrap();assert_eq!(f.c().try_sweep_auto(&a.nonce,&680,&400),Err(Ok(Error::StaleAuto)));
 f.c().sweep_auto(&n.nonce,&280,&200);let n=f.c().get_auto().unwrap();assert_eq!(n.swept,600);assert_eq!(allowance(&f,&d),0);assert_eq!(inbound_balance(&f,&d),80);assert_eq!(f.b(),(400,420,60,120,0,0));assert_eq!(f.c().try_sweep_auto(&n.nonce,&80,&100),Err(Ok(Error::CapExhausted)));
}
#[test]
fn auto_allowance_revoke_and_owner_or_depositor_pause_fail_closed(){
 let f=Fixture::new(false);let(d,a)=configure(&f,true,0,100,500,500);incoming(&f,&d,500);
 f.e.mock_auths(&[]);assert!(f.c().try_revoke_auto(&d).is_err());assert_eq!(f.c().try_revoke_auto(&f.payer),Err(Ok(Error::InvalidDestination)));
 let expires=a.expires;f.e.mock_all_auths();FixtureTokenClient::new(&f.e,&f.asset).approve(&d,&f.vault,&0,&expires);assert_eq!(f.e.auths().len(),1);assert_eq!(f.e.auths()[0].0,d);
 f.e.mock_auths(&[]);assert_eq!(f.c().try_sweep_auto(&a.nonce,&500,&500),Err(Ok(Error::AllowanceMismatch)));assert_eq!(inbound_balance(&f,&d),500);
 f.e.mock_all_auths();f.c().revoke_auto(&d);assert_eq!(f.e.auths().len(),1);assert_eq!(f.e.auths()[0].0,d);
 let n=f.c().get_auto().unwrap();assert!(!n.enabled);assert_eq!(n.nonce,a.nonce+1);
 f.e.mock_auths(&[]);assert_eq!(f.c().try_sweep_auto(&n.nonce,&500,&500),Err(Ok(Error::AutoDisabled)));
}
#[test]
fn auto_old_balance_protected_baseline_drop_and_expiry(){
 let f=Fixture::new(false);let(d,a)=configure(&f,false,100,100,500,500);
 f.e.mock_auths(&[]);assert_eq!(f.c().try_sweep_auto(&a.nonce,&100,&100),Err(Ok(Error::InsufficientNewBalance)));
 f.e.mock_all_auths();token::Client::new(&f.e,&f.asset).transfer(&d,&f.payer,&50);assert_eq!(f.e.auths().len(),1);assert_eq!(f.e.auths()[0].0,d);
 f.e.mock_auths(&[]);assert_eq!(f.c().try_sweep_auto(&a.nonce,&50,&1),Err(Ok(Error::BaselineDrop)));assert_eq!(f.c().get_auto().unwrap().baseline,100);
 incoming(&f,&d,500);f.e.ledger().with_mut(|l|l.sequence_number=a.expires+1);
 f.e.mock_auths(&[]);assert_eq!(f.c().try_sweep_auto(&a.nonce,&550,&450),Err(Ok(Error::Expired)));assert_eq!(inbound_balance(&f,&d),550);
}
#[test]
fn auto_pool_rejection_rolls_back_allowance_balance_nonce_and_direct_legs(){
 let f=Fixture::new(true);let(d,a)=configure(&f,true,10,100,500,500);incoming(&f,&d,500);
 f.e.mock_auths(&[]);assert!(f.c().try_sweep_auto(&a.nonce,&510,&500).is_err());assert_eq!(inbound_balance(&f,&d),510);assert_eq!(allowance(&f,&d),500);assert_eq!(f.c().get_auto(),Some(a));assert_eq!(f.b(),(500,0,0,0,0,0));assert_eq!(f.position(&f.vault),0);
}
#[test]
fn auto_wrong_or_recursive_destination_and_missing_depositor_auth_rejected(){
 let f=Fixture::new(false);let d=inbound(&f.e);let mut r=f.rule(false);r.cashout=d.clone();f.c().set_rule(&r);let expires=f.e.ledger().sequence()+100;
 FixtureTokenClient::new(&f.e,&f.asset).approve(&d,&f.vault,&500,&expires);
 assert_eq!(f.c().try_configure_auto(&d,&r,&0,&100,&500,&500,&expires),Err(Ok(Error::InvalidDestination)));
 let good=f.rule(false);f.c().set_rule(&good);f.e.mock_auths(&[MockAuth{address:&f.owner,invoke:&MockAuthInvoke{contract:&f.vault,fn_name:"configure_auto",args:(&d,&good,0_i128,100_i128,500_i128,500_i128,expires).into_val(&f.e),sub_invokes:&[]}}]);assert!(f.c().try_configure_auto(&d,&good,&0,&100,&500,&500,&expires).is_err());assert_eq!(f.c().get_auto(),None);
}
#[test]
fn auto_rule_change_invalidates_nonce_and_source_must_reauthorize(){
 let f=Fixture::new(false);let(d,a)=configure(&f,false,0,100,500,500);incoming(&f,&d,500);
 f.e.mock_auths(&[MockAuth{address:&f.owner,invoke:&MockAuthInvoke{contract:&f.vault,fn_name:"set_rule",args:(&a.rule,).into_val(&f.e),sub_invokes:&[]}}]);f.c().set_rule(&a.rule);
 let n=f.c().get_auto().unwrap();assert!(!n.enabled);assert_eq!(n.nonce,a.nonce+1);f.e.mock_auths(&[]);assert_eq!(f.c().try_sweep_auto(&n.nonce,&500,&500),Err(Ok(Error::AutoDisabled)));
}
#[test]
fn auto_compiled_wasm_uses_only_its_own_finite_allowance(){
 let f=Fixture::new_mode(false,false,Some(include_bytes!("../tests/fixtures/payvault.wasm")));let(d,a)=configure(&f,true,0,100,500,500);incoming(&f,&d,500);
 f.e.mock_auths(&[]);f.c().sweep_auto(&a.nonce,&500,&500);assert_eq!(f.e.auths().len(),0);assert_eq!(allowance(&f,&d),0);assert_eq!(f.b(),(500,350,50,0,0,100));
}

#[test]
fn auto_tiny_btoken_credit_with_exact_token_debit_reverts(){
 let f=Fixture::new(false);let(d,a)=configure(&f,true,0,100,500,500);incoming(&f,&d,500);
 f.e.as_contract(&f.pool,||f.e.storage().instance().set(&PoolKey::TinyCredit,&true));
 f.e.mock_auths(&[]);assert_eq!(f.c().try_sweep_auto(&a.nonce,&500,&500),Err(Ok(Error::UnexpectedPosition)));assert_eq!(allowance(&f,&d),500);assert_eq!(inbound_balance(&f,&d),500);assert_eq!(f.b(),(500,0,0,0,0,0));assert_eq!(f.c().get_auto(),Some(a));
}
#[test]
fn auto_compiled_resource_budget_exhaustion_cannot_leave_partial_debit(){
 let w=include_bytes!("../tests/fixtures/payvault.wasm");let f=Fixture::new_mode(false,false,Some(w));let(d,a)=configure(&f,true,0,100,500,500);incoming(&f,&d,500);f.e.mock_auths(&[]);
 f.e.cost_estimate().budget().reset_tracker();f.c().sweep_auto(&a.nonce,&500,&500);let cost=f.e.cost_estimate().budget().cpu_instruction_cost();assert!(cost>1000);
 let q=Fixture::new_mode(false,false,Some(w));let(d,a)=configure(&q,true,0,100,500,500);incoming(&q,&d,500);q.e.mock_auths(&[]);
 q.e.cost_estimate().budget().reset_limits(cost/2,64_000_000);
 let failure=std::panic::catch_unwind(std::panic::AssertUnwindSafe(||q.c().try_sweep_auto(&a.nonce,&500,&500)));
 q.e.cost_estimate().budget().reset_default();
 assert!(failure.is_err()||failure.unwrap().is_err());assert_eq!(q.c().get_auto(),Some(a));assert_eq!(allowance(&q,&d),500);assert_eq!(inbound_balance(&q,&d),500);assert_eq!(q.b(),(500,0,0,0,0,0));
}
#[contract]
struct ActualSacInvoker;
#[contractimpl]
impl ActualSacInvoker {
 pub fn pull(e:Env,asset:Address,from:Address,to:Address,amount:i128){let own=e.current_contract_address();token::Client::new(&e,&asset).transfer_from(&own,&from,&to,&amount);}
}
#[test]
fn actual_host_stellar_asset_contract_direct_spender_auth_without_recurring_source_auth(){
 // Isolated real SDK SAC with C-address host holders, separate from pinned G test fixture.
 let e=Env::default();e.mock_all_auths();let src=Address::generate(&e);let dst=Address::generate(&e);let asset=e.register_stellar_asset_contract_v2(Address::generate(&e)).address();let inv=e.register(ActualSacInvoker,());
 token::StellarAssetClient::new(&e,&asset).mint(&src,&100);let t=token::Client::new(&e,&asset);let end=e.ledger().sequence()+50;t.approve(&src,&inv,&60,&end);
 e.mock_auths(&[]);ActualSacInvokerClient::new(&e,&inv).pull(&asset,&src,&dst,&40);
 assert_eq!(e.auths().len(),0);assert_eq!(t.balance(&src),60);assert_eq!(t.balance(&dst),40);assert_eq!(t.allowance(&src,&inv),20);
}
#[test]
fn auto_two_separate_ordinary_g_credits_two_keeper_sweeps_no_repeated_signer(){
 let f=Fixture::new_mode(false,false,Some(include_bytes!("../tests/fixtures/payvault.wasm")));
 let(d,a)=configure(&f,true,50,100,500,1000);
 incoming(&f,&d,500);assert_eq!(inbound_balance(&f,&d),550);assert_eq!(f.position(&f.vault),0);
 f.e.mock_auths(&[]);f.c().sweep_auto(&a.nonce,&550,&500);
 assert_eq!(f.e.auths().len(),0);assert_eq!(inbound_balance(&f,&d),50);assert_eq!(allowance(&f,&d),500);assert_eq!(f.position(&f.vault),100);
 let n=f.c().get_auto().unwrap();assert_eq!(f.c().try_sweep_auto(&a.nonce,&550,&500),Err(Ok(Error::StaleAuto)));
 assert_eq!(f.c().try_sweep_auto(&n.nonce,&50,&500),Err(Ok(Error::InsufficientNewBalance)));
 incoming(&f,&d,500);assert_eq!(inbound_balance(&f,&d),550);assert_eq!(f.position(&f.vault),100);
 f.e.mock_auths(&[]);f.c().sweep_auto(&n.nonce,&550,&500);
 assert_eq!(f.e.auths().len(),0);assert_eq!(inbound_balance(&f,&d),50);assert_eq!(allowance(&f,&d),0);assert_eq!(f.position(&f.vault),200);assert_eq!(f.b(),(0,700,100,0,0,200));
 let end=f.c().get_auto().unwrap();assert_eq!(end.nonce,a.nonce+2);assert_eq!(end.swept,1000);assert_eq!(f.c().try_sweep_auto(&n.nonce,&550,&500),Err(Ok(Error::StaleAuto)));
}

#[test]
fn auto_reconfigure_requires_disable_and_nonce_cannot_aba(){
 let f=Fixture::new(false);let(d,a)=configure(&f,false,0,100,500,500);incoming(&f,&d,500);
 f.e.mock_all_auths();assert_eq!(f.c().try_configure_auto(&d,&a.rule,&500,&100,&500,&500,&a.expires),Err(Ok(Error::AutoAlreadyConfigured)));
 f.c().revoke_auto(&f.owner);let old=f.c().get_auto().unwrap();assert!(!old.enabled);
 let t=FixtureTokenClient::new(&f.e,&f.asset);t.approve(&d,&f.vault,&500,&a.expires);
 let new=f.c().configure_auto(&d,&a.rule,&500,&100,&500,&500,&a.expires);assert!(new.nonce>old.nonce);assert_eq!(new.baseline,500);
 f.e.mock_auths(&[]);assert_eq!(f.c().try_sweep_auto(&a.nonce,&500,&500),Err(Ok(Error::StaleAuto)));assert_eq!(f.c().try_sweep_auto(&new.nonce,&500,&500),Err(Ok(Error::InsufficientNewBalance)));assert_eq!(inbound_balance(&f,&d),500);
}
