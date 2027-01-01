import hashlib
import hmac
import time

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

_hasher = PasswordHasher()
TOKEN_TTL = 7 * 86400


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def make_token(user_id: int, secret: str, ttl: int = TOKEN_TTL) -> str:
    expires = int(time.time()) + ttl
    payload = f"{user_id}.{expires}"
    sig = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def verify_token(token: str, secret: str) -> int | None:
    try:
        uid, expires, sig = token.split(".")
        payload = f"{uid}.{expires}"
        expected = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
        if hmac.compare_digest(sig, expected) and int(expires) > time.time():
            return int(uid)
    except (ValueError, AttributeError):
        pass
    return None
