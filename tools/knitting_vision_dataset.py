"""Frozen source catalogue, blind production requests and offline preflight."""
import base64
import hashlib
import io
import json
import re
import subprocess
import urllib.request
from pathlib import Path

from PIL import Image, ImageOps

from yarnai.vision_review import DEFAULT_MODEL, VisionGatewaySettings, build_responses_api_request

ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / "docs/evidence/2026-12-02/knitting-vision/dataset.json"
LOCK = "e6d4c7ac0a7291d284a60b3ffc02495831e6eabf73f4d38c3a3e3be48ffddbfd"
BRIDGE = ROOT / "tools/knitting_vision_bridge.cjs"
CACHE = ROOT / "tmp/cycle5d-sources"
LICENSES = {
    "CC0": "publicdomain/zero/1.0/deed.en", "CC BY 2.0": "licenses/by/2.0",
    "CC BY 3.0": "licenses/by/3.0", "CC BY-SA 1.0": "licenses/by-sa/1.0",
    "CC BY-SA 2.0": "licenses/by-sa/2.0", "CC BY-SA 3.0": "licenses/by-sa/3.0",
}


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def load_dataset():
    data = DATASET.read_text(encoding="utf-8").encode()
    require(digest(data) == LOCK, "Dataset lock mismatch")
    catalog = json.loads(data)
    validate_catalog(catalog)
    return catalog


def validate_catalog(catalog):
    sources = catalog["sources"]
    for s in sources.values():
        require(s["license"] in LICENSES and s["license_url"] ==
                "https://creativecommons.org/" + LICENSES[s["license"]], "Unverified license")
        require(s["author"].strip() and s["description"].strip() and
                s["page"].startswith("https://commons.wikimedia.org/wiki/File:") and
                s["download"].startswith("https://upload.wikimedia.org/wikipedia/commons/") and
                Path(s["filename"]).name == s["filename"] and re.fullmatch("[0-9a-f]{64}", s["sha256"])
                and len(s["dimensions"]) == 2 and all(n > 0 for n in s["dimensions"]), "Source metadata")
    ids, splits = set(), {}
    for c in catalog["cases"]:
        s = sources[c["source"]]
        require(re.fullmatch(r"v\d{2}", c["id"]) and c["id"] not in ids, "Duplicate or invalid case")
        ids.add(c["id"])
        require(c["split"] in ("dev", "final") and c["variant"] in ("standard", "tiny")
                and c["truth"]["kind"] in ("clean", "defect", "mismatch", "abstain", "unknown")
                and c["truth"]["features"] and c["truth"]["confidence"]
                and set(c["context"]) == {"pattern", "side", "region", "scale", "measurements"},
                "Invalid case metadata")
        for key in (c["group"], s["author"], s["sha256"], c["image_sha256"]):
            require(splits.setdefault(key, c["split"]) == c["split"], "Split leakage")
    require(set(splits.values()) == {"dev", "final"}, "Missing split")


def original(s, cache, fetch):
    path = cache / s["filename"]
    if path.exists():
        data = path.read_bytes()
    elif fetch:
        req = urllib.request.Request(s["download"], headers={"User-Agent": "YarnAI-vision-benchmark/1.0"})
        with urllib.request.urlopen(req, timeout=60) as response:
            data = response.read(6_000_001)
    else:
        raise ValueError("Missing original: " + s["filename"])
    require(digest(data) == s["sha256"], "Original checksum: " + s["filename"])
    if not path.exists():
        cache.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return data


def bridge(args):
    result = subprocess.run(["node", str(BRIDGE)], input=json.dumps(args), capture_output=True,
                            encoding="utf-8", timeout=40)
    require(result.returncode == 0, "Production review: " + result.stderr[:500])
    return json.loads(result.stdout)


def prepare(catalog, cache=CACHE, fetch=False):
    prepared = {}
    for c in catalog["cases"]:
        s = catalog["sources"][c["source"]]
        data = original(s, cache, fetch)
        with Image.open(io.BytesIO(data)) as original_image:
            require(list(original_image.size) == s["dimensions"], "Original dimensions")
            image = ImageOps.exif_transpose(original_image).convert("RGB")
        size = 8 if c["variant"] == "tiny" else 1280
        image.thumbnail((size, size), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        image.info.clear()  # No captions, EXIF, filenames or source profile in blind input.
        image.save(buf, "PNG", compress_level=6)
        raw = buf.getvalue()
        require(len(raw) <= 5_500_000, "Production photo size limit")
        sha = digest(raw)
        require(sha == c["image_sha256"], "Blind image checksum: " + c["id"])
        args = dict(id=c["id"], context=c["context"], sha=sha, model=DEFAULT_MODEL,
                    operation=digest((LOCK + c["id"]).encode()))
        request = bridge(dict(args, content=base64.b64encode(raw).decode()))
        wire = build_responses_api_request(request, VisionGatewaySettings())
        # Bound non-image text including JSON schema, plus framing headroom.
        images = [item for msg in wire["input"] for item in msg["content"] if item["type"] == "input_image"]
        require(len(images) == 1, "Expected one image")
        images[0]["image_url"] = ""
        require(len(json.dumps(wire, ensure_ascii=False).encode()) <= 16_000, "Text budget exceeded")
        prepared[c["id"]] = args, request
    return prepared
