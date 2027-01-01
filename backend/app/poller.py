import asyncio
import logging
import math
import re
import sys
from datetime import datetime, timedelta, timezone

from .db import device_row

logger = logging.getLogger(__name__)

TIME_RE = re.compile(r"time[=<]\s*([\d.]+)\s*ms", re.IGNORECASE)
_bg: set[asyncio.Task] = set()


def _spawn(coro) -> None:
    task = asyncio.create_task(coro)
    _bg.add(task)
    task.add_done_callback(_bg.discard)


def next_status(prev: str, fails: int, ok: bool, threshold: int) -> tuple[str, str | None, int]:
    """Kembalikan (status_baru, transisi, jumlah_gagal_beruntun)."""
    if ok:
        return "UP", ("recovered" if prev == "DOWN" else None), 0
    fails += 1
    if prev == "DOWN":
        return "DOWN", None, fails
    if fails >= threshold:
        return "DOWN", "down", fails
    return prev, None, fails


async def ping_host(host: str, timeout: float) -> float | None:
    if sys.platform == "win32":
        args = ["ping", "-n", "1", "-w", str(int(timeout * 1000)), host]
    else:
        args = ["ping", "-c", "1", "-W", str(max(1, math.ceil(timeout))), host]
    try:
        proc = await asyncio.create_subprocess_exec(
            *args,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )
    except OSError:
        return None
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout + 2)
    except asyncio.TimeoutError:
        proc.kill()
        await proc.wait()
        return None
    if proc.returncode != 0:
        return None
    match = TIME_RE.search(out.decode(errors="ignore"))
    return float(match.group(1)) if match else None


async def record_result(conn, lock, hub, notify, device: dict, fails: int, latency: float | None, now: str | None = None):
    now = now or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
    prev = device["status"]
    ok = latency is not None
    new_status, transition, fails = next_status(prev, fails, ok, device["fail_threshold"])
    duration = None

    async with lock:
        await conn.execute(
            "INSERT INTO ping_logs(device_id, status, latency_ms, checked_at) VALUES(?,?,?,?)",
            (device["id"], "UP" if ok else "DOWN", latency, now),
        )
        if transition == "down":
            await conn.execute(
                "INSERT INTO incidents(device_id, started_at) VALUES(?,?)",
                (device["id"], now),
            )
        elif transition == "recovered":
            row = await (
                await conn.execute(
                    "SELECT id, started_at FROM incidents WHERE device_id=? AND resolved_at IS NULL ORDER BY id DESC LIMIT 1",
                    (device["id"],),
                )
            ).fetchone()
            if row:
                duration = max(
                    0,
                    int((datetime.fromisoformat(now) - datetime.fromisoformat(row["started_at"])).total_seconds()),
                )
                await conn.execute(
                    "UPDATE incidents SET resolved_at=?, duration_sec=? WHERE id=?",
                    (now, duration, row["id"]),
                )
        await conn.execute(
            "UPDATE devices SET status=?, latency_ms=?, last_checked=? WHERE id=?",
            (new_status, latency, now, device["id"]),
        )
        await conn.commit()

    updated = dict(device)
    updated.update(status=new_status, latency_ms=latency, last_checked=now)
    updated = device_row(updated)
    hub.broadcast({"type": "update", "device": updated})

    if transition == "down":
        _spawn(notify(f"🔴 DOWN: {device['name']} ({device['host']})\nWaktu: {now} UTC"))
    elif transition == "recovered":
        _spawn(
            notify(
                f"🟢 UP: {device['name']} ({device['host']})\n"
                f"Pulih: {now} UTC\nDowntime: {duration or 0} detik"
            )
        )
    return updated, fails


async def poller_loop(conn, hub, notify, concurrency: int, timeout: float) -> None:
    sem = asyncio.Semaphore(concurrency)
    lock = asyncio.Lock()
    fails: dict[int, int] = {}
    in_flight: set[int] = set()

    async def check(device: dict) -> None:
        try:
            async with sem:
                latency = await ping_host(device["host"], timeout)
            _, fails[device["id"]] = await record_result(
                conn, lock, hub, notify, device, fails.get(device["id"], 0), latency
            )
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Gagal mengecek %s", device["host"])
        finally:
            in_flight.discard(device["id"])

    while True:
        rows = await (await conn.execute("SELECT * FROM devices WHERE is_active=1")).fetchall()
        devices = [device_row(r) for r in rows]
        active_ids = {d["id"] for d in devices}
        fails = {k: v for k, v in fails.items() if k in active_ids}
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        for d in devices:
            if d["id"] in in_flight:
                continue
            last = d["last_checked"]
            if last and (now - datetime.fromisoformat(last)).total_seconds() < d["poll_interval"]:
                continue
            in_flight.add(d["id"])
            _spawn(check(d))
        await asyncio.sleep(1)


async def retention_loop(conn, days: int, interval: int) -> None:
    while True:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S")
        while True:
            async with conn.execute(
                "DELETE FROM ping_logs WHERE id IN (SELECT id FROM ping_logs WHERE checked_at < ? LIMIT 5000)",
                (cutoff,),
            ) as cur:
                deleted = cur.rowcount
            await conn.commit()
            if deleted == 0:
                break
            await asyncio.sleep(0.1)
        await asyncio.sleep(interval)
