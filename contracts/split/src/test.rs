use super::*;
use soroban_sdk::{testutils::Address as _, token};
struct Fixture { env: Env, id: Address, token: Address, payer: Address, worker: Address, savings: Address, cashout: Address }
impl Fixture {
    fn new(balance: i128) -> Self {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let token = env.register_stellar_asset_contract_v2(admin).address();
        let payer = Address::generate(&env);
        let worker = Address::generate(&env);
        let savings = Address::generate(&env);
        let cashout = Address::generate(&env);
        let id = env.register(SplitContract, (token.clone(), Address::generate(&env)));
        token::StellarAssetClient::new(&env, &token).mint(&payer, &balance);
        Self { env, id, token, payer, worker, savings, cashout }
    }
    fn client(&self) -> SplitContractClient<'_> { SplitContractClient::new(&self.env, &self.id) }
    fn balances(&self) -> (i128,i128,i128,i128,i128) {
        let t = token::Client::new(&self.env, &self.token);
        (t.balance(&self.payer),t.balance(&self.worker),t.balance(&self.savings),t.balance(&self.cashout),t.balance(&self.id))
    }
    fn rule(&self, savings_bps: u32, cashout_bps: u32) -> Rule {
        Rule { savings: self.savings.clone(), cashout: self.cashout.clone(), savings_bps, cashout_bps }
    }
}
#[test]
fn splits_500_into_350_100_50() {
    let f = Fixture::new(500); let c = f.client(); let r = f.rule(2000, 1000);
    c.set_rule(&f.worker, &r);
    assert_eq!(c.preview(&f.worker, &500), Receipt {spendable:350,savings:100,cashout:50});
    assert_eq!(c.pay_checked(&f.payer,&f.worker,&500,&Some(r)), Receipt{spendable:350,savings:100,cashout:50});
    assert_eq!(f.balances(), (0,350,100,50,0));
}
#[test]
fn rounding_dust_goes_to_spendable_and_zero_legs_skipped() {
    let f = Fixture::new(7); let c = f.client(); let r = f.rule(2000,1000);
    c.set_rule(&f.worker,&r);
    assert_eq!(c.pay(&f.payer,&f.worker,&7), Receipt{spendable:6,savings:1,cashout:0});
    assert_eq!(f.balances(),(0,6,1,0,0));
}
#[test]
fn no_rule_and_clear_go_to_worker() {
    let f = Fixture::new(20);let c=f.client();
    assert_eq!(c.pay_checked(&f.payer,&f.worker,&10,&None).spendable,10);
    c.set_rule(&f.worker,&f.rule(2000,1000)); c.clear_rule(&f.worker);
    assert!(c.get_rule(&f.worker).is_none());
    assert_eq!(c.pay_checked(&f.payer,&f.worker,&10,&None).spendable,10);
    assert_eq!(f.balances(),(0,20,0,0,0));
}
#[test]
fn invalid_bps_and_amounts_fail_without_moves() {
    let f=Fixture::new(500);let c=f.client();
    assert!(c.try_set_rule(&f.worker,&f.rule(6000,5000)).is_err());
    assert!(c.try_set_rule(&f.worker,&f.rule(u32::MAX,1)).is_err());
    assert!(c.try_pay(&f.payer,&f.worker,&0).is_err());
    assert!(c.try_pay(&f.payer,&f.worker,&-1).is_err());
    assert_eq!(f.balances(),(500,0,0,0,0));
}
#[test]
fn no_auth_cannot_update_or_clear_or_pay() {
    let f=Fixture::new(500);let c=f.client(); let rule=f.rule(2000,1000);
    c.set_rule(&f.worker,&rule);
    f.env.mock_auths(&[]);
    assert!(c.try_set_rule(&f.worker,&f.rule(1,1)).is_err());
    assert!(c.try_clear_rule(&f.worker).is_err());
    assert!(c.try_pay(&f.payer,&f.worker,&500).is_err());
    assert_eq!(c.get_rule(&f.worker),Some(rule));
    assert_eq!(f.balances(),(500,0,0,0,0));
}
#[test]
fn second_transfer_failure_rolls_back_first() {
    let f=Fixture::new(400);let c=f.client();c.set_rule(&f.worker,&f.rule(2000,1000));
    // Worker transfer 350 could succeed, savings transfer 100 cannot. Whole call must revert.
    assert!(c.try_pay(&f.payer,&f.worker,&500).is_err());
    assert_eq!(f.balances(),(400,0,0,0,0));
}
#[test]
fn stale_rule_rejected_before_any_transfer() {
    let f=Fixture::new(500);let c=f.client();let old=f.rule(2000,1000);
    c.set_rule(&f.worker,&old); c.set_rule(&f.worker,&f.rule(1000,2000));
    assert!(c.try_pay_checked(&f.payer,&f.worker,&500,&Some(old)).is_err());
    assert_eq!(f.balances(),(500,0,0,0,0));
}
#[test]
fn repeated_destination_and_100_percent_valid() {
    let f=Fixture::new(500);let c=f.client();let mut r=f.rule(7000,3000);
    r.savings=f.worker.clone(); c.set_rule(&f.worker,&r);
    assert_eq!(c.pay_checked(&f.payer,&f.worker,&500,&Some(r)),Receipt{spendable:0,savings:350,cashout:150});
    assert_eq!(f.balances(),(0,350,0,150,0));
}
#[test]
fn custody_and_self_pay_rejected() {
    let f=Fixture::new(500);let c=f.client();let mut r=f.rule(2000,1000);
    r.savings=f.id.clone();assert!(c.try_set_rule(&f.worker,&r).is_err());
    assert!(c.try_pay(&f.payer,&f.id,&100).is_err());
    r.savings=f.payer.clone();c.set_rule(&f.worker,&r);
    assert!(c.try_pay(&f.payer,&f.worker,&100).is_err());
    assert_eq!(f.balances(),(500,0,0,0,0));
}
#[test]
fn maximum_i128_quote_does_not_overflow() {
    let f=Fixture::new(1);let c=f.client();c.set_rule(&f.worker,&f.rule(9999,1));
    let q=c.preview(&f.worker,&i128::MAX);
    assert_eq!(q.spendable + q.savings + q.cashout,i128::MAX);
    assert_eq!(q.savings,(i128::MAX/10000)*9999+((i128::MAX%10000)*9999)/10000);
}
#[test]
fn saving_and_withdraw_are_explicitly_blocked() {
    let f=Fixture::new(500);let c=f.client();
    assert!(c.try_save(&f.worker,&10).is_err());
    assert!(c.try_withdraw_savings(&f.worker,&10).is_err());
    assert_eq!(f.balances(),(500,0,0,0,0));
}
#[test]
fn compiled_wasm_executes_atomic_split_and_rejects_stale_rule() {
    let env=Env::default(); env.mock_all_auths();
    let token=env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let payer=Address::generate(&env);let worker=Address::generate(&env);let save=Address::generate(&env);let cash=Address::generate(&env);
    let wasm=include_bytes!("../tests/fixtures/split.wasm");
    let id=env.register(wasm.as_slice(),(token.clone(),Address::generate(&env)));
    let c=SplitContractClient::new(&env,&id);let t=token::Client::new(&env,&token);
    token::StellarAssetClient::new(&env,&token).mint(&payer,&900);
    let rule=Rule{savings:save.clone(),cashout:cash.clone(),savings_bps:2000,cashout_bps:1000};
    c.set_rule(&worker,&rule);
    assert_eq!(c.pay_checked(&payer,&worker,&500,&Some(rule.clone())),Receipt{spendable:350,savings:100,cashout:50});
    assert_eq!((t.balance(&payer),t.balance(&worker),t.balance(&save),t.balance(&cash),t.balance(&id)),(400,350,100,50,0));
    assert!(c.try_pay_checked(&payer,&worker,&500,&Some(rule.clone())).is_err());
    assert_eq!((t.balance(&payer),t.balance(&worker),t.balance(&save),t.balance(&cash),t.balance(&id)),(400,350,100,50,0));
    c.clear_rule(&worker);assert!(c.try_pay_checked(&payer,&worker,&100,&Some(rule)).is_err());
    assert_eq!(t.balance(&payer),400);
    assert_eq!(c.pay_checked(&payer,&worker,&100,&None).spendable,100);
    assert_eq!((t.balance(&payer),t.balance(&worker)),(300,450));
}
