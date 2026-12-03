"""Independent knitting benchmark. prepare/report are offline; run requires a scoped approval."""
import argparse
import base64
import json
import os
import sys
from collections import Counter
from decimal import Decimal
from pathlib import Path

from knitting_vision_dataset import BRIDGE, CACHE, LOCK, ROOT, bridge, digest, load_dataset, prepare, require
from yarnai.garment_reference import UrllibJsonTransport, extract_structured_output
from yarnai.polo_vision_runtime import PoloVisionGateway, ReviewJournal, packed
from yarnai.vision_review import DEFAULT_MODEL, VisionGatewaySettings, VisionReviewError, validate_provider_verdict

REAL_LEDGER = Path.home() / ".yarnai" / "knitting-vision-5d.sqlite3"
PILOT_LEDGER = REAL_LEDGER.with_name("knitting-vision-5e.sqlite3")
PILOT_CASES = ("v01", "v02", "v12")
RESERVE = Decimal("0.15")
RUBRIC = ("advice_matches", "executable", "protects_fabric", "manual_check", "retake", "next_checkpoint")


def protocol():
    paths = [Path(__file__), Path(__file__).with_name("knitting_vision_dataset.py"), BRIDGE,
             *(ROOT / "src/yarnai" / name for name in (
                 "vision_review.py", "polo_vision_runtime.py", "garment_reference.py",
                 "static/anthony-photo-review.js", "static/pattern-execution-vision-review.js",
                 "static/garment-polo-plan.js", "static/garment-set-in-geometry.js"))]
    return digest(packed([LOCK, DEFAULT_MODEL, *[digest(p.read_text("utf8").encode()) for p in paths]]).encode())


def pilot_catalog(catalog):
    cases = [c for c in catalog["cases"] if c["id"] in PILOT_CASES and c["split"] == "dev"]
    require(tuple(c["id"] for c in cases) == PILOT_CASES, "Pilot split mismatch")
    return dict(catalog, cases=cases, sources={c["source"]: catalog["sources"][c["source"]] for c in cases})


def check_approval(approval, catalog):
    require(set(approval) == {"approved", "protocol", "model", "split", "cases", "max_requests", "max_usd"},
            "Explicit owner approval required")
    require(approval["approved"] is True and approval["model"] == DEFAULT_MODEL and
            approval["protocol"] == protocol(), "Approval does not match model and frozen protocol")
    ids = approval["cases"]
    known = {c["id"] for c in catalog["cases"] if c["split"] == approval["split"]}
    require(isinstance(ids, list) and ids and len(ids) == len(set(ids)) and set(ids) <= known,
            "Cases must belong to one frozen split")
    require(type(approval["max_requests"]) is int and 0 < approval["max_requests"] <= len(ids),
            "Invalid attempt limit")
    cap = Decimal(str(approval["max_usd"]))
    require(cap.is_finite() and cap >= RESERVE, "Budget insufficient for one reserved call")
    return cap


