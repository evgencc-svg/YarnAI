"""Only transport and scoring contracts. Simulated responses never enter the real ledger."""
import base64
import hashlib
import io
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from pathlib import Path

import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import knitting_vision_benchmark as bench
import knitting_vision_dataset as dataset
from yarnai.vision_review import DEFAULT_MODEL, VERDICT_ACTIONS


@pytest.fixture
def example(tmp_path):
    catalog = dataset.load_dataset()
    buf = io.BytesIO()
    Image.new("RGB", (20, 20), "purple").save(buf, "PNG")
    sha = hashlib.sha256(buf.getvalue()).hexdigest()
    prepared = {}
    for case in catalog["cases"][:2]:
        args = dict(id=case["id"], context=case["context"], operation=case["id"], model=DEFAULT_MODEL, sha=sha)
        request = dataset.bridge(dict(args, content=base64.b64encode(buf.getvalue()).decode()))
        prepared[case["id"]] = args, request
    approval = dict(approved=True, protocol=bench.protocol(), model=DEFAULT_MODEL, split="dev",
                    cases=["v01", "v02"], max_requests=2, max_usd="0.30")
    return approval, catalog, prepared, bench.ledger(tmp_path / "simulation.sqlite3")


class Simulation:
    def __init__(self, mode):
        self.mode, self.count = mode, 0

    def post_json(self, endpoint, wire, **kwargs):
        assert wire["service_tier"] == "default"
        self.count += 1
        if self.mode == "timeout":
            raise TimeoutError()
        if self.mode == "stop":
            raise KeyboardInterrupt()
        ctx = json.loads(wire["input"][1]["content"][0]["text"])
        verdict = "verified_continue"
        result = dict(schema_version=1, identity=ctx["identity"], verdict=verdict,
                      confidence=dict(level="high", uncertainty_reasons=[]),
                      observations=[dict(check=k, finding="OK@whole", photo_sha256=ctx["photo_hashes_in_image_order"][0],
                                         reliability="visible_reliable") for k in ctx["allowed_checks"]],
                      missing_evidence=[], safe_next_action=VERDICT_ACTIONS[verdict],
                      expected_state_references=ctx["expected_visible_state"]["references"],
                      provider="openai", model=DEFAULT_MODEL)
        if self.mode == "unsupported":
            result["observations"] = []
        output_tokens = 20_000 if self.mode == "over_reserve" else 10
        usage = dict(input_tokens=20, output_tokens=output_tokens, total_tokens=20 + output_tokens)
        return dict(model=DEFAULT_MODEL, status="completed", id="simulation",
                    service_tier="priority" if self.mode == "other_tier" else "default",
                    usage=None if self.mode == "missing_usage" else usage,
                    output=[dict(type="message", content=[dict(type="output_text",
                                 text="broken" if self.mode == "malformed" else json.dumps(result))])])


def test_frozen_sources_and_split(tmp_path):
    data = dataset.load_dataset()
    assert len(data["sources"]) == 11 and len(data["cases"]) == 16
    pilot = bench.pilot_catalog(data)
    assert [case["id"] for case in pilot["cases"]] == ["v01", "v02", "v12"]
    assert set(pilot["sources"]) == {"s01", "s02"}
    case = data["cases"][0]
    for field in ("author", "license", "license_url", "description", "page"):
        bad = deepcopy(data)
        bad["sources"][case["source"]][field] = ""
        with pytest.raises(ValueError):
            dataset.validate_catalog(bad)
    case["split"] = "final"  # Same original also has a tiny development view.
    with pytest.raises(ValueError, match="leakage"):
        dataset.validate_catalog(data)
    source = data["sources"]["s01"]
    (tmp_path / source["filename"]).write_bytes(b"wrong")
    with pytest.raises(ValueError, match="checksum"):
        dataset.original(source, tmp_path, False)


@pytest.mark.parametrize("change", [
    {"approved": False}, {"max_usd": "0"}, {"max_usd": "NaN"}, {"max_requests": 0},
    {"protocol": "old"}, {"cases": ["v01", "v08"]}, {"cases": ["v01", "v01"]},
])
def test_pre_dispatch_denial(example, change):
    approval, catalog, prepared, journal = example
    transport = Simulation("ok")
    with pytest.raises(ValueError):
        bench.execute(approval | change, catalog, prepared, journal, "fixture", transport)
    assert transport.count == 0 and not bench.records(journal, prepared)


