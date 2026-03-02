from __future__ import annotations

from prometheus_client import Counter, Histogram

HTTP_REQUESTS_TOTAL = Counter(
    "contextflow_http_requests_total",
    "Total HTTP requests",
    ["method", "path", "status"],
)

HTTP_REQUEST_LATENCY_SECONDS = Histogram(
    "contextflow_http_request_latency_seconds",
    "HTTP request latency in seconds",
    ["method", "path"],
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10),
)

AGENT_RUNS_TOTAL = Counter(
    "contextflow_agent_runs_total",
    "Total agent runs",
    ["agent", "status"],
)

AGENT_RUN_LATENCY_SECONDS = Histogram(
    "contextflow_agent_run_latency_seconds",
    "Agent run latency in seconds",
    ["agent"],
    buckets=(0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 20, 60),
)

