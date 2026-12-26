from __future__ import annotations

import argparse
import os
from pathlib import Path

import uvicorn


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the packaged CaptionFlow backend.")
    parser.add_argument("--host", default=os.environ.get("CAPTIONFLOW_BACKEND_HOST", "127.0.0.1"))
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("CAPTIONFLOW_BACKEND_PORT", "0") or "0"),
    )
    parser.add_argument(
        "--log-level",
        default=os.environ.get("CAPTIONFLOW_BACKEND_LOG_LEVEL", "warning"),
        choices=["critical", "error", "warning", "info", "debug", "trace"],
    )
    return parser.parse_args()


def ensure_parent_dirs() -> None:
    for env_name in (
        "TM_DATA_DIR",
        "TM_SQLITE_PATH",
        "TM_MODELS_DIR",
        "TM_LOGS_DIR",
        "TM_SETTINGS_PATH",
    ):
        value = os.environ.get(env_name)
        if not value:
            continue
        path = Path(value).expanduser()
        parent = path if path.suffix == "" else path.parent
        parent.mkdir(parents=True, exist_ok=True)


def main() -> None:
    args = parse_args()
    if args.port <= 0:
        raise SystemExit("--port must be a positive integer")
    ensure_parent_dirs()
    # Only the desktop sidecar owns this database. Never mark another live
    # instance's jobs as interrupted.
    import fcntl

    from app.core.config import get_settings
    from app.jobs.failure import mark_job_failure
    from app.jobs.repository import JobRepository
    from app.jobs.schemas import JobStatus

    repo = JobRepository(get_settings().sqlite_path)
    lock = get_settings().sqlite_path.with_suffix(".lock").open("a")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    for job in repo.list_jobs():
        if job.status == JobStatus.RUNNING:
            mark_job_failure(repo, job.id, "Application closed during processing")
    uvicorn.run(
        "app.main:app",
        host=args.host,
        port=args.port,
        log_level=args.log_level,
        access_log=False,
    )


if __name__ == "__main__":
    main()
