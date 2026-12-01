"""Independent native compose/parse regressions at the final PR head.

Run: python docs/evidence/visual-v2-b0-final-review/harness/native-regressions.py
No accepted fixture, schema or production file is modified.
"""

import copy
import hashlib
import json
from pathlib import Path

from flip_core.contracts import ContractError
from flip_core.verification import compose, parse_request

ROOT = Path(__file__).resolve().parents[4]
SAMPLE = ROOT / "docs/schema/m3/examples/half-adder.request.json"
OUT = ROOT / "docs/evidence/visual-v2-b0-final-review/native-regressions.json"


def sample():
    return json.loads(SAMPLE.read_text(encoding="utf-8-sig"))


def pin(component, number):
    return {"component": component, "pin": number}


def ok(request):
    return compose(parse_request(copy.deepcopy(request)))


def bad(request):
    try:
        ok(request)
    except (ContractError, ValueError, TypeError) as exc:
        return {"code": getattr(exc, "code", None), "message": str(exc)}
    raise AssertionError("native boundary accepted an invalid request")


rows = []


def record(case, passed, detail=None):
    rows.append({"case": case, "pass": bool(passed), "detail": detail or {}})


base = sample()
digest = hashlib.sha256(SAMPLE.read_bytes()).hexdigest()
first, second = ok(base), ok(base)
record("sample digest recorded", len(digest) == 64, {"sha256": digest})
record("compose deterministic", first == second)
record("audited 81-byte netlist", len(first["netlist"]) - 2 == 162)

changed = copy.deepcopy(base)
changed["project"]["candidate"]["components"][1]["inputs"][0] = pin(None, 0)
diff = []
for i, component in enumerate(base["project"]["candidate"]["components"]):
    for j, value in enumerate(component["inputs"]):
        if value != changed["project"]["candidate"]["components"][i]["inputs"][j]:
            diff.append(f"component[{i}].inputs[{j}]")
record("exactly one slot changed", diff == ["component[1].inputs[0]"], {"diff": diff})
after = ok(changed)
record("compose accepts one-slot proposal", after["netlist"] != first["netlist"])
record(
    "dependencies preserved",
    after["manifest"]["dependencies"] == first["manifest"]["dependencies"],
)
restored = copy.deepcopy(changed)
restored["project"]["candidate"]["components"][1]["inputs"][0] = pin("nand0", 0)
record("replace and revert byte parity", ok(restored) == first)

fanout = copy.deepcopy(base)
fanout["project"]["candidate"]["components"][1]["inputs"] = [pin("nand0", 0), pin("nand0", 0)]
record("fan-out / repeated source accepted", ok(fanout)["manifest"]["expandedGates"] >= 8)
ref_input = copy.deepcopy(base)
ref_input["project"]["candidate"]["components"][0]["inputs"][1] = pin(None, 1)
record("existing REF input accepted", ok(ref_input)["manifest"]["nOut"] == 2)
external = copy.deepcopy(base)
external["project"]["candidate"]["outputs"] = [pin(None, 0), pin(None, 1)]
copied = ok(external)
gates = copied["manifest"]["expandedGates"] - first["manifest"]["expandedGates"]
bytes_delta = (len(copied["netlist"]) - len(first["netlist"])) // 2
record(
    "output copy overhead",
    gates == 4 and bytes_delta == 28,
    {"gates": gates, "bytes": bytes_delta},
)

def set_input(component, slot, value):
    def mutate(request):
        request["project"]["candidate"]["components"][component]["inputs"][slot] = value

    return mutate


cases = [
    ("self", set_input(1, 0, pin("carry", 0))),
    ("forward", set_input(0, 0, pin("carry", 0))),
    ("missing source", set_input(2, 0, pin("missing", 0))),
    ("external range", set_input(2, 0, pin(None, 2))),
    ("bool pin", set_input(2, 0, pin(None, True))),
    ("extra pin field", set_input(2, 0, {"component": None, "pin": 0, "x": 1})),
    ("stateful source", lambda r: r["project"]["sources"][0].__setitem__("nState", 1)),
    (
        "LATCH kind",
        lambda r: r["project"]["candidate"]["components"][2].__setitem__("kind", "LATCH"),
    ),
]
for label, mutate in cases:
    r = sample()
    mutate(r)
    detail = bad(r)
    record(f"reject {label}", bool(detail.get("message")), detail)
    record(f"accepted request unchanged after {label}", ok(sample()) == first)

reordered = json.loads(json.dumps(base, sort_keys=True, indent=2))
reordered["project"]["candidate"]["components"][1]["inputs"][0] = {"pin": 0, "component": "nand0"}
record("normalized key-order parity", ok(reordered) == first)

sizes = []
for n in (178, 179):
    r = sample()
    r["project"]["candidate"]["components"] = [
        {"kind": "NAND", "instanceId": f"part{i}", "inputs": [pin(None, 0), pin(None, 1)]}
        for i in range(n)
    ]
    r["project"]["candidate"]["outputs"] = [pin(f"part{n - 2}", 0), pin(f"part{n - 1}", 0)]
    gates = ok(r)["manifest"]["expandedGates"]
    sizes.append({"n": n, "product": (2 * n + 2) * (n + 2), "gates": gates})
record(
    "native accepts beyond UI budget",
    [s["product"] for s in sizes] == [64440, 65160] and [s["gates"] for s in sizes] == [178, 179],
    {"sizes": sizes},
)

report = {
    "sourceSha": "8563e9ae3f1f64bf00166d8b6bdfa2e5816e5f5e",
    "summary": {"passed": sum(r["pass"] for r in rows), "total": len(rows)},
    "results": rows,
}
OUT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
failures = [r for r in rows if not r["pass"]]
print(json.dumps({"summary": report["summary"], "failures": failures}, indent=2))
