"""Only closed json-file successors. No operator, control or discovery."""
import re
from typing import NamedTuple

import history_encoded_guard as base
from history_encoded_guard import _require


class Part(NamedTuple):
    slot: int  # 0 current, descending from oldest
    device: int
    inode: int
    size: int
    mtime_ns: int
    ctime_ns: int


class Retained(NamedTuple):
    container_id: str
    generation: str
    operation: str
    finished_ns: int
    log_config: tuple
    parts: tuple
    qualified_writer_and_reader: bool
    actual_new_generation_stopped_settled_continuously_exclusive: bool
    all_regular_unique_preexisting_uncompressed_complete_inventory: bool
    native_complete_json_records_utc_lf_no_attrs: bool
    direct_injective_ordered_raw_mux_profile: bool
    ordered_distinct_ranges_proof: str  # independent approved evidence SHA-256

    @property
    def logical_size(self):
        return sum(p.size for p in self.parts)

    @property
    def device(self):
        return self.parts[-1].device

    @property
    def inode(self):
        return self.parts[-1].inode


def _qualified(obs):
    _require(type(obs) is Retained)
    _require(type(obs.container_id) is str and re.fullmatch("[a-f0-9]{64}", obs.container_id))
    _require(type(obs.generation) is str and obs.generation.strip())
    _require(type(obs.operation) is str and re.fullmatch("[a-f0-9]{32}", obs.operation))
    _require(type(obs.finished_ns) is int and obs.finished_ns >= 0)  # zero only for attested failed start
    _require(type(obs.log_config) is tuple and all(type(v) is str for v in obs.log_config))
    _require(obs.log_config in (("json-file", "50m", "5"), ("json-file", "", "")))
    if obs.log_config[1] == "":
        _require(type(obs.parts) is tuple and len(obs.parts) == 1)
    _require(all(v is True for v in obs[6:-1]))
    _require(type(obs.ordered_distinct_ranges_proof) is str and
             re.fullmatch("[a-f0-9]{64}", obs.ordered_distinct_ranges_proof))
    parts = obs.parts
    _require(type(parts) is tuple and 1 <= len(parts) <= 5)
    seen = set()
    for slot, p in enumerate(reversed(parts)):
        _require(type(p) is Part and all(type(n) is int for n in p))
        _require(p.slot == slot and p.device > 0 and p.device == obs.device)
        _require(p.inode > 0 and p.inode not in seen and min(p[4:]) > 0)
        _require(p.size >= 0 and (not slot or p.size >= 50_000_000))
        seen.add(p.inode)
    _require(obs.logical_size + 31 <= 0xffffffff)  # initial large BE is split separately
    return obs


def reconcile(observe, fresh_response, destination, seal_and_reopen, budget):
    # _Pass enforces independent full encoded-byte coverage per response.
    initial = _qualified(observe())
    _require(initial.logical_size > 0)
    first = base._Pass(fresh_response(initial), initial.logical_size)
    receipt = base.history_stream.compress(first, destination, budget=budget)
    _require(first.complete and _qualified(observe()) == initial)
    archive = seal_and_reopen(destination)
    _require(archive is not destination and _qualified(observe()) == initial)
    second = base._Pass(fresh_response(initial), initial.logical_size)
    _require(second.src is not first.src)
    checked = base.history_stream.verify(archive, second, receipt)
    _require(second.complete and checked == receipt and _qualified(observe()) == initial)
    return checked


def verify_empty(observe, fresh_response):
    initial = _qualified(observe())
    _require(len(initial.parts) == 1 and initial.logical_size == 0)
    streams = []
    for _ in range(2):
        _require(_qualified(observe()) == initial)
        src = fresh_response(initial)
        _require(all(src is not other for other in streams))
        streams.append(src)
        body = src.read(1)
        _require(type(body) is bytes and body == b"" and src.verified_eof() is True)
        _require(_qualified(observe()) == initial)
