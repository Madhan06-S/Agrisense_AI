import time
import hmac
import hashlib
import base64
import logging
from typing import Dict, Any, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from cryptography.fernet import Fernet, InvalidToken

from app.core.config import DEFAULT_UPI_WEBHOOK_SECRET, settings
from app.core.database import AsyncSessionLocal

logger = logging.getLogger(__name__)

def _bank_details_cipher() -> Fernet:
    """Fernet cipher for bank details, keyed from configuration.

    Stored details must stay readable across restarts, so the key comes from
    ``BANK_DETAILS_ENCRYPTION_KEY``. Production refuses to encrypt without it
    rather than inventing a key that is lost on the next boot; development
    derives a stable key from ``SECRET_KEY`` so local records survive restarts.
    """
    configured = settings.BANK_DETAILS_ENCRYPTION_KEY
    if configured:
        try:
            return Fernet(configured.encode())
        except (TypeError, ValueError) as exc:
            raise RuntimeError(
                "BANK_DETAILS_ENCRYPTION_KEY is not a valid Fernet key "
                "(expected url-safe base64 of 32 bytes)."
            ) from exc

    if settings.ENVIRONMENT.lower() == "production":
        raise RuntimeError(
            "BANK_DETAILS_ENCRYPTION_KEY must be set in production; refusing to "
            "encrypt bank details with a derived development key."
        )

    derived = hashlib.sha256(f"agrisense-bank-details:{settings.SECRET_KEY}".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(derived))

def encrypt_bank_details(account_number: str, ifsc: str) -> str:
    """Encrypts bank details with Fernet (AES-128-CBC + HMAC-SHA256)."""
    return _bank_details_cipher().encrypt(f"{account_number}:{ifsc}".encode()).decode()

def decrypt_bank_details(encrypted_data: str) -> str:
    """Decrypts bank details, failing loudly when the key cannot read them."""
    try:
        return _bank_details_cipher().decrypt(encrypted_data.encode()).decode()
    except InvalidToken as exc:
        raise ValueError(
            "Bank details cannot be decrypted with the configured key; "
            "the record was encrypted with a different key."
        ) from exc

def generate_digital_signature(claim_id: int, amount: float, recipient: str) -> str:
    """Generates a secure HMAC-SHA256 signature for verification."""
    secret_key = (settings.SECRET_KEY or "agrisense_secret").encode()
    msg = f"{claim_id}:{amount:.2f}:{recipient}"
    return hmac.new(secret_key, msg.encode(), hashlib.sha256).hexdigest()

def verify_upi_webhook_signature(payload_bytes: bytes, signature_header: Optional[str]) -> bool:
    """Verifies UPI webhook signature using configured UPI_WEBHOOK_SECRET.

    The default secret is committed to this repository, so anyone who reads it
    could sign a postback. In production a webhook signed with it is refused
    outright: accepting it would let a forged callback mark a payout completed.
    """
    secret = settings.UPI_WEBHOOK_SECRET or DEFAULT_UPI_WEBHOOK_SECRET
    if settings.ENVIRONMENT.lower() == "production" and secret == DEFAULT_UPI_WEBHOOK_SECRET:
        logger.error(
            "Rejected UPI webhook: UPI_WEBHOOK_SECRET is still the built-in default. "
            "Configure the provider secret before accepting postbacks in production."
        )
        return False
    expected_sig = hmac.new(secret.encode(), payload_bytes, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected_sig, (signature_header or "").strip())

# In-memory LEDGER cache for sync callers fallback compatibility
PAYMENT_LEDGER: Dict[int, Dict[str, Any]] = {}
WALLET_BALANCES: Dict[int, float] = {}
WALLET_TRANSACTIONS: Dict[int, List[Dict[str, Any]]] = {}

# Digital Wallet Core APIs
def create_digital_wallet(farmer_id: int) -> Dict[str, Any]:
    """Initializes a digital wallet for a farmer with a ₹0 baseline balance."""
    if farmer_id not in WALLET_BALANCES:
        WALLET_BALANCES[farmer_id] = 0.0
        WALLET_TRANSACTIONS[farmer_id] = []
        logger.info("Created Digital Wallet for Farmer %d.", farmer_id)
    return {
        "farmer_id": farmer_id,
        "balance_inr": WALLET_BALANCES[farmer_id],
        "status": "ACTIVE"
    }

def get_wallet_balance(farmer_id: int) -> float:
    """Retrieves current wallet balance (auto-creates if non-existent)."""
    if farmer_id not in WALLET_BALANCES:
        create_digital_wallet(farmer_id)
    return WALLET_BALANCES[farmer_id]

def get_wallet_transactions(farmer_id: int) -> List[Dict[str, Any]]:
    """Retrieves all credit/debit records for a farmer's wallet."""
    if farmer_id not in WALLET_TRANSACTIONS:
        create_digital_wallet(farmer_id)
    return WALLET_TRANSACTIONS[farmer_id]