def test_partial_results_and_budget(example):
    approval, catalog, prepared, journal = example
    approval["max_usd"] = "0.15"
    transport = Simulation("ok")
    with pytest.raises(ValueError, match="exhausted"):
        bench.execute(approval, catalog, prepared, journal, "fixture", transport)
    record = bench.records(bench.ledger(journal.path), prepared)["v01"]
    assert record["raw"]["id"] == "simulation" and record["visual"]["status"] == "PASS"
    assert record["cost_usd"] == "0.000160" and record["model_verdict"] == "verified_continue"
    with pytest.raises(ValueError, match="exhausted"):
        bench.execute(approval, catalog, prepared, journal, "fixture", transport)
    assert transport.count == 1


@pytest.mark.parametrize("mode", ["timeout", "stop", "malformed", "unsupported"])
def test_restart_after_failed_or_interrupted_delivery(example, mode):
    approval, catalog, prepared, journal = example
    transport = Simulation(mode)
    approval.update(cases=["v01"], max_requests=1)
    if mode == "stop":
        with pytest.raises(KeyboardInterrupt):
            bench.execute(approval, catalog, prepared, journal, "fixture", transport)
    else:
        bench.execute(approval, catalog, prepared, journal, "fixture", transport)
    bench.execute(approval, catalog, prepared, bench.ledger(journal.path), "fixture", transport)
    assert transport.count == 1
    row = bench.records(journal, prepared)["v01"]
    if mode in ("timeout", "stop"):
        assert row["raw"] is None and row["cost_usd"] is None
    else:
        assert row["raw"] and row["model_error"] and row["cost_usd"]
        if mode == "unsupported":
            assert row["visual"]["status"] == "INSUFFICIENT EVIDENCE"
        else:
            assert row["visual"] is None


def test_concurrent_reservations(example):
    approval, _, _, journal = example
    def attempt(_):
        return bench.reserve(journal, "v01", "operation", approval, bench.RESERVE)
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt, range(2))) == [False, True]


def test_score_independently():
    samples = [("defect","WARNING"), ("defect","PASS"), ("clean","WARNING"), ("clean","PASS"),
               ("abstain","INSUFFICIENT EVIDENCE"), ("unknown","WARNING"), ("mismatch","WARNING"),
               ("clean",None), ("clean",None), ("defect","WARNING")]
    cases, records, grades = [], {}, {}
    for i, (kind, status) in enumerate(samples):
        ident = str(i)
        cases.append(dict(id=ident, truth=dict(kind=kind, category=kind), split="final"))
        record = dict(model_verdict="correction_required" if status else None,
                      visual={"status":status} if status else None, raw={} if i != 7 else None,
                      receipt={"verdict":"correction_required"} if status else None)
        records[ident] = record
        if i in (0, 9):
            grades[ident] = dict(record_sha256=bench.digest(bench.packed(record).encode()),
                                 reviewer="fixture", rationale="fixture", cause="wrong", location="wrong",
                                 target_visible_deviation="yes" if i == 0 else "no", unsupported_confidence="yes",
                                 advice={k:"fail" if k == "protects_fabric" else "pass" for k in bench.RUBRIC})
    totals = bench.metrics(cases, records, grades)["by_split"]["final"]
    for key in ("detected", "unrelated_warning", "false_warning", "correct_clean", "correct_abstention",
                "unknown_truth", "visible_deviation_wrong_cause", "no_response", "invalid_response"):
        assert totals[key] == 1
    assert totals["missed"] == totals["erroneous_recommendation"] == totals["unsupported_confidence_yes"] == 2
    assert totals["location_wrong"] == 2
    grades["0"]["record_sha256"] = "stale"
    with pytest.raises(ValueError):
        bench.metrics(cases, records, grades)


@pytest.mark.parametrize("mode", ["stop", "timeout", "missing_usage", "over_reserve", "other_tier"])
def test_unresolved_delivery_stops_other_cases_after_reopen(example, mode):
    approval, catalog, prepared, journal = example
    transport = Simulation(mode)
    if mode in ("timeout", "other_tier"):
        bench.execute(approval, catalog, prepared, journal, "fixture", transport)
    else:
        with pytest.raises(KeyboardInterrupt if mode == "stop" else ValueError):
            bench.execute(approval, catalog, prepared, journal, "fixture", transport)
    transport.mode = "ok"
    journal = bench.ledger(journal.path)
    with pytest.raises(ValueError, match="Trial stopped"):
        bench.execute(approval, catalog, prepared, journal, "fixture", transport)
    results = bench.records(journal, prepared)
    assert transport.count == 1 and set(results) == {"v01"}
    if mode == "other_tier":
        assert results["v01"]["raw"]["service_tier"] == "priority" and results["v01"]["cost_usd"] is None
    with journal.transaction() as db:
        wire, = db.execute("SELECT request FROM trial_requests").fetchone()
    assert json.loads(wire)["model"] == DEFAULT_MODEL and "Authorization" not in wire
