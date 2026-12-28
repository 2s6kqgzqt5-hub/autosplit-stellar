use soroban_sdk::{contracterror, contracttype, Address};
#[contracttype]
pub enum DataKey { Token, Pool, Rule(Address) }
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Rule {
    pub savings: Address,
    pub cashout: Address,
    pub savings_bps: u32,
    pub cashout_bps: u32,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt { pub spendable: i128, pub savings: i128, pub cashout: i128 }
#[contracterror]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Error {
    InvalidSplit = 1, InvalidAmount = 2, InvalidDestination = 3, SelfPayment = 4,
    NotInitialized = 5, StaleRule = 6, UnverifiedIntegration = 7,
}
