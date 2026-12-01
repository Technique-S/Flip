"""Hash the final independent review evidence; no production writes."""

import hashlib
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
BASE = ROOT / "docs/evidence/visual-v2-b0-final-review"
FILES = sorted(p for p in BASE.rglob("*") if p.is_file() and p.name != "MANIFEST.json")
manifest = {
    "reviewSourceSha": subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip(),
    "prHead": "8563e9ae3f1f64bf00166d8b6bdfa2e5816e5f5e",
    "files": {
        str(p.relative_to(BASE)).replace("\\", "/"): hashlib.sha256(p.read_bytes()).hexdigest()
        for p in FILES
    },
}
(BASE / "MANIFEST.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
print(f"hashed {len(FILES)} files")
