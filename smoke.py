"""Run on the VPS using stdlib only. Do not print credentials or responses."""
import json
import sys
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import ProxyHandler, Request, build_opener

client = build_opener(ProxyHandler({}))
def call(path, key=None, body=None):
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = "Bearer " + key
    req = Request("http://127.0.0.1:18081" + path,
                  data=json.dumps(body).encode() if body is not None else None, headers=headers)
    try:
        with client.open(req, timeout=100) as response:
            return response.status, json.load(response)
    except HTTPError as error:
        return error.code, {}


def verify(envfile):
    env = dict(line.split("=", 1) for line in Path(envfile).read_text().splitlines()
               if line and not line.startswith("#"))
    for attempt in range(30):
        try:
            status, health = call("/health")
            break
        except URLError:
            if attempt == 29:
                raise
            time.sleep(1)
    def check(condition, message):
        if not condition:
            raise RuntimeError(message)
    check(status == 200 and health == {"ok": True, "auth": True, "backend": env["BACKEND"]}, "Health mismatch")
    key = env["USERS"].split(":")[1]
    check(call("/v1/models")[0] == 401, "Anonymous requests must be rejected")
    check(call("/admin/settings", key)[0] == 403, "Tenant key has admin access")
    check(call("/admin/settings", env["API_KEY"])[0] == 200, "Admin access failed")
    check(call("/v1/models", key)[0] == 200, "Tenant access failed")
    if env["BACKEND"] == "mock":
        status, reply = call("/v1/chat/completions", key, {"model":"Gemini5.0","messages":[{"role":"user","content":"hello"}]})
        check(status == 200 and reply["choices"][0]["message"]["content"].startswith("[mock]"), "Mock chat failed")
    print("PASS: health, anonymous rejection, admin/tenant roles, model list" +
          (", mock chat" if env["BACKEND"] == "mock" else ""))


if __name__ == "__main__":
    verify(sys.argv[1])
