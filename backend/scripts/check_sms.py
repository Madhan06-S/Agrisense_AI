#!/usr/bin/env python3
"""
Quick smoke test for the real Fast2SMS notification SMS path.

Requires FAST2SMS_API_KEY to be set (it is not in .env yet — the user
supplied a key that is still on the Fast2SMS sandbox tier).

Usage:
  cd backend
  FAST2SMS_API_KEY=RcS9x... ../.venv/bin/python check_sms.py
"""
import os
import sys
import logging

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

os.environ.setdefault("FAST2SMS_API_KEY", "RcS9xRNQPWpOHydIQFwjLe11A0WvMJ7MOmalIUWXrHxcIPnESHPXV2ROHTtS")

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.copilot.delivery import dispatch_sms_alert

PHONE = "+919876543210"
MESSAGE = "AgriSense: Your claim CLM-1 was approved by your officer. Money will be sent to your bank account."

ok = dispatch_sms_alert(PHONE, MESSAGE)
print(f"\nSMS dispatch to {PHONE}: {'delivered' if ok else 'NOT delivered'}")
