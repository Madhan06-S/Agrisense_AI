import asyncio
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from datetime import datetime, timezone, date
from sqlalchemy import select, text
from app.core.database import AsyncSessionLocal, create_tables
from app.core.security import hash_password
from app.models import (
    User, Farm, Claim, DamageAssessment,
    InsuranceScheme, InsurancePolicy, PolicyCoverage, ParametricTriggerConfig
)
from app.models.user import UserRole
from app.models.claim import ClaimType, ClaimStatus

async def seed():
    print("🌱 Initializing database tables...")
    try:
        await create_tables()
    except Exception as e:
        print(f"⚠️ Skipped PostgreSQL-specific alters (expected on SQLite): {e}")

    async with AsyncSessionLocal() as db:
        # Create users
        users_data = [
            {
                "phone": "9876543210",
                "full_name": "Farmer",
                "role": UserRole.farmer,
                "email": "farmer@example.com",
                "password_hash": hash_password("password123"),
                "aadhaar_number": "123456789012",
                "state": "Maharashtra",
                "district": "Pune",
                "village": "Khed",
                "is_active": True
            },
            {
                "phone": "9876543211",
                "full_name": "Farmer",
                "role": UserRole.farmer,
                "email": "farmer2@example.com",
                "password_hash": hash_password("password123"),
                "aadhaar_number": "987654321098",
                "state": "Uttar Pradesh",
                "district": "Varanasi",
                "village": "Rohania",
                "is_active": True
            },
            {
                "phone": "9876543299",
                "full_name": "Officer",
                "role": UserRole.officer,
                "email": "officer@agrisense.gov.in",
                "password_hash": hash_password("officer123"),
                "state": "Maharashtra",
                "district": "Pune",
                "is_active": True
            },
        ]

        for u in users_data:
            stmt = select(User).where(User.phone == u["phone"])
            res = await db.execute(stmt)
            existing = res.scalars().first()
            if not existing:
                user = User(**u)
                db.add(user)
                await db.flush()
                print(f"Created {u['role'].value}: {u['full_name']} ({u['phone']})")
            else:
                print(f"Found existing: {existing.full_name}")

        # Create supported insurance schemes: PMFBY and RWBCIS (reference data)
        from app.models.insurance_models import InsuranceScheme
        schemes_data = [
            {
                "code": "PMFBY",
                "name": "Pradhan Mantri Fasal Bima Yojana",
                "type": "YIELD_BASED",
                "description": "Yield-Based Crop Insurance Scheme",
                "active": True
            },
            {
                "code": "RWBCIS",
                "name": "Restructured Weather Based Crop Insurance Scheme",
                "type": "WEATHER_INDEX_PARAMETRIC",
                "description": "Weather-Based Index Crop Protection Scheme",
                "active": True
            }
        ]

        for s in schemes_data:
            stmt_s = select(InsuranceScheme).where(InsuranceScheme.code == s["code"])
            res_s = await db.execute(stmt_s)
            existing_s = res_s.scalars().first()
            if not existing_s:
                scheme_obj = InsuranceScheme(**s)
                db.add(scheme_obj)
                await db.flush()
                print(f"Created scheme: {scheme_obj.code} ({scheme_obj.name})")
            else:
                print(f"Found existing scheme: {existing_s.code}")

        # No demo farms, claims, or policies are seeded. Users create them via the app.

        await db.commit()

if __name__ == "__main__":
    asyncio.run(seed())
    print("\nSeed complete. Test users:")
    print("  Farmer: 9876543210")
    print("  Officer: 9876543299")
