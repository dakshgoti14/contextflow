from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token, hash_password, verify_password
from app.db.models import Role, Tenant, User
from app.db.session import get_db
from app.utils.ids import new_uuid

router = APIRouter()


class RegisterRequest(BaseModel):
    tenant_name: str = Field(min_length=2, max_length=200)
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


@router.post("/register", response_model=TokenResponse)
async def register(body: RegisterRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    existing = (await db.execute(select(User).where(User.email == body.email))).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    existing_tenant = (await db.execute(select(Tenant).where(Tenant.name == body.tenant_name))).scalar_one_or_none()
    if existing_tenant is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Organisation name already taken")

    tenant = Tenant(id=new_uuid(), name=body.tenant_name, created_at=datetime.utcnow())
    user = User(
        id=new_uuid(),
        tenant_id=tenant.id,
        email=str(body.email).lower(),
        password_hash=hash_password(body.password),
        role=Role.admin,
        is_active=True,
        created_at=datetime.utcnow(),
    )
    db.add(tenant)
    db.add(user)
    await db.commit()

    token = create_access_token(subject=str(user.id), tenant_id=str(tenant.id), role=user.role.value)
    return TokenResponse(access_token=token)


@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    user = (await db.execute(select(User).where(User.email == str(body.email).lower()))).scalar_one_or_none()
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    token = create_access_token(subject=str(user.id), tenant_id=str(user.tenant_id), role=user.role.value)
    return TokenResponse(access_token=token)

