#![no_std]
//! Isolated candidate: per-worker payout receiver + owner-controlled non-collateral Blend savings.
//! No deployment or live integration proof. Classic wallet positions are not claimed.
use soroban_sdk::{auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation}, contract, contractclient, contracterror, contractimpl, contracttype, symbol_short, token, vec, Address, BytesN, Env, IntoVal, Map, Symbol, TryFromVal, Val, Vec};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Savings { Wallet(Address), Blend }
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Rule { pub savings: Savings, pub savings_bps: u32, pub cashout: Address, pub cashout_bps: u32 }
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt { pub spendable: i128, pub savings: i128, pub cashout: i128, pub rule: Rule }
#[contracttype]
#[derive(Clone)]
pub struct Request { pub request_type: u32, pub address: Address, pub amount: i128 }
// Exact public Testnet deployed Blend V2 ABI spec and historical USDC index 3.
const POOL_ID:&str="CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF";
const ASSET_ID:&str="CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU";
const RESERVE_INDEX:u32=3;
const ISSUER_ID:&str="GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56";
const NETWORK_ID:[u8;32]=[0xce,0xe0,0x30,0x2d,0x59,0x84,0x4d,0x32,0xbd,0xca,0x91,0x5c,0x82,0x03,0xdd,0x44,0xb3,0x3f,0xbb,0x7e,0xdc,0x19,0x05,0x1e,0xa3,0x7a,0xbe,0xdf,0x28,0xec,0xd4,0x72];
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Positions {pub collateral:Map<u32,i128>,pub liabilities:Map<u32,i128>,pub supply:Map<u32,i128>}
#[contractclient(name="PoolClient")]
pub trait Pool {
 fn submit(env: Env, from: Address, spender: Address, to: Address, requests: Vec<Request>) -> Positions;
 fn get_positions(env:Env,address:Address)->Positions;
 fn get_reserve(env:Env,asset:Address)->Val;
}
fn identity(e:&Env,a:&Address,p:&Address)->Result<(),Error>{
 if e.ledger().network_id()!=BytesN::from_array(e,&NETWORK_ID) || a!=&Address::from_str(e,ASSET_ID) || p!=&Address::from_str(e,POOL_ID) {return Err(Error::BadPoolIdentity)}; Ok(())
}
fn reserve_index(e:&Env,c:&PoolClient,a:&Address)->Result<u32,Error>{
 let raw=c.get_reserve(a);
 let reserve=Map::<Symbol,Val>::try_from_val(e,&raw).map_err(|_|Error::BadPoolIdentity)?;
 let av=reserve.get(symbol_short!("asset")).ok_or(Error::BadPoolIdentity)?;
 let ra=Address::try_from_val(e,&av).map_err(|_|Error::BadPoolIdentity)?;
 let cv=reserve.get(symbol_short!("config")).ok_or(Error::BadPoolIdentity)?;
 let cfg=Map::<Symbol,Val>::try_from_val(e,&cv).map_err(|_|Error::BadPoolIdentity)?;
 let iv=cfg.get(symbol_short!("index")).ok_or(Error::BadPoolIdentity)?;
 let i=u32::try_from_val(e,&iv).map_err(|_|Error::BadPoolIdentity)?;
 let dv=cfg.get(symbol_short!("decimals")).ok_or(Error::BadPoolIdentity)?;
 let d=u32::try_from_val(e,&dv).map_err(|_|Error::BadPoolIdentity)?;
 if &ra!=a || i!=RESERVE_INDEX || d!=7 {return Err(Error::BadPoolIdentity)}; Ok(i)
}
fn check_position(before:&Positions,after:&Positions,i:u32,deposit:bool)->Result<(),Error>{
 let b=before.supply.get(i).unwrap_or(0);let a=after.supply.get(i).unwrap_or(0);
 let mut bs=before.supply.clone();bs.remove(i);let mut as_=after.supply.clone();as_.remove(i);
 if before.collateral!=after.collateral || before.liabilities!=after.liabilities || bs!=as_ || b<0 || a<0 ||
 (deposit && a<=b) || (!deposit && a>=b) {return Err(Error::UnexpectedPosition)}; Ok(())
}
// Testnet-only rolling rent horizon: 120,960 ledgers (~7 days at 5s/ledger).
// SDK TTL extension never shortens an already longer lifetime; clamp to the network limit.
const TTL_TARGET_LEDGERS:u32=120_960;
fn ttl_window(e:&Env)->u32 {e.storage().max_ttl().min(TTL_TARGET_LEDGERS)}
fn extend_instance(e:&Env){let target=ttl_window(e);e.storage().instance().extend_ttl(target/2,target);}
fn extend_rule(e:&Env){let target=ttl_window(e);if e.storage().persistent().has(&Key::Rule){e.storage().persistent().extend_ttl(&Key::Rule,target/2,target);}}

