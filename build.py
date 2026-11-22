"""Build the private VPS edition from a verified upstream Git commit."""
import argparse
import ast
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import tempfile

REV = "2ce445c1e1760eaf73b713822f8c554318a0a3e3"
KIT = Path(__file__).resolve().parent


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args])


def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError("Unexpected upstream source near " + old[:80])
    return text.replace(old, new, 1)


def prepare(repo, out):
    if git(repo, "rev-parse", REV + "^{commit}").decode().strip() != REV:
        raise ValueError("Incorrect upstream revision")
    def read(path):
        return git(repo, "show", REV + ":" + path).decode("utf-8")

    def write(path, body):
        target = out / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(body, encoding="utf-8", newline="\n")

    for path in git(repo, "ls-tree", "-r", "--name-only", REV).decode().splitlines():
        if path.startswith(("proxy_svc/core/", "proxy_svc/static/", "web/")) or path in (
            "requirements.txt", "proxy_svc/metrics.py", "proxy_svc/backends/base.py",
            "proxy_svc/backends/mock.py", "LICENSE", "LICENSE.md"):
            if not PurePosixPath(path).is_relative_to(".") or ".." in PurePosixPath(path).parts:
                raise ValueError("Unsafe path")
            body = read(path)
            if path == "web/src/App.vue" or path.startswith("proxy_svc/static/assets/") and path.endswith(".js"):
                # Remove persistent keys left on this origin by the upstream panel.
                cleanup = 'try { localStorage.removeItem("aim_key"); localStorage.removeItem("aim_base"); } catch {}\n'
                body = body.replace("localStorage", "sessionStorage")
                if path.endswith(".vue"):
                    body = replace_once(body, "<script setup>", "<script setup>\n" + cleanup)
                else:
                    body = cleanup + body
            write(path, body)
    write("UPSTREAM.md", read("README.md"))
    write("UPSTREAM_COMMIT", REV + "\n")

    cfg = read("proxy_svc/config.py")
    cfg = replace_once(cfg, 'os.environ.get("HOST", "0.0.0.0")','os.environ.get("HOST", "127.0.0.1")')
    cfg = replace_once(cfg, 'os.environ.get("BACKEND") or "browser"', 'os.environ.get("BACKEND") or "mock"')
    cfg = replace_once(cfg, 'TenantCfg(uid, self.api_key,','TenantCfg(uid, "",')
    cfg = replace_once(cfg, 'if self.backend == "browser" and not self.yes_key:', 'if not self.api_key:')
    cfg = replace_once(cfg, 'YES_KEY is required (YesCaptcha client key)', 'API_KEY is required')
    cfg = replace_once(cfg, 'if isinstance(data.get("api_key"), str) and data["api_key"]:\n            self.api_key = data["api_key"]', '# The service environment owns the admin credential.')
    cfg = replace_once(cfg, 'data = {"api_key": self.api_key,', 'data = {')
    cfg = replace_once(cfg, '"METRICS_PREVIEW_CHARS", 80', '"METRICS_PREVIEW_CHARS", 0')
    write("proxy_svc/config.py", cfg)

    app = read("proxy_svc/app.py")
    app = replace_once(app, 'log.error("配置错误: %s", "; ".join(errs))', 'raise RuntimeError("; ".join(errs))')
    app = replace_once(app, 'CFG.egress_proxy or "无"', '"已配置" if CFG.egress_proxy else "无"')
    app = replace_once(app, 'return (CFG.default_user, True)', 'raise HTTPException(503, "Authentication unavailable")')
    start = app.index('@app.get("/assets/{asset_path:path}")')
    end = app.index('@app.get("/")', start)
    app = app[:start] + 'app.mount("/assets", StaticFiles(directory=os.path.join(_STATIC, "assets")), name="assets")\n\n\n' + app[end:]
    start = app.index('    assert POOL', app.index('def health():'))
    end = app.index('@app.get("/stats")', start)
    app = app[:start] + '    return {"ok": POOL is not None, "backend": CFG.backend, "auth": CFG.auth_enabled}\n\n\n' + app[end:]
    point = '    old_backend = CFG.backend'
    app = replace_once(app, point, '    if "backend" in data and data["backend"] != CFG.backend:\n        raise HTTPException(400, "Set BACKEND in the service environment and restart")\n' + point)
    middleware = """
@app.middleware("http")
async def private_headers(request, call_next):
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self'; connect-src 'self'; "
        "style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
        "frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    )
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cache-Control"] = "no-store"
    return response
"""
    app = replace_once(app, '_STATIC = os.path.join', middleware + '\n_STATIC = os.path.join')
    write("proxy_svc/app.py", app)
    # Reuse just the passive DOM reader from upstream, without its automation scripts.
    nodes = ast.parse(read("proxy_svc/worker.py")).body
    wanted = {"PROBE_JS", "_TAIL_NOISE"}
    constants = {n.targets[0].id: ast.literal_eval(n.value) for n in nodes
                 if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name)
                 and n.targets[0].id in wanted}
    if set(constants) != wanted:
        raise ValueError("Missing upstream DOM parser")
    write("proxy_svc/backends/page_probe.py", "\n".join(k + " = " + repr(v) for k, v in constants.items()) + "\n")
    write("proxy_svc/backends/browser.py", (KIT / "browser_backend.py").read_text(encoding="utf-8"))
    write("proxy_svc/backends/__init__.py", '''def make_backend(name, cfg):
    if name == "mock":
        from .mock import MockBackend
        return MockBackend(cfg)
    if name == "browser":
        from .browser import BrowserBackend
        return BrowserBackend(cfg)
    raise ValueError("Unknown backend")
''')
    for path in ("proxy_svc/__init__.py", "proxy_svc/core/__init__.py"):
        write(path, "")
    for path in out.rglob("*.py"):
        compile(path.read_bytes(), str(path), "exec")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("repo", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Choose a new output directory")
    # Build atomically. Existing deployments and data are outside this operation.
    with tempfile.TemporaryDirectory(dir=args.output.parent) as temp:
        stage = Path(temp) / "source"
        stage.mkdir()
        prepare(args.repo, stage)
        stage.rename(args.output)

