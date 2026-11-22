"""Check the actual service account's Chrome sandbox before accepting requests."""
import os

if os.environ.get("BACKEND") == "browser":
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH") or None,
                                chromium_sandbox=True, headless=True) as browser:
            page = browser.new_page()
            page.set_content("<title>local readiness</title>")
            if page.title() != "local readiness":
                raise RuntimeError("Sandboxed browser failed readiness test")

