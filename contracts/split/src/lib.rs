#![no_std]
//! Private test-only first slice. No deployment or Blend integration has been verified.
mod types;
#[cfg(test)]
mod test;
use soroban_sdk::{contract, contractimpl, symbol_short, token, Address, Env};
pub use types::*;
#[contract]
pub struct SplitContract;

fn validate(env: &Env, worker: &Address, rule: &Rule) -> Result<(), Error> {
    let own = env.current_contract_address();
    if worker == &own || rule.savings == own || rule.cashout == own {
        return Err(Error::InvalidDestination);
    }
    if rule.savings_bps > 10_000 || rule.cashout_bps > 10_000
        || rule.savings_bps + rule.cashout_bps > 10_000 {
        return Err(Error::InvalidSplit);
    }
    Ok(())
}
fn quote(amount: i128, rule: Option<&Rule>) -> Result<Receipt, Error> {
    if amount <= 0 { return Err(Error::InvalidAmount); }
    let (s, c) = rule.map(|r| (r.savings_bps, r.cashout_bps)).unwrap_or((0, 0));
    if s > 10_000 || c > 10_000 || s + c > 10_000 { return Err(Error::InvalidSplit); }
    // Division first prevents amount*bps overflowing at i128::MAX.
    let portion = |bps: u32| {
        let b = i128::from(bps);
        (amount / 10_000) * b + ((amount % 10_000) * b) / 10_000
    };
    let savings = portion(s);
    let cashout = portion(c);
    Ok(Receipt { spendable: amount - savings - cashout, savings, cashout })
}
fn read_rule(env: &Env, worker: &Address) -> Option<Rule> {
    let k = DataKey::Rule(worker.clone());
    let r: Option<Rule> = env.storage().persistent().get(&k);
    // A read does not mutate policy; durable state requires host restoration when archived.
    r
}
fn transfer_split(env: &Env, payer: &Address, worker: &Address, amount: i128, rule: Option<Rule>) -> Result<Receipt, Error> {
    let own = env.current_contract_address();
    if worker == &own || payer == &own { return Err(Error::InvalidDestination); }
    if let Some(ref r) = rule { validate(env, worker, r)?; }
    let receipt = quote(amount, rule.as_ref())?;
    let savings = rule.as_ref().map(|r| &r.savings).unwrap_or(worker);
    let cashout = rule.as_ref().map(|r| &r.cashout).unwrap_or(worker);
    // No self-payment may masquerade as money received; repeated recipients are allowed.
    let legs = [(worker, receipt.spendable), (savings, receipt.savings), (cashout, receipt.cashout)];
    if legs.iter().any(|(to, n)| *n > 0 && *to == payer) { return Err(Error::SelfPayment); }
    payer.require_auth();
    let token: Address = env.storage().instance().get(&DataKey::Token).ok_or(Error::NotInitialized)?;
    let client = token::Client::new(env, &token);
    for (to, n) in legs {
        if n > 0 { client.transfer(payer, to, &n); }
    }
    // A failed token call aborts the enclosing invocation; no partial success or receipt.
    env.events().publish((symbol_short!("paid"), payer.clone(), worker.clone()), receipt.clone());
    Ok(receipt)
}
#[contractimpl]
impl SplitContract {
    pub fn __constructor(env: Env, token: Address, pool: Address) {
        env.storage().instance().set(&DataKey::Token, &token);
        env.storage().instance().set(&DataKey::Pool, &pool);
    }
    pub fn set_rule(env: Env, worker: Address, rule: Rule) -> Result<(), Error> {
        worker.require_auth();
        validate(&env, &worker, &rule)?;
        let key = DataKey::Rule(worker.clone());
        env.storage().persistent().set(&key, &rule);
        // Keep rules durable, bounded by network max TTL, with restoration required if archived.
        let max = env.storage().max_ttl();
        env.storage().persistent().extend_ttl(&key, max / 2, max);
        Ok(())
    }
    pub fn clear_rule(env: Env, worker: Address) {
        worker.require_auth();
        env.storage().persistent().remove(&DataKey::Rule(worker));
    }
    pub fn get_rule(env: Env, worker: Address) -> Option<Rule> { read_rule(&env, &worker) }
    pub fn preview(env: Env, worker: Address, amount: i128) -> Result<Receipt, Error> {
        if worker == env.current_contract_address() { return Err(Error::InvalidDestination); }
        let r = read_rule(&env, &worker);
        quote(amount, r.as_ref())
    }
    // Compatibility method from the provided skeleton. New UI must use pay_checked.
    pub fn pay(env: Env, payer: Address, worker: Address, amount: i128) -> Result<Receipt, Error> {
        let r = read_rule(&env, &worker);
        transfer_split(&env, &payer, &worker, amount, r)
    }
    // Exact preview rule is bound into the payer's signed arguments; any changed terms abort.
    pub fn pay_checked(env: Env, payer: Address, worker: Address, amount: i128, expected: Option<Rule>) -> Result<Receipt, Error> {
        let actual = read_rule(&env, &worker);
        if actual != expected { return Err(Error::StaleRule); }
        transfer_split(&env, &payer, &worker, amount, actual)
    }
    pub fn save(env: Env, worker: Address, amount: i128) -> Result<(), Error> {
        let _ = env; worker.require_auth();
        if amount <= 0 { return Err(Error::InvalidAmount); }
        Err(Error::UnverifiedIntegration)
    }
    pub fn withdraw_savings(env: Env, worker: Address, amount: i128) -> Result<(), Error> {
        let _ = env; worker.require_auth();
        if amount <= 0 { return Err(Error::InvalidAmount); }
        Err(Error::UnverifiedIntegration)
    }
}

