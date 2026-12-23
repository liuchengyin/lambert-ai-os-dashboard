#!/usr/bin/env python3
"""Build a public-only Lambert AI OS *static preview* for Netlify.

Do not expose server-side API handlers, credentials, tests, source tooling or
repository metadata. This mirror is for reachability testing; /api/* still
requires a separately configured backend.

The output directory defaults to `<repo>/netlify-dist` (Netlify/Vercel mirror
compatibility). Pass `--output <dir>` to build into a fresh independent
directory. An existing target is never deleted or overwritten: the build stops
with a non-zero exit code so callers pick a new directory instead.
"""
from pathlib import Path
import argparse
import shutil
import json
import importlib.util

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "netlify-dist"
PUBLIC_EXT = {".html", ".css", ".js", ".mjs", ".svg", ".png", ".jpg",
              ".jpeg", ".webp", ".gif", ".ico", ".woff", ".woff2",
              ".ttf", ".webmanifest", ".wasm", ".map", ".pdf", ".mp3", ".mp4",
              ".srt", ".vtt"}
PUBLIC_ROOT_NAMES = set(json.loads((ROOT / "scripts/netlify-public-root.json").read_text()))
PUBLIC_FOLDERS = {
    "brand", "shared-sync", "mobile", "vendor", "downloads",
    "assets", "images", "icons", "fonts",
}
PUBLIC_LIB = {
    "task-center-model.js", "link-sites.js", "link-recovery.js",
}
BLOCKED_PARTS = {
    ".git", ".github", "node_modules", "tests", "scripts", "tooling",
    "__pycache__", ".netlify", "updates", "api", "server", "secrets",
}
BLOCKED_SUFFIX = {".env", ".key", ".pem", ".p12", ".pfx"}


class OutputExistsError(FileExistsError):
    """Raised when the requested build target already exists."""


def allowed(path):
    if not path.is_file() or path.is_symlink():
        return False
    rel = path.relative_to(ROOT)
    if any(p.startswith(".") for p in rel.parts):
        return False
    if any(p in BLOCKED_PARTS for p in rel.parts):
        return False
    if path.suffix.lower() in BLOCKED_SUFFIX:
        return False
    if len(rel.parts) == 1:
        return path.name in PUBLIC_ROOT_NAMES
    if rel.parts[0] == "lib":
        return len(rel.parts) == 2 and rel.parts[1] in PUBLIC_LIB
    if rel.as_posix() == "mobile/update-notes.json":
        return True
    if rel.parts[0] == "book-cards":
        return len(rel.parts) == 2 and path.suffix.lower() == ".json"
    if rel.parts[0] == "downloads":
        return len(rel.parts) == 2 and path.suffix.lower() in {".apk", ".sha256", ".zip"}
    if rel.as_posix() == "vendor/pdfjs/LICENSE":
        return True
    return rel.parts[0] in PUBLIC_FOLDERS and path.suffix.lower() in PUBLIC_EXT - {".map"}


def resolve_output(output=None):
    if output is None:
        return DEST
    target = Path(output).expanduser()
    if not target.is_absolute():
        target = Path.cwd() / target
    return target.resolve()


def build(output=None):
    dest = resolve_output(output)
    if dest.exists() or dest.is_symlink():
        raise OutputExistsError(f"Output directory already exists; refusing to delete or overwrite: {dest}")
    dest.mkdir(parents=True)
    # Prune private/tooling folders rather than descending into them.
    count = 0
    for f in ROOT.rglob("*"):
        if dest in f.parents or not allowed(f):
            continue
        rel = f.relative_to(ROOT)
        out = dest / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, out)
        count += 1
    # Only the Netlify artifact needs its preview access cookie on same-origin config.
    # Leave Vercel source, session storage, authentication and upstream fetch untouched.
    account_ui = dest / "shared-sync/account-ui.mjs"
    original = "fetch(configUrl,{cache:'no-store',credentials:'omit',signal:"
    replacement = "fetch(configUrl,{cache:'no-store',credentials:'same-origin',signal:"
    text = account_ui.read_text()
    if text.count(original) == 1:
        text = text.replace(original, replacement, 1)
    elif text.count(replacement) != 1:
        raise RuntimeError("Account config transport changed; review Netlify-only adaptation")
    account_ui.write_text(text)
    assert (dest / "index.html").is_file(), "Missing entry point"
    assert (dest / "app.js").is_file(), "Missing web app"
    assert not (dest / "api").exists(), "API code exposed"
    (dest / "_redirects").write_text("/api/account-config /.netlify/functions/account-config 200\n/api/ai-analyze /.netlify/functions/ai-analyze 200\n/api/* /api-unavailable.json 404\n")
    (dest / "api-unavailable.json").write_text(json.dumps({"error":"mirror_backend_unavailable","configured":False})+"\n")
    shutil.copy2(ROOT / "netlify/account-diagnostics.html", dest / "account-diagnostics.html")
    spec = importlib.util.spec_from_file_location("netlify_audit", ROOT / "scripts/audit-netlify-assets.py")
    audit = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(audit)
    report = audit.audit(dest)
    (dest / "mirror-assets.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    if report["missing"]:
        raise RuntimeError("Missing public dependencies: " + json.dumps(report["missing"], ensure_ascii=False))
    print(f"Netlify static preview: {count} public assets; {report['checked']} references checked; no server APIs; output: {dest}")
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description="Build a public-only static preview without deleting existing directories.")
    parser.add_argument("--output", help="New output directory (must not exist). Defaults to <repo>/netlify-dist.")
    args = parser.parse_args(argv)
    try:
        build(args.output)
    except OutputExistsError as error:
        parser.exit(2, f"Error: {error}\nChoose a new --output directory; existing directories are never removed automatically.\n")


if __name__ == "__main__":
    main()