#[contracttype]
enum Key { Owner, Asset, Pool, Rule, Auto }
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error { InvalidDestination=1, InvalidSplit=2, InvalidAmount=3, StaleRule=4, Unconfigured=5, UnexpectedTransfer=6, SelfPay=7, BadPoolIdentity=8, UnexpectedPosition=9, AutoDisabled=10, InvalidAuto=11, StaleAuto=12, BaselineDrop=13, AllowanceMismatch=14, Expired=15, InsufficientNewBalance=16, CapExhausted=17, AutoAlreadyConfigured=18 }
#[contract]
pub struct PayVault;
fn owner(e:&Env)->Address {e.storage().instance().get(&Key::Owner).unwrap()}
fn asset(e:&Env)->Address {e.storage().instance().get(&Key::Asset).unwrap()}
fn pool(e:&Env)->Address {e.storage().instance().get(&Key::Pool).unwrap()}
fn active(e:&Env)->Option<Rule> { e.storage().persistent().get(&Key::Rule) }
fn valid(e:&Env,r:&Rule)->Result<(),Error>{
 let own=e.current_contract_address();
 let pool=pool(e);let asset=asset(e);
 if r.cashout==own || r.cashout==pool || r.cashout==asset || matches!(&r.savings,Savings::Wallet(a) if a==&own || a==&pool || a==&asset) {return Err(Error::InvalidDestination);}
 if r.savings_bps>10_000 || r.cashout_bps>10_000 || r.savings_bps+r.cashout_bps>10_000 {return Err(Error::InvalidSplit);}
 Ok(())
}
fn quote(amount:i128,r:&Rule)->Result<Receipt,Error>{
 if amount<=0 {return Err(Error::InvalidAmount)};
 let part=|b:u32| (amount/10_000)*i128::from(b)+(amount%10_000)*i128::from(b)/10_000;
 let s=part(r.savings_bps);let c=part(r.cashout_bps);
 Ok(Receipt{spendable:amount-s-c,savings:s,cashout:c,rule:r.clone()})
}
fn reserve_rate(e:&Env,c:&PoolClient,a:&Address)->Result<i128,Error>{
 let raw=c.get_reserve(a);let reserve=Map::<Symbol,Val>::try_from_val(e,&raw).map_err(|_|Error::BadPoolIdentity)?;
 let dv=reserve.get(symbol_short!("data")).ok_or(Error::BadPoolIdentity)?;
 let data=Map::<Symbol,Val>::try_from_val(e,&dv).map_err(|_|Error::BadPoolIdentity)?;
 let v=data.get(symbol_short!("b_rate")).ok_or(Error::BadPoolIdentity)?;
 let rate=i128::try_from_val(e,&v).map_err(|_|Error::BadPoolIdentity)?;if rate<=0{return Err(Error::BadPoolIdentity);}Ok(rate)
}
fn submit_supply(e:&Env,amount:i128)->Result<(),Error>{submit_supply_impl(e,amount,false)}
fn submit_supply_impl(e:&Env,amount:i128,exact_shares:bool)->Result<(),Error>{
 let own=e.current_contract_address();let asset=asset(e);let pool=pool(e);
 identity(e,&asset,&pool)?;let c=PoolClient::new(e,&pool);let i=reserve_index(e,&c,&asset)?;let before=c.get_positions(&own);
 // Direct pool invocation is authorized by its invoker contract. Only the exact nested token
 // transfer to the chosen pool is allowed, with no standing allowance or generic delegation.
 e.authorize_as_current_contract(vec![e, InvokerContractAuthEntry::Contract(SubContractInvocation{
  context:ContractContext{contract:asset.clone(),fn_name:symbol_short!("transfer"),args:(own.clone(),pool.clone(),amount).into_val(e)},sub_invocations:vec![e]
 })]);
 let reported=c.submit(&own,&own,&own,&vec![e,Request{request_type:0,address:asset.clone(),amount}]);
 let after=c.get_positions(&own);if reported!=after || reserve_index(e,&c,&asset)?!=i {return Err(Error::UnexpectedPosition)};check_position(&before,&after,i,true)?;
 // Permissionless keeper has no trusted off-chain min-share approval. Bind exact audited
 // Blend V2 floor(amount * 10^12 / b_rate), fail on overflow/zero/mismatch.
 if exact_shares{let rate=reserve_rate(e,&c,&asset)?;let expected=amount.checked_mul(1_000_000_000_000).ok_or(Error::InvalidAmount)?/rate;
  let delta=after.supply.get(i).unwrap_or(0).checked_sub(before.supply.get(i).unwrap_or(0)).ok_or(Error::UnexpectedPosition)?;
  if expected<=0||delta!=expected{return Err(Error::UnexpectedPosition);}}
 Ok(())
}

