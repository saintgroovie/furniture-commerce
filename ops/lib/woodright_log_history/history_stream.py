"""Offline building blocks for the operator. No CLI, Docker access or paths.

The caller supplies completed, error-checked binary streams with event framing,
stream IDs and timestamps intact. Only use two full exports of the same stopped
instance, without time filters. The caller must enforce source identity, API
success through EOF, privacy, time and space limits, exclusive creation of a
new protected file, durable flush and independent re-opening before verify.
Never use an active Docker log file. Equality cannot prove source completeness.
"""
import hashlib
import zlib
from typing import NamedTuple


class Receipt(NamedTuple):
    plain_bytes: int
    compressed_bytes: int
    sha256: str


_CHUNK = 65536


def _read(stream, limit=_CHUNK):
    block = stream.read(limit)
    if not isinstance(block, bytes) or len(block) > limit:
        raise ValueError("Invalid binary stream response")
    return block


def compress(source, destination, *, budget):
    """Write one gzip member. Any failure means the output is unaccepted."""
    if type(budget) is not int or budget <= 0:
        raise ValueError("Invalid archive budget")
    codec = zlib.compressobj(6, wbits=31)
    digest = hashlib.sha256()
    plain = packed = 0
    while True:
        part = _read(source)
        if not part and not plain:
            raise ValueError("Empty history")
        digest.update(part)
        plain += len(part)
        data = codec.compress(part) if part else codec.flush()
        if packed + len(data) > budget:
            raise ValueError("Archive budget exceeded")
        if data and destination.write(data) != len(data):
            raise OSError("Short archive write")
        packed += len(data)
        if not part:
            return Receipt(plain, packed, digest.hexdigest())


def verify(archive, second_export, expected):
    """Compare every byte, including duplicate events and any final fragment."""
    if not isinstance(expected, Receipt) or min(expected[:2]) <= 0:
        raise ValueError("Invalid receipt")
    codec = zlib.decompressobj(wbits=31)
    digest = hashlib.sha256()
    plain = packed = 0
    while not codec.eof:
        data = _read(archive)
        packed += len(data)
        if not data or packed > expected.compressed_bytes:
            raise ValueError("Incomplete or oversized archive")
        while data:
            block = codec.decompress(data, _CHUNK)
            if codec.unused_data or plain + len(block) > expected.plain_bytes:
                raise ValueError("Unexpected archive data")
            data = codec.unconsumed_tail
            offset = 0
            while offset < len(block):
                part = _read(second_export, len(block) - offset)
                if not part or not block.startswith(part, offset):
                    raise ValueError("History mismatch")
                offset += len(part)
            digest.update(block)
            plain += len(block)
    if _read(archive, 1) or _read(second_export, 1):
        raise ValueError("Unexpected trailing bytes")
    actual = Receipt(plain, packed, digest.hexdigest())
    if actual != expected:
        raise ValueError("Receipt mismatch")
    return actual
