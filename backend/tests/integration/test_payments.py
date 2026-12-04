import hmac
import hashlib
import pytest
from app.core.config import DEFAULT_UPI_WEBHOOK_SECRET, settings
from app.payments.upi import generate_upi_link, verify_upi_webhook
from app.payments.neft import validate_ifsc, process_neft_transfer
from app.payments.pmkisan import verify_pm_kisan_dbt
from app.payments.state_machine import (
    initialize_payment,
    execute_payment_with_retry,
    transition_payment_status,
    verify_upi_webhook_signature,
    PAYMENT_LEDGER,
    encrypt_bank_details,
    decrypt_bank_details
)

def test_upi_link_generation():
    link = generate_upi_link("test@upi", "Ramesh Patel", 1200.50, "TXN999")
    assert "upi://pay?" in link
    assert "pa=test%40upi" in link or "pa=test@upi" in link
    assert "am=1200.50" in link
    assert "tr=TXN999" in link

def test_neft_validation_and_processing():
    assert validate_ifsc("SBIN0001234")
    assert not validate_ifsc("SBIN01234") # too short
    
    res = process_neft_transfer("1234567890", "SBIN0001234", "Ramesh Patel", 50000.0)
    assert res["status"] == "SUCCESS"
    assert "NEFT-" in res["transaction_reference"]

def test_pm_kisan_verification():
    # Valid active beneficiary Aadhaar
    res = verify_pm_kisan_dbt("123456789012")
    assert res["verified"]
    assert res["pm_kisan_id"] == "PMK-983421"
    
    # Non-existent Aadhaar
    res_fake = verify_pm_kisan_dbt("999999999999")
    assert not res_fake["verified"]
    assert res_fake["error"] == "BENEFICIARY_NOT_FOUND"

def test_bank_details_stay_decryptable_with_a_configured_key(monkeypatch):
    from cryptography.fernet import Fernet

    key = Fernet.generate_key().decode()
    monkeypatch.setattr(settings, "BANK_DETAILS_ENCRYPTION_KEY", key)

    encrypted = encrypt_bank_details("1234567890", "SBIN0001234")
    # The cipher is rebuilt from config on every call: the same key still reads
    # the record, so nothing depends on a key generated in this process.
    assert decrypt_bank_details(encrypted) == "1234567890:SBIN0001234"

    monkeypatch.setattr(settings, "BANK_DETAILS_ENCRYPTION_KEY", Fernet.generate_key().decode())
    with pytest.raises(ValueError):
        decrypt_bank_details(encrypted)


def test_production_refuses_to_encrypt_without_a_configured_key(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "BANK_DETAILS_ENCRYPTION_KEY", None)

    with pytest.raises(RuntimeError):
        encrypt_bank_details("1234567890", "SBIN0001234")


def test_payment_encryption_state_machine_and_idempotency():
    # Test details encryption
    enc = encrypt_bank_details("1234567890", "SBIN0001234")
    dec = decrypt_bank_details(enc)
    assert dec == "1234567890:SBIN0001234"
    
    # State machine flow
    claim_id = 7777
    init = initialize_payment(
        claim_id=claim_id,
        amount=25000.0,
        farmer_name="Ramesh Patel",
        account_number="1234567890",
        ifsc="SBIN0001234",
        upi_id="ramesh@upi",
        payment_mode="NEFT",
        idempotency_key="IDEMP-7777"
    )
    assert init["status"] in ["initiated", "INITIATED"]
    assert init["claim_id"] == claim_id

    # Idempotency check: duplicate call returns same payment record
    dup_init = initialize_payment(
        claim_id=claim_id,
        amount=25000.0,
        farmer_name="Ramesh Patel",
        account_number="1234567890",
        ifsc="SBIN0001234",
        upi_id="ramesh@upi",
        payment_mode="NEFT",
        idempotency_key="IDEMP-7777"
    )
    assert dup_init["payment_id"] == init["payment_id"]
    
    # Process transition
    p_res = execute_payment_with_retry(claim_id)
    assert p_res["status"] in ["confirmed", "COMPLETED"]

def test_upi_webhook_accepts_valid_signature():
    body = b'{"txn_id":"TXN123","status":"SUCCESS"}'
    secret = (settings.UPI_WEBHOOK_SECRET or "agrisense_upi_webhook_secret_key").encode()
    signature = hmac.new(secret, body, hashlib.sha256).hexdigest()

    result = verify_upi_webhook({"txn_id": "TXN123", "status": "SUCCESS"}, body, signature)

    assert result["verified"] is True
    assert result["transaction_id"] == "TXN123"
    assert result["payout_status"] == "COMPLETED"


def test_upi_webhook_rejects_bad_signature():
    body = b'{"txn_id":"TXN123","status":"SUCCESS"}'
    payload = {"txn_id": "TXN123", "status": "SUCCESS"}
    secret = (settings.UPI_WEBHOOK_SECRET or "agrisense_upi_webhook_secret_key").encode()

    # Forged signature
    forged = verify_upi_webhook(payload, body, "0" * 64)
    assert forged["verified"] is False
    assert forged["payout_status"] is None
    assert forged["error"] == "INVALID_SIGNATURE"

    # Missing signature header
    missing = verify_upi_webhook(payload, body, None)
    assert missing["verified"] is False
    assert missing["error"] == "INVALID_SIGNATURE"

    # Signature that is valid, but for a different body
    other_body = b'{"txn_id":"TXN999","status":"SUCCESS"}'
    other_sig = hmac.new(secret, other_body, hashlib.sha256).hexdigest()
    mismatched = verify_upi_webhook(payload, body, other_sig)
    assert mismatched["verified"] is False


def test_upi_webhook_rejects_default_secret_in_production(monkeypatch):
    body = b'{"txn_id":"TXN123","status":"SUCCESS"}'
    payload = {"txn_id": "TXN123", "status": "SUCCESS"}
    default_sig = hmac.new(DEFAULT_UPI_WEBHOOK_SECRET.encode(), body, hashlib.sha256).hexdigest()

    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "UPI_WEBHOOK_SECRET", DEFAULT_UPI_WEBHOOK_SECRET)

    refused = verify_upi_webhook(payload, body, default_sig)
    assert refused["verified"] is False
    assert refused["payout_status"] is None
    assert refused["error"] == "INVALID_SIGNATURE"

    # A configured provider secret still verifies in production.
    monkeypatch.setattr(settings, "UPI_WEBHOOK_SECRET", "provider-issued-secret")
    configured_sig = hmac.new(b"provider-issued-secret", body, hashlib.sha256).hexdigest()
    assert verify_upi_webhook(payload, body, configured_sig)["verified"] is True


def test_upi_webhook_signature_verification():
    payload = b'{"txn_id":"TXN123","status":"SUCCESS"}'
    secret = (settings.UPI_WEBHOOK_SECRET or "agrisense_upi_webhook_secret_key").encode()
    valid_sig = hmac.new(secret, payload, hashlib.sha256).hexdigest()
    
    # Valid signature
    assert verify_upi_webhook_signature(payload, valid_sig) is True
    
    # Invalid signature rejected
    assert verify_upi_webhook_signature(payload, "invalid_signature_hash") is False
