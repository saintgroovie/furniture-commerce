"""Lower bound for each complete stock json-file record represented by one mux frame."""
import datetime
import re

import history_stream


def _require(ok):
    if not ok:
        raise ValueError("unqualified history")


_STAMP = re.compile(rb"([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})\.([0-9]{9})Z ")
_SHORT = re.compile(rb'["\\\n\r]')
_LONG = re.compile(rb'[\x00-\x09\x0b\x0c\x0e-\x1f<>&]')


def _minimum(channel, payload):
    # Called once per mux data frame, never per line or HTTP chunk.
    match = _STAMP.fullmatch(payload[:31])
    _require(match is not None)
    datetime.datetime(*(int(x) for x in match.groups()[:6]))
    places = len(match[7].rstrip(b"0"))
    stamp_size = 20 + (1 + places if places else 0)
    stream = (b"stdout", b"stderr")[channel - 1]
    bound = len(b'{"stream":"","time":""}' + b'\n') + len(stream) + stamp_size
    body = payload[31:]
    if body:
        try:
            body.decode("utf-8", "strict")
        except UnicodeError:
            raise ValueError("Invalid history encoding") from None
        # A decoded replacement character is counted at 3, never assumed 6.
        bound += len(b'"log":"",') + len(body)
        bound += len(_SHORT.findall(body)) + 5 * len(_LONG.findall(body))
        bound += 3 * (body.count(b"\xe2\x80\xa8") + body.count(b"\xe2\x80\xa9"))
    return bound


def _take(src, size, allow_eof=False):
    data = bytearray()
    while len(data) < size:
        want = min(65536, size - len(data))
        part = src.read(want)
        _require(type(part) is bytes and len(part) <= want)
        if not part and allow_eof and not data:
            return b""
        _require(part)
        data.extend(part)
    return bytes(data)


class UncoveredBytes(ValueError):
    pass


class _Pass:
    def __init__(self, src, observed_size):
        self.src = src
        self.pending = b""
        self.remaining = observed_size
        self.complete = False

    def read(self, n):
        _require(type(n) is int and 0 < n <= 65536 and not self.complete)
        if not self.pending:
            head = _take(self.src, 8, True)
            if not head:
                _require(self.src.verified_eof() is True)
                if self.remaining:
                    raise UncoveredBytes("Incomplete coverage")
                self.complete = True
                return b""
            _require(head[0] in (1, 2) and head[1:4] == bytes(3))
            size = int.from_bytes(head[4:], "big")
            _require(31 <= size <= min(49183, self.remaining + 31))
            payload = _take(self.src, size)
            self.remaining -= _minimum(head[0], payload)
            _require(self.remaining >= 0)
            self.pending = head + payload
        result, self.pending = self.pending[:n], self.pending[n:]
        return result
