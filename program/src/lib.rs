//! PerpDojo — on-chain verifiable paper-trading ledger for perpetuals practice.
//!
//! PerpDojo lets anyone practice perpetual futures trading against live market
//! prices without risking real money, while recording every position on Solana
//! so the resulting track record is tamper-evident and portable.
//!
//! Design notes:
//! - Prices are client-attested (the frontend reads Pyth price accounts on
//!   mainnet and submits the observed value). The program cannot verify a
//!   mainnet price from devnet, so it enforces everything it *can* verify:
//!   immutable entry terms, owner-only close, and PnL math computed on-chain
//!   from the recorded entry/exit prices with losses capped at collateral.
//! - A position account is a PDA seeded by ["position", owner, nonce], so a
//!   wallet's full history is enumerable with getProgramAccounts.
//! - All USD amounts are micro-USD (value * 1_000_000) in u64/i64.

use solana_program::{
    account_info::{next_account_info, AccountInfo},
    clock::Clock,
    entrypoint,
    entrypoint::ProgramResult,
    msg,
    program::invoke_signed,
    program_error::ProgramError,
    pubkey::Pubkey,
    system_instruction,
    sysvar::Sysvar,
};

solana_program::declare_id!("HYrpKTuGuvxWHHCVFiyg2gGkHQLNbv3Ts965NrEk98s7");

/// Account discriminator: ASCII "PERPDOJO".
const DISCRIMINATOR: [u8; 8] = *b"PERPDOJO";
/// Fixed account size in bytes.
const POSITION_LEN: usize = 160;

// Field offsets.
const OFF_OWNER: usize = 8;
const OFF_MARKET: usize = 40;
const OFF_SIDE: usize = 41;
const OFF_STATUS: usize = 42;
const OFF_LEVERAGE: usize = 43;
const OFF_NONCE: usize = 44;
const OFF_ENTRY: usize = 52;
const OFF_EXIT: usize = 60;
const OFF_SIZE: usize = 68;
const OFF_COLLATERAL: usize = 76;
const OFF_PNL: usize = 84;
const OFF_OPENED: usize = 92;
const OFF_CLOSED: usize = 100;

const SIDE_LONG: u8 = 0;
const SIDE_SHORT: u8 = 1;

const STATUS_OPEN: u8 = 0;
const STATUS_CLOSED: u8 = 1;
const STATUS_LIQUIDATED: u8 = 2;

const MAX_LEVERAGE: u8 = 50;
const MAX_MARKET: u8 = 16;

entrypoint!(process_instruction);

