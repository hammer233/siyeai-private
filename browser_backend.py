"""Private Google Search AI Mode backend. Each call owns its browser context."""
import threading
import time
from urllib.parse import quote_plus, urlsplit

from .page_probe import PROBE_JS, _TAIL_NOISE


def answer_from(state):
    if state.get("sitekey") or state.get("word") or "/sorry/" in urlsplit(state["url"]).path:
        return {"kind": "BLOCKED", "error": "Upstream requested human verification"}
    if state.get("avail") or state.get("failed"):
        return {"kind": "UNAVAILABLE", "error": "AI Mode is unavailable"}
    if state.get("ready"):
        answer = state.get("answer", "")
        for marker in _TAIL_NOISE:
            answer = answer.partition(marker)[0]
        if answer.strip():
            return {"kind": "OK", "answer": answer.strip()}
    return None


class BrowserSession:
    def __init__(self, backend):
        self.backend = backend

    def ask(self, question, fresh, user_id, timeout=None, abort=None):
        from playwright.sync_api import Error, TimeoutError, sync_playwright
        cfg = self.backend.cfg
        deadline = time.monotonic() + (timeout or cfg.answer_timeout)

        def remaining_ms():
            return max(1, int((deadline - time.monotonic()) * 1000))

        def cancelled():
            return self.backend.stop.is_set() or (abort and abort())

        if cancelled():
            return {"kind": "CANCELLED", "error": "Request cancelled"}
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(
                    executable_path=cfg.chrome_path or None, headless=True,
                    chromium_sandbox=True, timeout=remaining_ms(),
                    proxy=self.backend.proxy)
                try:
                    page = browser.new_page(locale="en-US", accept_downloads=False)
                    query = quote_plus(question)
                    base = "https://www.google.com/search?udm=50&hl=en"
                    short = len(query) <= 1800
                    page.goto(base + ("&q=" + query if short else ""),
                              wait_until="domcontentloaded",
                              timeout=min(remaining_ms(), int(1000 * cfg.goto_timeout)))
                    if not short:
                        early = answer_from(page.evaluate(PROBE_JS, 1))
                        if early:
                            return early
                        prompt = page.locator("textarea:visible").first
                        prompt.fill(question, timeout=remaining_ms())
                        prompt.press("Enter", timeout=remaining_ms())
                    while time.monotonic() < deadline:
                        if cancelled():
                            return {"kind": "CANCELLED", "error": "Request cancelled"}
                        result = answer_from(page.evaluate(PROBE_JS, 1))
                        if result:
                            return result
                        self.backend.stop.wait(min(0.4, remaining_ms() / 1000))
                finally:
                    browser.close()
        except TimeoutError:
            pass
        except Error:
            # Browser exception text can contain the full query or proxy endpoint.
            return {"kind": "FAILED", "error": "Browser failed to launch or navigate"}
        return {"kind": "TIMEOUT", "error": "Timed out waiting for AI Mode"}

    def close(self):
        pass


class BrowserBackend:
    name = "browser"

    def __init__(self, cfg):
        from urllib.parse import unquote
        self.cfg = cfg
        self.stop = threading.Event()
        self.proxy = None
        if cfg.egress_proxy:
            parsed = urlsplit(cfg.egress_proxy)
            if parsed.scheme not in ("http", "https", "socks5") or not parsed.hostname:
                raise ValueError("Invalid EGRESS_PROXY")
            self.proxy = {"server": parsed.scheme + "://" + parsed.netloc.rsplit("@", 1)[-1]}
            if parsed.username is not None:
                self.proxy.update(username=unquote(parsed.username), password=unquote(parsed.password or ""))

    def new_session(self, sid):
        return BrowserSession(self)

    def close(self):
        self.stop.set()
