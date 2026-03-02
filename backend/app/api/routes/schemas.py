from __future__ import annotations

import json
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_auth_context, require_roles
from app.db.models import FeedbackEvent, Role, SchemaDefinition
from app.db.session import get_db
from app.llm.provider import provider
from app.utils.ids import new_uuid

router = APIRouter()


class ProposeSchemaRequest(BaseModel):
    doc_type: str = Field(min_length=1, max_length=200)
    sample_text: str | None = None


class SchemaOut(BaseModel):
    id: uuid.UUID
    doc_type: str
    version: int
    json_schema: dict
    is_active: bool


@router.post("/propose", response_model=dict)
async def propose_schema(
    body: ProposeSchemaRequest,
    ctx: AuthContext = Depends(require_roles(Role.admin, Role.reviewer)),
) -> dict:
    _ = ctx
    system = (
        "You are a JSON Schema architect for enterprise document processing. "
        "Given a document type and optional sample text, produce a JSON Schema (draft-07) "
        "that captures the key structured fields for that document type. "
        "Return ONLY valid JSON, no prose. Use descriptive field names and add a 'description' "
        "for each property. Include a 'required' array for mandatory fields."
    )
    sample_context = f"\n\nSample document text:\n{body.sample_text[:3000]}" if body.sample_text else ""
    user = f"Document type: {body.doc_type}{sample_context}\n\nReturn a JSON Schema object."

    completion = provider.chat(system=system, user=user)

    proposed: dict = {}
    try:
        proposed = json.loads(completion.text)
    except Exception:  # noqa: BLE001
        # Best-effort: extract JSON block from LLM response
        import re
        m = re.search(r"\{[\s\S]+\}", completion.text)
        if m:
            try:
                proposed = json.loads(m.group(0))
            except Exception:  # noqa: BLE001
                pass

    if not proposed:
        # Fallback schema if parsing fails
        proposed = {
            "type": "object",
            "title": body.doc_type,
            "properties": {
                "id": {"type": "string", "description": "Unique document identifier"},
                "date": {"type": "string", "format": "date", "description": "Document date"},
                "amount": {"type": "number", "description": "Primary monetary amount"},
                "issuer": {"type": "string", "description": "Issuing party"},
                "recipient": {"type": "string", "description": "Receiving party"},
            },
            "required": ["id", "date"],
        }

    return {
        "doc_type": body.doc_type,
        "proposed_schema": proposed,
    }


class ApproveSchemaRequest(BaseModel):
    doc_type: str = Field(min_length=1, max_length=200)
    json_schema: dict


@router.post("/approve", response_model=SchemaOut)
async def approve_schema(
    body: ApproveSchemaRequest,
    ctx: AuthContext = Depends(require_roles(Role.admin, Role.reviewer)),
    db: AsyncSession = Depends(get_db),
) -> SchemaOut:
    existing_active = (
        await db.execute(
            select(SchemaDefinition)
            .where(
                SchemaDefinition.tenant_id == ctx.tenant_id,
                SchemaDefinition.doc_type == body.doc_type,
                SchemaDefinition.is_active == True,  # noqa: E712
            )
            .order_by(SchemaDefinition.version.desc())
        )
    ).scalars().first()
    next_version = 1 if existing_active is None else int(existing_active.version) + 1

    if existing_active is not None:
        await db.execute(
            update(SchemaDefinition).where(SchemaDefinition.id == existing_active.id).values(is_active=False)
        )

    schema = SchemaDefinition(
        id=new_uuid(),
        tenant_id=ctx.tenant_id,
        doc_type=body.doc_type,
        version=next_version,
        json_schema=body.json_schema,
        is_active=True,
        created_at=datetime.utcnow(),
    )
    db.add(schema)
    db.add(
        FeedbackEvent(
            id=new_uuid(),
            tenant_id=ctx.tenant_id,
            document_id=None,
            user_id=ctx.user_id,
            event_type="schema_approved",
            payload={"doc_type": body.doc_type, "version": next_version},
            created_at=datetime.utcnow(),
        )
    )
    await db.commit()
    return SchemaOut(id=schema.id, doc_type=schema.doc_type, version=schema.version, json_schema=schema.json_schema, is_active=True)


@router.get("", response_model=list[SchemaOut])
async def list_schemas(
    ctx: AuthContext = Depends(get_auth_context),
    db: AsyncSession = Depends(get_db),
) -> list[SchemaOut]:
    schemas = (
        await db.execute(
            select(SchemaDefinition)
            .where(SchemaDefinition.tenant_id == ctx.tenant_id, SchemaDefinition.is_active == True)  # noqa: E712
            .order_by(SchemaDefinition.doc_type.asc())
        )
    ).scalars().all()
    return [
        SchemaOut(id=s.id, doc_type=s.doc_type, version=s.version, json_schema=s.json_schema, is_active=s.is_active)
        for s in schemas
    ]
