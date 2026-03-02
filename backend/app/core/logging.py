from __future__ import annotations

import logging
import os
import sys
from typing import Any

import structlog


class _DropNoisyRequests(logging.Filter):
    """Suppress 404 access-log lines for paths that don't belong to this app
    (e.g. browser extensions polling /chat_messages, /favicon.ico, etc.)."""

    _IGNORED = ("/chat_messages", "/favicon.ico")

    def filter(self, record: logging.LogRecord) -> bool:
        msg = record.getMessage()
        return not any(path in msg for path in self._IGNORED)


def configure_logging(env: str) -> None:
    log_level = os.getenv("LOG_LEVEL", "INFO").upper()
    logging.basicConfig(
        level=log_level,
        format="%(message)s",
        stream=sys.stdout,
    )

    processors: list[Any] = [
        structlog.contextvars.merge_contextvars,
        structlog.processors.add_log_level,
        structlog.processors.StackInfoRenderer(),
        structlog.processors.format_exc_info,
        structlog.processors.TimeStamper(fmt="iso", utc=True),
    ]

    if env in {"local", "dev"}:
        processors.append(structlog.dev.ConsoleRenderer(colors=False))
    else:
        processors.append(structlog.processors.JSONRenderer())

    structlog.configure(
        processors=processors,
        context_class=dict,
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.make_filtering_bound_logger(getattr(logging, log_level, logging.INFO)),
        cache_logger_on_first_use=True,
    )

    # Suppress noisy 404s from external tools hitting unknown paths
    for name in ("uvicorn.access", "uvicorn"):
        logging.getLogger(name).addFilter(_DropNoisyRequests())

