//! Minimal slice of Blend's pool interface, from blend-contracts-v2.
use soroban_sdk::{contractclient, contracttype, Address, Env, Val, Vec};

pub const SUPPLY: u32 = 0; // non-collateral
pub const WITHDRAW: u32 = 1;

#[contracttype]
#[derive(Clone)]
pub struct Request {
    pub request_type: u32,
    pub address: Address, // asset
    pub amount: i128,
}

#[contractclient(name = "PoolClient")]
pub trait Pool {
    // Real return type is Positions; Val avoids copying that struct.
    fn submit(env: Env, from: Address, spender: Address, to: Address, requests: Vec<Request>) -> Val;
}