pub fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    instruction_data: &[u8],
) -> ProgramResult {
    let (tag, rest) = instruction_data
        .split_first()
        .ok_or(ProgramError::InvalidInstructionData)?;
    match tag {
        0 => open_position(program_id, accounts, rest),
        1 => close_position(program_id, accounts, rest),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}

fn read_u64(data: &[u8], offset: usize) -> Result<u64, ProgramError> {
    let bytes: [u8; 8] = data
        .get(offset..offset + 8)
        .ok_or(ProgramError::InvalidInstructionData)?
        .try_into()
        .map_err(|_| ProgramError::InvalidInstructionData)?;
    Ok(u64::from_le_bytes(bytes))
}

fn write_u64(data: &mut [u8], offset: usize, value: u64) {
    data[offset..offset + 8].copy_from_slice(&value.to_le_bytes());
}

fn write_i64(data: &mut [u8], offset: usize, value: i64) {
    data[offset..offset + 8].copy_from_slice(&value.to_le_bytes());
}

/// OpenPosition data: nonce u64 | market u8 | side u8 | leverage u8 |
/// entry_price u64 | size_usd u64 | collateral_usd u64
/// Accounts: owner (signer, writable), position PDA (writable), system program.
fn open_position(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    data: &[u8],
) -> ProgramResult {
    let accounts_iter = &mut accounts.iter();
    let owner = next_account_info(accounts_iter)?;
    let position = next_account_info(accounts_iter)?;
    let system_program = next_account_info(accounts_iter)?;

    if !owner.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if data.len() < 8 + 3 + 24 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let nonce = read_u64(data, 0)?;
    let market = data[8];
    let side = data[9];
    let leverage = data[10];
    let entry_price = read_u64(data, 11)?;
    let size_usd = read_u64(data, 19)?;
    let collateral_usd = read_u64(data, 27)?;

    if market > MAX_MARKET || side > SIDE_SHORT {
        return Err(ProgramError::InvalidInstructionData);
    }
    if leverage == 0 || leverage > MAX_LEVERAGE {
        return Err(ProgramError::InvalidInstructionData);
    }
    if entry_price == 0 || size_usd == 0 || collateral_usd == 0 {
        return Err(ProgramError::InvalidInstructionData);
    }
    // Notional may not exceed collateral * leverage.
    let max_size = collateral_usd
        .checked_mul(leverage as u64)
        .ok_or(ProgramError::ArithmeticOverflow)?;
    if size_usd > max_size {
        return Err(ProgramError::InvalidInstructionData);
    }

    let (expected_pda, bump) = Pubkey::find_program_address(
        &[b"position", owner.key.as_ref(), &nonce.to_le_bytes()],
        program_id,
    );
    if expected_pda != *position.key {
        return Err(ProgramError::InvalidSeeds);
    }
    if !position.data_is_empty() {
        return Err(ProgramError::AccountAlreadyInitialized);
    }

    let rent = solana_program::rent::Rent::get()?;
    let lamports = rent.minimum_balance(POSITION_LEN);
    invoke_signed(
        &system_instruction::create_account(
            owner.key,
            position.key,
            lamports,
            POSITION_LEN as u64,
            program_id,
        ),
        &[owner.clone(), position.clone(), system_program.clone()],
        &[&[
            b"position",
            owner.key.as_ref(),
            &nonce.to_le_bytes(),
            &[bump],
        ]],
    )?;

    let clock = Clock::get()?;
    let mut buf = position.try_borrow_mut_data()?;
    buf[0..8].copy_from_slice(&DISCRIMINATOR);
    buf[OFF_OWNER..OFF_OWNER + 32].copy_from_slice(owner.key.as_ref());
    buf[OFF_MARKET] = market;
    buf[OFF_SIDE] = side;
    buf[OFF_STATUS] = STATUS_OPEN;
    buf[OFF_LEVERAGE] = leverage;
    write_u64(&mut buf, OFF_NONCE, nonce);
    write_u64(&mut buf, OFF_ENTRY, entry_price);
    write_u64(&mut buf, OFF_EXIT, 0);
    write_u64(&mut buf, OFF_SIZE, size_usd);
    write_u64(&mut buf, OFF_COLLATERAL, collateral_usd);
    write_i64(&mut buf, OFF_PNL, 0);
    write_i64(&mut buf, OFF_OPENED, clock.unix_timestamp);
    write_i64(&mut buf, OFF_CLOSED, 0);

    msg!("PerpDojo: position opened");
    Ok(())
}

/// ClosePosition data: exit_price u64 | liquidated u8
/// Accounts: owner (signer), position PDA (writable).
/// PnL is computed on-chain; losses are capped at collateral (liquidation).
fn close_position(
    _program_id: &Pubkey,
    accounts: &[AccountInfo],
    data: &[u8],
) -> ProgramResult {
    let accounts_iter = &mut accounts.iter();
    let owner = next_account_info(accounts_iter)?;
    let position = next_account_info(accounts_iter)?;

    if !owner.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if data.len() < 9 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let exit_price = read_u64(data, 0)?;
    let liquidated_flag = data[8] != 0;
    if exit_price == 0 {
        return Err(ProgramError::InvalidInstructionData);
    }

    let mut buf = position.try_borrow_mut_data()?;
    if buf.len() != POSITION_LEN || buf[0..8] != DISCRIMINATOR {
        return Err(ProgramError::InvalidAccountData);
    }
    if buf[OFF_OWNER..OFF_OWNER + 32] != owner.key.to_bytes() {
        return Err(ProgramError::IllegalOwner);
    }
    if buf[OFF_STATUS] != STATUS_OPEN {
        return Err(ProgramError::InvalidAccountData);
    }

    let side = buf[OFF_SIDE];
    let entry_price = read_u64(&buf, OFF_ENTRY)?;
    let size_usd = read_u64(&buf, OFF_SIZE)?;
    let collateral_usd = read_u64(&buf, OFF_COLLATERAL)?;

    // PnL in micro-USD using i128 intermediates:
    // long:  size * (exit - entry) / entry
    // short: size * (entry - exit) / entry
    let entry = entry_price as i128;
    let exit = exit_price as i128;
    let diff = if side == SIDE_LONG {
        exit - entry
    } else {
        entry - exit
    };
    let mut pnl: i128 = (size_usd as i128) * diff / entry;

    let collateral = collateral_usd as i128;
    let mut status = STATUS_CLOSED;
    if liquidated_flag || pnl <= -collateral {
        pnl = -collateral;
        status = STATUS_LIQUIDATED;
    }
    let pnl_i64: i64 = pnl
        .try_into()
        .map_err(|_| ProgramError::ArithmeticOverflow)?;

    let clock = Clock::get()?;
    buf[OFF_STATUS] = status;
    write_u64(&mut buf, OFF_EXIT, exit_price);
    write_i64(&mut buf, OFF_PNL, pnl_i64);
    write_i64(&mut buf, OFF_CLOSED, clock.unix_timestamp);

    msg!("PerpDojo: position closed");
    Ok(())
}
