"""Keeps what a browser says between it and this Home Assistant, also over plain http.

Each has a key of its own and knows the open half of the other's. ECDH makes one secret out of that, HKDF turns it into a key,
and AES-GCM encrypts with that key and notices every change. Push messages are sealed with the same parts (RFC 8291). They come
from `cryptography`, which Home Assistant itself needs. The other end is src/background/sealed.ts.
"""

import json
from base64 import b64decode, b64encode
from os import urandom
from typing import Any

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.asymmetric.ec import (
    ECDH,
    SECP256R1,
    EllipticCurvePrivateKey,
    EllipticCurvePublicKey,
    generate_private_key,
)
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.hashes import SHA256
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    NoEncryption,
    PrivateFormat,
    PublicFormat,
    load_der_private_key,
)
from homeassistant.util.json import json_loads

CURVE = SECP256R1()
NONCE_BYTES = 12
# Boxes are filled up to a multiple of this. Otherwise their length would tell how long a name is.
BLOCK_BYTES = 512


def new_secret() -> str:
    """Return the secret half of a new key."""
    key = generate_private_key(CURVE)
    return _to_text(key.private_bytes(Encoding.DER, PrivateFormat.PKCS8, NoEncryption()))


def open_half(secret: str) -> str:
    """Return the half that everybody may know."""
    key = _load(secret).public_key()
    return _to_text(key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint))


def shared_key(secret: str, theirs: Any) -> AESGCM | None:
    """Return the key that only these two can make, or None when `theirs` is no key."""
    if not isinstance(theirs, str):
        return None
    try:
        half = EllipticCurvePublicKey.from_encoded_point(CURVE, b64decode(theirs, validate=True))
    except ValueError:
        return None
    parties = " ".join(sorted((open_half(secret), theirs)))
    info = f"mind_the_meeting {parties}".encode()
    derive = HKDF(algorithm=SHA256(), length=32, salt=None, info=info).derive
    return AESGCM(derive(_load(secret).exchange(ECDH(), half)))


def seal(key: AESGCM, message: dict[str, Any], about: str = "") -> str:
    """Return a box. An answer is sealed `about` the box that it answers, and cannot be opened as the answer to another."""
    nonce = urandom(NONCE_BYTES)
    text = json.dumps(message).encode()
    filled = text.ljust(-(-len(text) // BLOCK_BYTES) * BLOCK_BYTES)
    sealed = key.encrypt(nonce, filled, about.encode())
    return b64encode(nonce + sealed).decode()


def unseal(key: AESGCM, box: Any, about: str = "") -> dict[str, Any] | None:
    """Return what is in a box, or None when anybody else sealed it, or changed it."""
    if not isinstance(box, str):
        return None
    try:
        sealed = b64decode(box, validate=True)
        message = json_loads(
            key.decrypt(sealed[:NONCE_BYTES], sealed[NONCE_BYTES:], about.encode())
        )
    except (InvalidTag, ValueError):
        return None
    return message if isinstance(message, dict) else None


def _load(secret: str) -> EllipticCurvePrivateKey:
    return load_der_private_key(b64decode(secret), None)


def _to_text(half: bytes) -> str:
    return b64encode(half).decode()