def ledger(path):
    journal = ReviewJournal(path)
    with journal.transaction() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS trials (
            id TEXT PRIMARY KEY, operation TEXT UNIQUE, authorization TEXT, experiment TEXT,
            reserve TEXT, raw TEXT, error TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP)""")
        db.execute("""CREATE TABLE IF NOT EXISTS trial_requests (
            id TEXT PRIMARY KEY REFERENCES trials(id), request TEXT NOT NULL)""")
    return journal


def reserve(journal, case, operation, approval, cap):
    key = digest(packed(approval).encode())
    with journal.transaction() as db:
        require(not db.execute("SELECT 1 FROM trials WHERE experiment != ? LIMIT 1",
                               (approval["protocol"],)).fetchone(), "Existing experiment uses a different revision")
        if db.execute("SELECT 1 FROM trials WHERE id=?", (case,)).fetchone():
            return False
        rows = db.execute("""SELECT reserve,cost_usd,error,result,authorization FROM trials
                             LEFT JOIN reviews ON reviews.id=operation""").fetchall()
        require(all(not error and result and cost is not None and
                    Decimal(0) <= Decimal(cost) <= Decimal(held)
                    for held, cost, error, result, _ in rows),
                "Trial stopped: unresolved prior attempt or exceeded reserve")
        costs = [Decimal(cost) for _, cost, _, _, authorization in rows if authorization == key]
        require(len(costs) < approval["max_requests"] and sum(costs) + RESERVE <= cap,
                "Approved budget or attempt limit exhausted")
        db.execute("INSERT INTO trials(id,operation,authorization,experiment,reserve) VALUES(?,?,?,?,?)",
                   (case, operation, key, approval["protocol"], str(RESERVE)))
    return True


class CaptureResponse:
    """Archive provider JSON before any schema/usage parsing, also for rejected responses."""
    def __init__(self, journal, case, transport):
        self.journal, self.case, self.transport = journal, case, transport

    def post_json(self, endpoint, payload, **kwargs):
        require(payload["model"] == DEFAULT_MODEL and payload["max_output_tokens"] == 3000
                and payload["tools"] == [] and payload["store"] is False, "Unpriced request")
        payload = dict(payload, service_tier="default")
        with self.journal.transaction() as db:
            db.execute("INSERT INTO trial_requests(id,request) VALUES(?,?)", (self.case, packed(payload)))
        response = self.transport.post_json(endpoint, payload, **kwargs)
        with self.journal.transaction() as db:
            db.execute("UPDATE trials SET raw=? WHERE id=?", (packed(response), self.case))
        require(response.get("model") == DEFAULT_MODEL and response.get("service_tier") == "default",
                "Unpriced response model or service tier")
        return response


def execute(approval, catalog, prepared, journal, credential, transport):
    cap = check_approval(approval, catalog)
    require(credential, "Server credential unavailable")
    for case in approval["cases"]:
        args, payload = prepared[case]
        if not reserve(journal, case, args["operation"], approval, cap):
            continue
        gateway = PoloVisionGateway(VisionGatewaySettings(explicitly_enabled=True, credential_configured=True),
                                    credential, journal.path, CaptureResponse(journal, case, transport),
                                    anthony_limit=len(catalog["cases"]))
        try:
            gateway.review(payload)
        except (VisionReviewError, ValueError, OSError) as exc:
            with journal.transaction() as db:
                db.execute("UPDATE trials SET error=? WHERE id=?",
                           (getattr(exc, "code", type(exc).__name__), case))
            break
        with journal.transaction() as db:
            cost, = db.execute("SELECT cost_usd FROM reviews WHERE id=?", (args["operation"],)).fetchone()
        require(cost is not None and Decimal(0) <= Decimal(cost) <= RESERVE,
                "Unknown or excessive usage; inspect journal")


def records(journal, prepared):
    with journal.transaction() as db:
        rows = db.execute("""SELECT t.id,experiment,raw,error,provider_status,usage,cost_usd,result
                             FROM trials t LEFT JOIN reviews r ON r.id=t.operation ORDER BY t.id""").fetchall()
    results = {}
    for case, experiment, raw, error, status, usage, cost, result in rows:
        require(experiment == protocol(), "Read this ledger using its frozen revision")
        receipt = json.loads(result) if result else None
        visual = None
        if receipt:
            try:
                visual = bridge(dict(prepared[case][0], receipt=receipt))
            except ValueError:
                error = "ui_validation_failed"
        provider_json = json.loads(raw) if raw else None
        declared = None
        model_verdict = None
        model_error = None
        if provider_json is not None:
            try:
                inner = extract_structured_output(provider_json)
                declared = inner.get("verdict")
                model_verdict = validate_provider_verdict(inner, prepared[case][1], VisionGatewaySettings())["verdict"]
            except ValueError as exc:
                model_error = getattr(exc, "code", "invalid_response")
        results[case] = dict(raw=provider_json, declared_verdict=declared, model_verdict=model_verdict, model_error=model_error,
                             receipt=receipt, visual=visual,
                             error=error, provider_status=status, cost_usd=cost,
                             usage=json.loads(usage) if usage else None)
    return results


def grade_record(grade, record):
    require(grade["record_sha256"] == digest(packed(record).encode()) and grade["reviewer"].strip()
            and grade["rationale"].strip(), "Grade needs matching result, human reviewer and explanation")
    require(grade["cause"] in ("correct", "wrong", "unspecified", "na")
            and grade["target_visible_deviation"] in ("yes", "no", "unknown", "na")
            and grade["location"] in ("correct", "wrong", "unspecified", "na")
            and grade["unsupported_confidence"] in ("yes", "no", "unknown")
            and set(grade["advice"]) == set(RUBRIC)
            and all(v in ("pass", "fail", "na", "unknown") for v in grade["advice"].values()),
            "Invalid independent rubric")


def metrics(cases, results, grades):
    require(set(grades) <= set(results), "Grade without an attempt")
    groups = {}
    details = []
    for case in cases:
        ident, truth = case["id"], case["truth"]
        split = groups.setdefault(case["split"], Counter())
        split["planned"] += 1
        if ident not in results:
            split["not_run"] += 1
            continue
        record = results[ident]
        visual, kind = record["visual"], truth["kind"]
        split["attempted"] += 1
        row = dict(id=ident, category=truth["category"], split=case["split"], kind=kind,
                   outcome=None, record_sha256=digest(packed(record).encode()))
        details.append(row)
        model = record["model_verdict"]
        if not model:
            split["model_invalid" if record["raw"] is not None else "model_no_response"] += 1
        else:
            row["model_verdict"] = model
            split[f"model_{kind}_{model}"] += 1
        grade = grades.get(ident)
        if grade is not None:
            grade_record(grade, record)
            split["unsupported_confidence_" + grade["unsupported_confidence"]] += 1
        if not visual:
            row["outcome"] = "invalid_response" if record["raw"] is not None else "no_response"
            split[row["outcome"]] += 1
            continue
        status = visual["status"]
        warning = status in ("WARNING", "FAIL")
        abstention = status == "INSUFFICIENT EVIDENCE"
        if kind == "defect":
            outcome = "warning_on_defect" if warning else "missed"
        elif kind == "mismatch":
            outcome = "warning_on_reference_mismatch" if warning else "reference_mismatch_missed"
        elif kind == "clean":
            outcome = "false_warning" if warning else "correct_clean" if status == "PASS" else "clean_abstention"
        elif kind == "abstain":
            outcome = "correct_abstention" if abstention else "unsupported_decision"
        else:
            outcome = "unknown_truth"
        split[outcome] += 1
        row.update(outcome=outcome, status=status, gateway_verdict=record["receipt"]["verdict"])
        if grade is None:
            split["awaiting_human_grade"] += 1
            continue
        if warning and kind in ("defect", "mismatch"):
            target = grade["target_visible_deviation"]
            if kind == "defect":
                if target == "yes":
                    split["detected"] += 1
                elif target == "no":
                    split["missed"] += 1
                    split["unrelated_warning"] += 1
                else:
                    split["unresolved_target"] += 1
            elif target in ("yes", "no"):
                split["reference_mismatch_detected" if target == "yes" else "reference_mismatch_missed"] += 1
            if target == "yes" and grade["cause"] == "wrong":
                split["visible_deviation_wrong_cause"] += 1
            split["cause_" + grade["cause"]] += 1
            split["location_" + grade["location"]] += 1
        for key, value in grade["advice"].items():
            split[key + "_" + value] += 1
        if "fail" in grade["advice"].values():
            split["erroneous_recommendation"] += 1
    return dict(by_split=groups, cases=details)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["prepare", "report", "run"])
    parser.add_argument("--cache", type=Path, default=CACHE)
    parser.add_argument("--fetch", action="store_true", help="Download missing public originals only")
    parser.add_argument("--approval", type=Path)
    parser.add_argument("--pilot", action="store_true", help="Only the three frozen 5E development cases")
    parser.add_argument("--ui-images", type=Path, help="Save the three verified pilot PNGs for offline browser tests")
    parser.add_argument("--grades", type=Path)
    options = parser.parse_args()
    require(not options.ui_images or (options.pilot and options.command == "prepare"),
            "UI images require offline pilot preparation")
    catalog = load_dataset()
    path = REAL_LEDGER
    if options.pilot:
        catalog = pilot_catalog(catalog)
        path = PILOT_LEDGER
    if options.command == "run":
        require(options.approval is not None, "Authorized budget $0. No request sent.")
        approval = json.loads(options.approval.read_text("utf-8-sig"))
        check_approval(approval, catalog)
        if options.pilot:
            require(tuple(approval["cases"]) == PILOT_CASES and approval["max_requests"] == 3
                    and Decimal(str(approval["max_usd"])) == 3 * RESERVE, "Pilot scope mismatch")
    require(not options.fetch or options.command == "prepare", "Only prepare may fetch public originals")
    prepared = prepare(catalog, options.cache, options.fetch)
    if options.command == "prepare":
        if options.ui_images:
            options.ui_images.mkdir(parents=True, exist_ok=True)
            for case, (_, request) in prepared.items():
                image = base64.b64decode(request["photos"][0]["content_base64"], validate=True)
                (options.ui_images / (case + ".png")).write_bytes(image)
        print(packed(dict(protocol=protocol(), model=DEFAULT_MODEL, sources=len(catalog["sources"]),
                          checked_cases=list(prepared), paid_requests=0)))
        return
    if options.command == "run":
        execute(approval, catalog, prepared, ledger(path), os.getenv("OPENAI_API_KEY"), UrllibJsonTransport())
    results = records(ledger(path), prepared) if path.exists() else {}
    grades = json.loads(options.grades.read_text("utf-8-sig")) if options.grades else {}
    print(json.dumps(dict(protocol=protocol(), model=DEFAULT_MODEL, records=results, grades=grades,
                          charged_from_usage_usd=str(sum(Decimal(r["cost_usd"] or "0") for r in results.values())),
                          unknown_charge_count=sum(r["cost_usd"] is None for r in results.values()),
                          **metrics(catalog["cases"], results, grades)), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        main()
    except (ValueError, OSError) as exc:
        raise SystemExit(str(exc)) from exc
