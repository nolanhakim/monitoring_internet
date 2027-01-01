import asyncio

from .auth import hash_password
from .config import get_settings
from .db import connect, init_db, utc_now


async def ensure_admin(conn, username: str, password: str) -> bool:
    if not password:
        return False
    row = await (await conn.execute("SELECT COUNT(*) FROM users")).fetchone()
    if row[0]:
        return False
    await conn.execute(
        "INSERT INTO users(username, password_hash, created_at) VALUES(?,?,?)",
        (username, hash_password(password), utc_now()),
    )
    await conn.commit()
    return True


async def _main() -> None:
    settings = get_settings()
    if not settings.admin_password:
        raise SystemExit("Set ADMIN_PASSWORD di backend/.env terlebih dahulu.")
    conn = await connect(settings.db_path)
    await init_db(conn)
    created = await ensure_admin(conn, settings.admin_user, settings.admin_password)
    await conn.close()
    print(f"Admin '{settings.admin_user}' dibuat." if created else "User admin sudah ada, seed dilewati.")


if __name__ == "__main__":
    asyncio.run(_main())
