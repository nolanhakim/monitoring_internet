import asyncio
import logging
import sqlite3
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from fastapi import Depends, FastAPI, HTTPException, Request, Response, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

from .auth import TOKEN_TTL, hash_password, make_token, verify_password, verify_token
from .config import Settings, get_settings
from .db import connect, device_row, init_db
from .hosts import is_valid_host
from .notifier import send_telegram
from .poller import poller_loop, retention_loop
from .seed import ensure_admin
from .ws import Hub

logger = logging.getLogger(__name__)


class LoginIn(BaseModel):
    username: str
    password: str


class RegisterIn(BaseModel):
    username: str = Field(min_length=3, max_length=50, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=6, max_length=200)


class NotificationSettingsIn(BaseModel):
    telegram_token: str = Field(default="", max_length=200)
    telegram_chat_id: str = Field(default="", max_length=100)


class UserCreateIn(BaseModel):
    username: str = Field(min_length=3, max_length=50, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=6, max_length=200)


class UserUpdateIn(BaseModel):
    username: str = Field(min_length=3, max_length=50, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(default="", max_length=200)


class DeviceIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    host: str = Field(min_length=1, max_length=253)
    group_name: str = Field(default="", max_length=100)
    poll_interval: int = Field(default=10, ge=5, le=3600)
    fail_threshold: int = Field(default=3, ge=1, le=10)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Nama wajib diisi")
        return v

    @field_validator("host")
    @classmethod
    def clean_host(cls, v: str) -> str:
        v = v.strip()
        if not is_valid_host(v):
            raise ValueError("IP/hostname tidak valid")
        return v


RANGES = {"1h": (3600, 60), "24h": (86400, 900), "7d": (7 * 86400, 3600)}


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    hub = Hub()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        conn = await connect(settings.db_path)
        await init_db(conn)
        if await ensure_admin(conn, settings.admin_user, settings.admin_password):
            logger.info("User admin '%s' dibuat dari env", settings.admin_user)
        # insiden yang masih terbuka saat restart tetap dianggap DOWN
        await conn.execute(
            "UPDATE devices SET status='DOWN' WHERE id IN (SELECT device_id FROM incidents WHERE resolved_at IS NULL)"
        )
        await conn.commit()
        app.state.conn = conn

        async def notify(text: str) -> None:
            token, chat_id = await get_notif_config(conn)
            await send_telegram(text, token, chat_id)

        tasks = [
            asyncio.create_task(
                poller_loop(conn, hub, notify, settings.concurrency, settings.ping_timeout)
            ),
            asyncio.create_task(
                retention_loop(conn, settings.retention_days, settings.retention_interval)
            ),
        ]
        try:
            yield
        finally:
            for t in tasks:
                t.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            await conn.close()

    app = FastAPI(title="NetMon Web API", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    def current_user(request: Request) -> int:
        uid = verify_token(request.cookies.get("session", ""), settings.session_secret)
        if uid is None:
            raise HTTPException(status_code=401, detail="Belum login")
        return uid

    def get_conn(request: Request):
        return request.app.state.conn

    async def get_notif_config(conn) -> tuple[str, str]:
        rows = await (await conn.execute("SELECT key, value FROM settings")).fetchall()
        saved = {r["key"]: r["value"] for r in rows}
        token = saved.get("telegram_token") or settings.telegram_token
        chat_id = saved.get("telegram_chat_id") or settings.telegram_chat_id
        return token, chat_id

    def set_session_cookie(response: Response, user_id: int) -> None:
        response.set_cookie(
            "session",
            make_token(user_id, settings.session_secret),
            max_age=TOKEN_TTL,
            httponly=True,
            samesite="lax",
            secure=settings.cookie_secure,
            path="/",
        )

    @app.post("/api/auth/login")
    async def login(body: LoginIn, response: Response, request: Request):
        conn = request.app.state.conn
        row = await (
            await conn.execute("SELECT id, password_hash FROM users WHERE username=?", (body.username,))
        ).fetchone()
        if not row or not verify_password(row["password_hash"], body.password):
            raise HTTPException(status_code=401, detail="Username atau password salah")
        set_session_cookie(response, row["id"])
        return {"username": body.username}

    @app.post("/api/auth/register", status_code=201)
    async def register(body: RegisterIn, response: Response, request: Request):
        conn = request.app.state.conn
        try:
            cur = await conn.execute(
                "INSERT INTO users(username, password_hash, created_at) VALUES(?,?,?)",
                (
                    body.username,
                    hash_password(body.password),
                    datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S"),
                ),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=409, detail="Username sudah terdaftar")
        await conn.commit()
        set_session_cookie(response, cur.lastrowid)
        return {"username": body.username}

    @app.post("/api/auth/logout")
    async def logout(response: Response):
        response.delete_cookie("session", path="/")
        return {"ok": True}

    @app.get("/api/auth/me")
    async def me(uid: int = Depends(current_user)):
        return {"id": uid}

    async def is_reachable(conn, device_id: int) -> bool:
        row = await (
            await conn.execute(
                "SELECT 1 FROM ping_logs WHERE device_id=? AND status='UP' LIMIT 1", (device_id,)
            )
        ).fetchone()
        return row is not None

    @app.get("/api/devices")
    async def list_devices(uid: int = Depends(current_user), conn=Depends(get_conn)):
        rows = await (await conn.execute("SELECT * FROM devices ORDER BY id")).fetchall()
        devices = [device_row(r) for r in rows]
        reachable = {
            r[0]
            for r in await (
                await conn.execute("SELECT DISTINCT device_id FROM ping_logs WHERE status='UP'")
            ).fetchall()
        }
        for d in devices:
            d["reachable"] = d["id"] in reachable
        return devices

    @app.post("/api/devices", status_code=201)
    async def create_device(body: DeviceIn, uid: int = Depends(current_user), conn=Depends(get_conn)):
        try:
            cur = await conn.execute(
                "INSERT INTO devices(name, host, group_name, poll_interval, fail_threshold, is_active, created_at) "
                "VALUES(?,?,?,?,?,?,?)",
                (
                    body.name,
                    body.host,
                    body.group_name.strip(),
                    body.poll_interval,
                    body.fail_threshold,
                    int(body.is_active),
                    datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S"),
                ),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=409, detail="Host sudah terdaftar")
        await conn.commit()
        row = await (await conn.execute("SELECT * FROM devices WHERE id=?", (cur.lastrowid,))).fetchone()
        device = device_row(row)
        device["reachable"] = False
        return device

    @app.put("/api/devices/{device_id}")
    async def update_device(
        device_id: int, body: DeviceIn, uid: int = Depends(current_user), conn=Depends(get_conn)
    ):
        try:
            cur = await conn.execute(
                "UPDATE devices SET name=?, host=?, group_name=?, poll_interval=?, fail_threshold=?, is_active=? WHERE id=?",
                (
                    body.name,
                    body.host,
                    body.group_name.strip(),
                    body.poll_interval,
                    body.fail_threshold,
                    int(body.is_active),
                    device_id,
                ),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=409, detail="Host sudah terdaftar")
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Perangkat tidak ditemukan")
        await conn.commit()
        row = await (await conn.execute("SELECT * FROM devices WHERE id=?", (device_id,))).fetchone()
        device = device_row(row)
        device["reachable"] = await is_reachable(conn, device_id)
        return device

    @app.delete("/api/devices/{device_id}")
    async def delete_device(device_id: int, uid: int = Depends(current_user), conn=Depends(get_conn)):
        cur = await conn.execute("DELETE FROM devices WHERE id=?", (device_id,))
        await conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Perangkat tidak ditemukan")
        return {"ok": True}

    async def get_device_or_404(conn, device_id: int) -> dict:
        row = await (await conn.execute("SELECT * FROM devices WHERE id=?", (device_id,))).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Perangkat tidak ditemukan")
        device = device_row(row)
        device["reachable"] = await is_reachable(conn, device_id)
        return device

    @app.get("/api/devices/{device_id}")
    async def get_device(device_id: int, uid: int = Depends(current_user), conn=Depends(get_conn)):
        return await get_device_or_404(conn, device_id)

    @app.get("/api/devices/{device_id}/latency")
    async def latency_history(
        device_id: int, range: str = "1h", uid: int = Depends(current_user), conn=Depends(get_conn)
    ):
        if range not in RANGES:
            raise HTTPException(status_code=400, detail="range harus 1h, 24h, atau 7d")
        await get_device_or_404(conn, device_id)
        span, bucket = RANGES[range]
        since = (datetime.now(timezone.utc) - timedelta(seconds=span)).strftime("%Y-%m-%dT%H:%M:%S")
        rows = await (
            await conn.execute(
                "SELECT (CAST(strftime('%s', checked_at) AS INTEGER) / ?) * ? AS t, AVG(latency_ms) AS latency "
                "FROM ping_logs WHERE device_id=? AND status='UP' AND checked_at >= ? "
                "GROUP BY t ORDER BY t",
                (bucket, bucket, device_id, since),
            )
        ).fetchall()
        return [{"t": r["t"], "latency": round(r["latency"], 1)} for r in rows]

    @app.get("/api/devices/{device_id}/incidents")
    async def incidents(
        device_id: int, limit: int = 50, uid: int = Depends(current_user), conn=Depends(get_conn)
    ):
        await get_device_or_404(conn, device_id)
        limit = max(1, min(limit, 200))
        rows = await (
            await conn.execute(
                "SELECT id, device_id, started_at, resolved_at, duration_sec FROM incidents "
                "WHERE device_id=? ORDER BY started_at DESC LIMIT ?",
                (device_id, limit),
            )
        ).fetchall()
        return [dict(r) for r in rows]

    @app.get("/api/devices/{device_id}/status-history")
    async def status_history(
        device_id: int, range: str = "24h", uid: int = Depends(current_user), conn=Depends(get_conn)
    ):
        if range not in RANGES:
            raise HTTPException(status_code=400, detail="range harus 1h, 24h, atau 7d")
        await get_device_or_404(conn, device_id)
        span, _ = RANGES[range]
        since = (datetime.now(timezone.utc) - timedelta(seconds=span)).strftime("%Y-%m-%dT%H:%M:%S")
        rows = await (
            await conn.execute(
                "SELECT status, checked_at FROM ping_logs WHERE device_id=? AND checked_at >= ? ORDER BY checked_at",
                (device_id, since),
            )
        ).fetchall()
        segments: list[dict] = []
        for r in rows:
            if not segments or segments[-1]["status"] != r["status"]:
                if segments:
                    segments[-1]["end"] = r["checked_at"]
                segments.append({"status": r["status"], "start": r["checked_at"], "end": None})
        segments.reverse()
        return segments

    @app.get("/api/incidents")
    async def all_incidents(limit: int = 100, uid: int = Depends(current_user), conn=Depends(get_conn)):
        limit = max(1, min(limit, 500))
        rows = await (
            await conn.execute(
                "SELECT i.id, i.device_id, d.name AS device_name, d.host AS device_host, "
                "i.started_at, i.resolved_at, i.duration_sec "
                "FROM incidents i JOIN devices d ON d.id = i.device_id "
                "ORDER BY i.started_at DESC LIMIT ?",
                (limit,),
            )
        ).fetchall()
        return [dict(r) for r in rows]

    @app.get("/api/notifications/status")
    async def notification_status(uid: int = Depends(current_user), conn=Depends(get_conn)):
        token, chat_id = await get_notif_config(conn)
        return {"telegram_configured": bool(token and chat_id)}

    @app.get("/api/notifications/settings")
    async def notification_settings(uid: int = Depends(current_user), conn=Depends(get_conn)):
        token, chat_id = await get_notif_config(conn)
        return {"telegram_token_set": bool(token), "telegram_chat_id": chat_id, "telegram_configured": bool(token and chat_id)}

    @app.put("/api/notifications/settings")
    async def save_notification_settings(
        body: NotificationSettingsIn, uid: int = Depends(current_user), conn=Depends(get_conn)
    ):
        token = body.telegram_token.strip()
        chat_id = body.telegram_chat_id.strip()
        if token:
            await conn.execute(
                "INSERT INTO settings(key, value) VALUES('telegram_token', ?) "
                "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (token,),
            )
        await conn.execute(
            "INSERT INTO settings(key, value) VALUES('telegram_chat_id', ?) "
            "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (chat_id,),
        )
        await conn.commit()
        return await notification_settings(uid, conn)

    @app.post("/api/notifications/test")
    async def notification_test(uid: int = Depends(current_user), conn=Depends(get_conn)):
        token, chat_id = await get_notif_config(conn)
        if not (token and chat_id):
            raise HTTPException(status_code=400, detail="Telegram belum dikonfigurasi")
        ok = await send_telegram("✅ Tes notifikasi NetMon Web", token, chat_id)
        if not ok:
            raise HTTPException(status_code=502, detail="Gagal mengirim pesan Telegram")
        return {"ok": True}

    def user_out(row) -> dict:
        d = dict(row)
        d["is_admin"] = d["username"] == settings.admin_user
        return d

    @app.get("/api/users")
    async def list_users(uid: int = Depends(current_user), conn=Depends(get_conn)):
        rows = await (await conn.execute("SELECT id, username, created_at FROM users ORDER BY id")).fetchall()
        return [user_out(r) for r in rows]

    @app.post("/api/users", status_code=201)
    async def create_user(body: UserCreateIn, uid: int = Depends(current_user), conn=Depends(get_conn)):
        try:
            cur = await conn.execute(
                "INSERT INTO users(username, password_hash, created_at) VALUES(?,?,?)",
                (
                    body.username,
                    hash_password(body.password),
                    datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S"),
                ),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=409, detail="Username sudah terdaftar")
        await conn.commit()
        row = await (
            await conn.execute("SELECT id, username, created_at FROM users WHERE id=?", (cur.lastrowid,))
        ).fetchone()
        return user_out(row)

    @app.put("/api/users/{user_id}")
    async def update_user(user_id: int, body: UserUpdateIn, uid: int = Depends(current_user), conn=Depends(get_conn)):
        if body.password and len(body.password) < 6:
            raise HTTPException(status_code=422, detail="Password minimal 6 karakter")
        try:
            if body.password:
                cur = await conn.execute(
                    "UPDATE users SET username=?, password_hash=? WHERE id=?",
                    (body.username, hash_password(body.password), user_id),
                )
            else:
                cur = await conn.execute(
                    "UPDATE users SET username=? WHERE id=?",
                    (body.username, user_id),
                )
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=409, detail="Username sudah terdaftar")
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="User tidak ditemukan")
        await conn.commit()
        row = await (await conn.execute("SELECT id, username, created_at FROM users WHERE id=?", (user_id,))).fetchone()
        return user_out(row)

    @app.delete("/api/users/{user_id}")
    async def delete_user(user_id: int, uid: int = Depends(current_user), conn=Depends(get_conn)):
        if user_id == uid:
            raise HTTPException(status_code=400, detail="Tidak bisa menghapus akun sendiri")
        cur = await conn.execute("DELETE FROM users WHERE id=?", (user_id,))
        await conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="User tidak ditemukan")
        return {"ok": True}

    @app.websocket("/ws")
    async def ws_endpoint(websocket: WebSocket):
        uid = verify_token(websocket.cookies.get("session", ""), settings.session_secret)
        if uid is None:
            await websocket.close(code=4401)
            return
        await websocket.accept()
        q = hub.subscribe()

        async def sender():
            while True:
                await websocket.send_json(await q.get())

        async def receiver():
            while True:
                await websocket.receive_text()

        tasks = [asyncio.create_task(sender()), asyncio.create_task(receiver())]
        try:
            done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for t in pending:
                t.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        finally:
            hub.unsubscribe(q)

    return app


app = create_app()