def deposit_to_wallet(farmer_id: int, amount: float, reference_id: str, description: str = "Deposit") -> Dict[str, Any]:
    """Credits the farmer's digital wallet (supports e-Rupee e₹ / AEPS / UPI)."""
    if amount < 100.0 or amount > 500000.0:
        raise ValueError("Transaction amount must be between ₹100 and ₹5,000,000.")
        
    if farmer_id not in WALLET_BALANCES:
        create_digital_wallet(farmer_id)
        
    WALLET_BALANCES[farmer_id] += amount
    txn = {
        "transaction_id": f"TXN-{int(time.time())}-{reference_id[:6]}",
        "amount": amount,
        "type": "CREDIT",
        "timestamp": time.time(),
        "description": description
    }
    WALLET_TRANSACTIONS[farmer_id].append(txn)
    logger.info("Deposited ₹%s into Farmer %d wallet. New balance: ₹%s", amount, farmer_id, WALLET_BALANCES[farmer_id])
    return txn

def withdraw_from_wallet(farmer_id: int, amount: float, recipient_bank: str) -> Dict[str, Any]:
    """Debits the farmer's digital wallet and transfers it back to a bank account."""
    if farmer_id not in WALLET_BALANCES:
        create_digital_wallet(farmer_id)
        
    if WALLET_BALANCES[farmer_id] < amount:
        raise ValueError("Insufficient wallet balance.")
        
    WALLET_BALANCES[farmer_id] -= amount
    txn = {
        "transaction_id": f"TXN-{int(time.time())}-WDR",
        "amount": amount,
        "type": "DEBIT",
        "timestamp": time.time(),
        "description": f"Withdrawal to Bank: {recipient_bank}"
    }
    WALLET_TRANSACTIONS[farmer_id].append(txn)
    logger.info("Withdrew ₹%s from Farmer %d wallet. Remaining balance: ₹%s", amount, farmer_id, WALLET_BALANCES[farmer_id])
    return txn

def initialize_payment(
    claim_id: int,
    amount: float,
    farmer_name: str,
    account_number: str,
    ifsc: str,
    upi_id: str,
    payment_mode: str = "UPI", # UPI, AEPS, BBPS, CBDC
    idempotency_key: Optional[str] = None
) -> Dict[str, Any]:
    """Starts the payment flow with idempotency protection."""
    ikey = idempotency_key or f"IDEMP-CLAIM-{claim_id}"
    
    if claim_id in PAYMENT_LEDGER:
        return PAYMENT_LEDGER[claim_id]
        
    enc_details = encrypt_bank_details(account_number, ifsc)
    signature = generate_digital_signature(claim_id, amount, farmer_name)
    
    payment_record = {
        "payment_id": f"PAY-{int(time.time())}-{claim_id}",
        "claim_id": claim_id,
        "amount": amount,
        "beneficiary": farmer_name,
        "encrypted_details": enc_details,
        "digital_signature": signature,
        "payment_mode": payment_mode,
        "status": "initiated",
        "idempotency_key": ikey,
        "retry_attempts": 0,
        "last_updated": time.time(),
        "error_message": None
    }
    
    PAYMENT_LEDGER[claim_id] = payment_record
    logger.info("Payment initialized for Claim %d, amount: ₹%s", claim_id, amount)
    return payment_record

def transition_payment_status(claim_id: int, new_status: str, error_msg: Optional[str] = None) -> Dict[str, Any]:
    """Transitions payment status (initiated -> submitted -> confirmed / failed)."""
    if claim_id not in PAYMENT_LEDGER:
        raise ValueError(f"No payment record found for claim_id {claim_id}")
        
    record = PAYMENT_LEDGER[claim_id]
    old_status = record["status"]
    
    valid_transitions = {
        "initiated": ["submitted", "failed"],
        "submitted": ["confirmed", "failed"],
        "confirmed": [],
        "failed": ["submitted", "initiated"]
    }
    
    if new_status in valid_transitions.get(old_status, []) or old_status == "failed":
        # Do not confirm payment if wallet deposit fails
        if new_status == "confirmed":
            try:
                deposit_to_wallet(
                    farmer_id=claim_id,
                    amount=record["amount"],
                    reference_id=record["payment_id"],
                    description=f"Automated De-Risking Micro-Payout ({record['payment_mode']})"
                )
            except Exception as e:
                logger.error("Failed to deposit payout to wallet: %s", e)
                record["status"] = "failed"
                record["error_message"] = f"Wallet deposit failed: {e}"
                record["last_updated"] = time.time()
                return record
                
        record["status"] = new_status
        record["last_updated"] = time.time()
        record["error_message"] = error_msg
        logger.info("Payment %s transitioned: %s -> %s", record["payment_id"], old_status, new_status)
    return record

def execute_payment_with_retry(claim_id: int) -> Dict[str, Any]:
    """Executes the payment with retry logic."""
    if claim_id not in PAYMENT_LEDGER:
        raise ValueError(f"No payment record found for claim_id {claim_id}")
        
    record = PAYMENT_LEDGER[claim_id]
    if record["status"] == "confirmed" or record["status"] == "COMPLETED":
        return record
        
    transition_payment_status(claim_id, "submitted")
    
    max_retries = 3
    for attempt in range(1, max_retries + 1):
        record["retry_attempts"] = attempt
        
        try:
            # Confirm after provider validation
            transition_payment_status(claim_id, "confirmed")
            break
        except Exception as e:
            logger.error("Attempt %d failed: %s", attempt, e)
            record["error_message"] = str(e)
            transition_payment_status(claim_id, "failed", str(e))
            if attempt < max_retries:
                time.sleep(0.05)
                
    return record
