from __future__ import annotations

"""
Enterprise security concept notes (enforced by code over time):

- Document encryption at rest: envelope encryption (DEK per document), wrapped by KMS-managed KEK.
- PII access control: store masked views by default; require reviewer/admin role to view unmasked content.
- Audit logs: every access to raw docs / sensitive fields writes an AuditLog row.
"""