// Dedicated G deposit account only. Ordinary classic payments do not invoke Soroban;
// a separately funded keeper must observe and call sweep_auto. No provider provenance claim.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AutoRule {
 pub deposit:Address, pub rule:Rule, pub baseline:i128, pub min_draw:i128,
 pub max_draw:i128, pub total_cap:i128, pub swept:i128, pub expires:u32,
 pub nonce:u64, pub enabled:bool,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AutoReceipt {pub nonce:u64,pub deposit:Address,pub amount:i128,pub remaining:i128,pub split:Receipt}
fn autostate(e:&Env)->Option<AutoRule>{e.storage().persistent().get(&Key::Auto)}
fn extend_auto(e:&Env){let target=ttl_window(e);if e.storage().persistent().has(&Key::Auto){e.storage().persistent().extend_ttl(&Key::Auto,target/2,target);}}
fn save_auto(e:&Env,a:&AutoRule){e.storage().persistent().set(&Key::Auto,a);extend_auto(e);}
fn disable_auto(e:&Env)->Result<(),Error>{
 if let Some(mut a)=autostate(e){a.enabled=false;a.nonce=a.nonce.checked_add(1).ok_or(Error::InvalidAuto)?;save_auto(e,&a);}Ok(())
}
fn is_classic_account(a:&Address)->bool {let s=a.to_string();if s.len()!=56{return false;}let mut b=[0u8;56];s.copy_into_slice(&mut b);b[0]==b'G'}
fn valid_auto(e:&Env,a:&AutoRule)->Result<(),Error>{
 valid(e,&a.rule)?;
 let own=e.current_contract_address();let worker=owner(e);let token=asset(e);let p=pool(e);
 // A destination equal to inbound would recursively route the same money again.
 if !is_classic_account(&a.deposit)||a.deposit==Address::from_str(e,ISSUER_ID)||a.deposit==own||a.deposit==worker||a.deposit==token||a.deposit==p||a.deposit==a.rule.cashout||matches!(&a.rule.savings,Savings::Wallet(dst) if dst==&a.deposit){return Err(Error::InvalidDestination);}
 if a.baseline<0||a.min_draw<=0||a.max_draw<a.min_draw||a.total_cap<a.max_draw||a.total_cap>i64::MAX as i128||a.swept<0||a.swept>a.total_cap{return Err(Error::InvalidAuto);}Ok(())
}
fn route_from_vault(e:&Env,t:&token::Client,out:&Receipt)->Result<(),Error>{
 let own=e.current_contract_address();let worker=owner(e);
 if out.spendable>0{t.transfer(&own,&worker,&out.spendable);}
 if out.cashout>0{t.transfer(&own,&out.rule.cashout,&out.cashout);}
 if out.savings>0{match &out.rule.savings{Savings::Wallet(dst)=>t.transfer(&own,dst,&out.savings),Savings::Blend=>submit_supply_impl(e,out.savings,true)?}}
 Ok(())
}

