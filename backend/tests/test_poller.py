import asyncio

from app.db import connect, init_db
from app.hosts import is_valid_host
from app.poller import next_status, record_result
from app.ws import Hub


def test_host_validation():
    assert is_valid_host("192.168.1.1")
    assert is_valid_host("::1")
    assert is_valid_host("router.local")
    assert not is_valid_host("8.8.8.8; rm -rf /")
    assert not is_valid_host("-flag")
    assert not is_valid_host("host name")
    assert not is_valid_host("")


def test_next_status_threshold():
    # gagal di bawah threshold: status sebelumnya dipertahankan
    assert next_status("UP", 0, False, 3) == ("UP", None, 1)
    assert next_status("UP", 1, False, 3) == ("UP", None, 2)
    # gagal mencapai threshold: DOWN + transisi
    assert next_status("UP", 2, False, 3) == ("DOWN", "down", 3)
    # sudah DOWN: tetap DOWN, tanpa transisi baru
    assert next_status("DOWN", 5, False, 3) == ("DOWN", None, 6)
    # sukses mereset hitungan; DOWN -> UP = recovered
    assert next_status("DOWN", 6, True, 3) == ("UP", "recovered", 0)
    assert next_status("UP", 2, True, 3) == ("UP", None, 0)
    assert next_status("UNKNOWN", 2, False, 3) == ("DOWN", "down", 3)


def test_record_result_incident_lifecycle():
    async def run():
        conn = await connect(":memory:")
        try:
            await init_db(conn)
            await conn.execute(
                "INSERT INTO devices(name, host, fail_threshold, created_at) VALUES('Router', '10.0.0.1', 2, '2027-01-01T00:00:00')"
            )
            await conn.commit()
            device = dict(await (await conn.execute("SELECT * FROM devices WHERE id=1")).fetchone())
            hub = Hub()
            q = hub.subscribe()
            lock = asyncio.Lock()
            notes = []

            async def notify(text):
                notes.append(text)

            fails = 0
            updated, fails = await record_result(conn, lock, hub, notify, device, fails, None, "2027-01-01T00:00:05")
            assert updated["status"] == "UNKNOWN"  # threshold 2 belum tercapai
            device = updated
            updated, fails = await record_result(conn, lock, hub, notify, device, fails, None, "2027-01-01T00:00:10")
            assert updated["status"] == "DOWN"
            device = updated

            await asyncio.sleep(0)  # biarkan task notifikasi jalan
            assert len(notes) == 1 and "DOWN" in notes[0]
            events = []
            while not q.empty():
                events.append(q.get_nowait())
            assert events[-1]["type"] == "update" and events[-1]["device"]["status"] == "DOWN"

            updated, fails = await record_result(conn, lock, hub, notify, device, fails, 12.5, "2027-01-01T00:01:00")
            assert updated["status"] == "UP" and fails == 0
            await asyncio.sleep(0)
            assert len(notes) == 2 and "Downtime: 50 detik" in notes[1]

            rows = await (await conn.execute("SELECT * FROM incidents")).fetchall()
            assert len(rows) == 1
            assert rows[0]["resolved_at"] == "2027-01-01T00:01:00"
            assert rows[0]["duration_sec"] == 50
        finally:
            await conn.close()

    asyncio.run(run())
