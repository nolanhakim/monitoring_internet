import asyncio
import logging

import httpx

logger = logging.getLogger(__name__)


async def send_telegram(text: str, token: str, chat_id: str) -> bool:
    if not token or not chat_id:
        return False
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    async with httpx.AsyncClient(timeout=5) as client:
        for _ in range(2):
            try:
                res = await client.post(url, json={"chat_id": chat_id, "text": text})
                if res.status_code == 200:
                    return True
            except httpx.HTTPError:
                pass
            await asyncio.sleep(1)
    logger.warning("Gagal mengirim notifikasi Telegram: %s", text)
    return False