#[contractimpl]
impl PayVault {
 pub fn __constructor(e:Env, owner:Address, asset:Address, pool:Address) -> Result<(),Error>{
  owner.require_auth(); identity(&e,&asset,&pool)?;let own=e.current_contract_address();
  if owner==own || asset==own || pool==own || owner==pool || owner==asset || asset==pool {return Err(Error::InvalidDestination)};
  e.storage().instance().set(&Key::Owner,&owner);e.storage().instance().set(&Key::Asset,&asset);e.storage().instance().set(&Key::Pool,&pool);extend_instance(&e);Ok(())
 }
 pub fn get_owner(e:Env)->Address {owner(&e)}
 pub fn get_asset(e:Env)->Address {asset(&e)}
 pub fn get_pool(e:Env)->Address {pool(&e)}
 pub fn get_rule(e:Env)->Option<Rule>{active(&e)}
 pub fn set_rule(e:Env,r:Rule)->Result<(),Error>{
  owner(&e).require_auth(); valid(&e,&r)?;
  disable_auto(&e)?;e.storage().persistent().set(&Key::Rule,&r);extend_instance(&e);extend_rule(&e);Ok(())
 }
 pub fn clear_rule(e:Env){owner(&e).require_auth();disable_auto(&e).unwrap();e.storage().persistent().remove(&Key::Rule);extend_instance(&e);}
 pub fn maintain(e:Env){owner(&e).require_auth();extend_instance(&e);extend_rule(&e);extend_auto(&e);}
 pub fn get_auto(e:Env)->Option<AutoRule>{autostate(&e)}
 // One-time dual consent + separate finite SAC approve(deposit, vault, cap, expires).
 // Expected baseline and rule prevent a changed balance/routing decision during setup.
 pub fn configure_auto(e:Env,deposit:Address,expected:Rule,expected_balance:i128,min_draw:i128,max_draw:i128,total_cap:i128,expires:u32)->Result<AutoRule,Error>{
  let worker=owner(&e);worker.require_auth();deposit.require_auth();
  let r=active(&e).ok_or(Error::Unconfigured)?;if r!=expected{return Err(Error::StaleRule);}
  let current=e.ledger().sequence();if expires<=current||expires-current>ttl_window(&e){return Err(Error::InvalidAuto);}
  let nonce=match autostate(&e){Some(a)=>{if a.enabled{return Err(Error::AutoAlreadyConfigured);}a.nonce.checked_add(1).ok_or(Error::InvalidAuto)?},None=>1};
  let a=AutoRule{deposit,rule:r,baseline:expected_balance,min_draw,max_draw,total_cap,swept:0,expires,nonce,enabled:true};valid_auto(&e,&a)?;
  let t=token::Client::new(&e,&asset(&e));let own=e.current_contract_address();
  if t.balance(&a.deposit)!=expected_balance{return Err(Error::StaleAuto);}
  if t.allowance(&a.deposit,&own)!=total_cap{return Err(Error::AllowanceMismatch);}
  save_auto(&e,&a);extend_instance(&e);extend_rule(&e);Ok(a)
 }
 // Either owner or deposit signer may disable; separate SAC approve(...,0,...) revokes allowance.
 pub fn revoke_auto(e:Env,actor:Address)->Result<(),Error>{
  let a=autostate(&e).ok_or(Error::AutoDisabled)?;if actor!=owner(&e)&&actor!=a.deposit{return Err(Error::InvalidDestination)}
  actor.require_auth();disable_auto(&e)?;extend_instance(&e);Ok(())
 }
 // Any keeper may call. Caller chooses no destination and no source. Exact nonce, balance and
 // deterministic amount bind reviewed state; fee payer never receives worker funds or reimbursement.
 pub fn sweep_auto(e:Env,expected_nonce:u64,expected_balance:i128,expected_amount:i128)->Result<AutoReceipt,Error>{
  let mut a=autostate(&e).ok_or(Error::AutoDisabled)?;if !a.enabled{return Err(Error::AutoDisabled);}
  if a.nonce!=expected_nonce{return Err(Error::StaleAuto);}
  if e.ledger().sequence()>a.expires{return Err(Error::Expired);}
  if active(&e)!=Some(a.rule.clone()){return Err(Error::StaleRule);}
  valid_auto(&e,&a)?;
  let own=e.current_contract_address();let t=token::Client::new(&e,&asset(&e));let b=t.balance(&a.deposit);if b!=expected_balance{return Err(Error::StaleAuto);}
  if b<a.baseline{return Err(Error::BaselineDrop);}
  let rem=a.total_cap-a.swept;if rem<=0{return Err(Error::CapExhausted);}
  let amount=(b-a.baseline).min(a.max_draw).min(rem);if amount<a.min_draw{return Err(Error::InsufficientNewBalance);}
  if amount!=expected_amount{return Err(Error::StaleAuto);}
  // The only authorized allowance is the exact remaining configured finite amount.
  // Changing or revoking the token allowance cannot increase the route's permission.
  if t.allowance(&a.deposit,&own)!=rem{return Err(Error::AllowanceMismatch);}
  let out=quote(amount,&a.rule)?;
  if (a.rule.savings_bps>0&&out.savings==0)||(a.rule.cashout_bps>0&&out.cashout==0){return Err(Error::InvalidAmount);}
  let before=t.balance(&own);
  // Direct invocation is implicitly authorized by the vault contract; SAC spender=own,
  // no recurring depositor or owner auth. Transfer_from decrements the finite allowance.
  t.transfer_from(&own,&a.deposit,&own,&amount);
  if t.balance(&own).checked_sub(before)!=Some(amount)||t.balance(&a.deposit)!=b-amount||t.allowance(&a.deposit,&own)!=rem-amount{return Err(Error::UnexpectedTransfer);}
  route_from_vault(&e,&t,&out)?;
  if t.balance(&own)!=before{return Err(Error::UnexpectedTransfer);}
  let old_nonce=a.nonce;a.swept=a.swept.checked_add(amount).ok_or(Error::InvalidAuto)?;a.nonce=a.nonce.checked_add(1).ok_or(Error::InvalidAuto)?;
  save_auto(&e,&a);extend_instance(&e);extend_rule(&e);
  let receipt=AutoReceipt{nonce:old_nonce,deposit:a.deposit.clone(),amount,remaining:a.total_cap-a.swept,split:out};
  e.events().publish((symbol_short!("autosweep"),a.deposit,owner(&e)),receipt.clone());Ok(receipt)
 }
 pub fn preview(e:Env,amount:i128)->Result<Receipt,Error>{let r=active(&e).ok_or(Error::Unconfigured)?;quote(amount,&r)}
 pub fn pay_checked(e:Env,payer:Address,amount:i128,expected:Rule)->Result<Receipt,Error>{
  let own=e.current_contract_address(); let worker=owner(&e);let a=asset(&e);
  let r=active(&e).ok_or(Error::Unconfigured)?;if r!=expected{return Err(Error::StaleRule)};valid(&e,&r)?;
  let out=quote(amount,&r)?;
  if matches!(autostate(&e),Some(a) if a.enabled && a.deposit==payer) || payer==own || payer==worker || (out.cashout>0 && payer==r.cashout) || (out.savings>0 && matches!(&r.savings,Savings::Wallet(a) if a==&payer)) {return Err(Error::SelfPay)};
  payer.require_auth();extend_instance(&e);extend_rule(&e);let t=token::Client::new(&e,&a);let before=t.balance(&own);
  if out.spendable>0 {t.transfer(&payer,&worker,&out.spendable);}
  if out.cashout>0 {t.transfer(&payer,&r.cashout,&out.cashout);}
  if out.savings>0 {match &r.savings {
   Savings::Wallet(dst)=>t.transfer(&payer,dst,&out.savings),
   Savings::Blend=>{t.transfer(&payer,&own,&out.savings);submit_supply(&e,out.savings)?;}
  }}
  // Do not retain any newly routed payout as idle balance, or consume unrelated existing funds.
  if t.balance(&own)!=before{return Err(Error::UnexpectedTransfer)};
  e.events().publish((symbol_short!("paid"),payer,worker),out.clone());Ok(out)
 }
 pub fn withdraw(e:Env,amount:i128)->Result<(),Error>{
  let worker=owner(&e);worker.require_auth();if amount<=0{return Err(Error::InvalidAmount)};
  let own=e.current_contract_address();let a=asset(&e);let t=token::Client::new(&e,&a);let before=t.balance(&worker);
  let p=pool(&e);identity(&e,&a,&p)?;let c=PoolClient::new(&e,&p);let i=reserve_index(&e,&c,&a)?;let pre=c.get_positions(&own);
  let reported=c.submit(&own,&own,&worker,&vec![&e,Request{request_type:1,address:a.clone(),amount}]);let post=c.get_positions(&own);
  if reported!=post || reserve_index(&e,&c,&a)?!=i {return Err(Error::UnexpectedPosition)};check_position(&pre,&post,i,false)?;extend_instance(&e);
  if t.balance(&worker).checked_sub(before)!=Some(amount){return Err(Error::UnexpectedTransfer)};Ok(())
 }
 // Arbitrary direct transfer into a vault is not an automatic payment. Owner can recover idle funds.
 pub fn sweep_idle(e:Env,amount:i128)->Result<(),Error>{let worker=owner(&e);worker.require_auth();if amount<=0{return Err(Error::InvalidAmount)};token::Client::new(&e,&asset(&e)).transfer(&e.current_contract_address(),&worker,&amount);extend_instance(&e);Ok(())}
}
#[cfg(test)] mod test;
