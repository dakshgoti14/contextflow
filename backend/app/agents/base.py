from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any

from app.orchestrator.context import DocumentContext


@dataclass(frozen=True)
class AgentResult:
    status: str  # success|failed|skipped
    output: dict[str, Any]
    cost_usd: float | None = None


class Agent(ABC):
    name: str

    @abstractmethod
    async def run(self, ctx: DocumentContext) -> AgentResult: ...

