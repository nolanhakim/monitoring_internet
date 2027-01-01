import os
from dataclasses import dataclass
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent


def load_env() -> None:
    # backend/.env didahulukan, lalu .env di root proyek
    for path in (BACKEND_DIR / ".env", BACKEND_DIR.parent / ".env"):
        if not path.exists():
            continue
        for raw in path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


@dataclass
class Settings:
    db_path: str = "netmon.db"
    session_secret: str = "dev-secret-change-me"
    admin_user: str = "admin"
    admin_password: str = ""
    telegram_token: str = ""
    telegram_chat_id: str = ""
    frontend_origin: str = "http://localhost:3000"
    concurrency: int = 20
    ping_timeout: float = 2.0
    retention_days: int = 30
    retention_interval: int = 86400
    cookie_secure: bool = False


def get_settings() -> Settings:
    load_env()
    db_path = Path(os.environ.get("DB_PATH", "netmon.db"))
    if not db_path.is_absolute():
        db_path = BACKEND_DIR / db_path
    return Settings(
        db_path=str(db_path),
        session_secret=os.environ.get("SESSION_SECRET", "dev-secret-change-me"),
        admin_user=os.environ.get("ADMIN_USER", "admin"),
        admin_password=os.environ.get("ADMIN_PASSWORD", ""),
        telegram_token=os.environ.get("TELEGRAM_BOT_TOKEN", ""),
        telegram_chat_id=os.environ.get("TELEGRAM_CHAT_ID", ""),
        frontend_origin=os.environ.get("FRONTEND_ORIGIN", "http://localhost:3000"),
        concurrency=int(os.environ.get("POLL_CONCURRENCY", "20")),
        ping_timeout=float(os.environ.get("PING_TIMEOUT", "2")),
        retention_days=int(os.environ.get("RETENTION_DAYS", "30")),
        retention_interval=int(os.environ.get("RETENTION_INTERVAL", "86400")),
        cookie_secure=os.environ.get("COOKIE_SECURE", "false").lower() == "true",
    )
