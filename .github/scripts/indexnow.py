#!/usr/bin/env python3
"""Notify IndexNow after Pages deployment. No third-party dependencies."""
import argparse
import json
import os
import re
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

HOST = "twistedbike.hr"
ROOT = "https://" + HOST
KEY = "aeead9e7a0f89199039d8dc88b8b9915"
KEY_LOCATION = ROOT + "/" + KEY + ".txt"
ENDPOINT = "https://api.indexnow.org/indexnow"
SCRIPT = ".github/scripts/indexnow.py"

def git(*args):
    return subprocess.check_output(["git", *args])

def read_at(ref, path):
    p = subprocess.run(["git", "show", ref + ":" + path],
                       stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    return p.stdout.decode("utf-8", errors="replace") if p.returncode == 0 else None

def own_url(value):
    p = urllib.parse.urlsplit(value.strip())
    if p.scheme != "https" or p.netloc != HOST or p.fragment:
        return None
    return urllib.parse.urlunsplit(p)

def sitemap_urls(xml):
    if xml is None:
        return set()
    return {url for node in ET.fromstring(xml).iter()
            if node.tag.rsplit("}", 1)[-1] == "loc" and node.text
            if (url := own_url(node.text))}

class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.noindex = False
        self.canonical = None
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta" and (a.get("name") or "").lower() in ("robots", "bingbot"):
            if re.search(r"\b(?:noindex|none)\b", a.get("content") or "", re.I):
                self.noindex = True
        if tag == "link" and "canonical" in (a.get("rel") or "").lower().split():
            self.canonical = a.get("href")

def page_url(path, html):
    if html is None or not path.lower().endswith((".html", ".htm")):
        return None
    if any(part.startswith(".") for part in path.split("/")):
        return None
    if path.lower() == "404.html":
        return None
    relative = path[:-len("index.html")] if path.endswith("/index.html") or path == "index.html" else path
    url = ROOT + "/" + urllib.parse.quote(relative, safe="/")
    page = Page()
    page.feed(html)
    if page.noindex:
        return None
    if page.canonical:
        canonical = own_url(urllib.parse.urljoin(url, page.canonical))
        if not canonical:
            return None
        # Avoid submitting duplicate aliases as independent pages.
        return canonical
    return url

def changed_urls(base, current, files, read):
    before = sitemap_urls(read(base, "sitemap.xml")) if base else set()
    after = sitemap_urls(read(current, "sitemap.xml"))
    if not base:
        return sorted(after)
    urls = before ^ after
    for path in files:
        old = page_url(path, read(base, path)) if path.lower().endswith((".html", ".htm")) else None
        new = page_url(path, read(current, path)) if path.lower().endswith((".html", ".htm")) else None
        urls.update(u for u in (old, new) if u)
    return sorted(urls)

def previous_success():
    repo = os.environ["GITHUB_REPOSITORY"]
    run_id = int(os.environ["GITHUB_RUN_ID"])
    # Compare against the last successful complete workflow, not merely the
    # last push. This catches skipped queued deployments and failed submissions.
    raw = subprocess.check_output(["gh", "api",
        "repos/" + repo + "/actions/workflows/static.yml/runs?branch=main&status=success&per_page=50"])
    runs = json.loads(raw)["workflow_runs"]
    for run in runs:
        if run["id"] == run_id:
            continue
        base = run["head_sha"]
        if not re.fullmatch(r"[a-f0-9]{40}", base):
            raise ValueError("Invalid previous SHA")
        # No script in the previous release means first installation.
        if read_at(base, SCRIPT) is None:
            return None
        if subprocess.run(["git", "cat-file", "-e", base + "^{commit}"],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
            raise RuntimeError("Previous successful commit unavailable")
        return base
    return None

def check_key():
    if Path(KEY + ".txt").read_text(encoding="utf-8").strip() != KEY:
        raise ValueError("Local key file mismatch")
    for attempt in range(3):
        try:
            request = urllib.request.Request(KEY_LOCATION, headers={"User-Agent": "TwistedBike-IndexNow/1.0"})
            with urllib.request.urlopen(request, timeout=15) as response:
                if response.status == 200 and response.read(1024).decode("utf-8").strip() == KEY:
                    print("Published IndexNow key verified (HTTP 200).", flush=True)
                    return
            raise RuntimeError("Published key does not match")
        except (urllib.error.URLError, TimeoutError, RuntimeError) as exc:
            print("Key verification attempt %d: %s" % (attempt + 1, exc), flush=True)
            if attempt < 2:
                time.sleep(5)
    raise RuntimeError("Published IndexNow key unavailable; no URLs submitted")

def submit(urls):
    if not urls:
        print("IndexNow: no changed page URLs; no API request.", flush=True)
        return
    check_key()
    for start in range(0, len(urls), 10000):
        batch = urls[start:start+10000]
        payload = {"host": HOST, "key": KEY, "keyLocation": KEY_LOCATION, "urlList": batch}
        request = urllib.request.Request(ENDPOINT, data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json; charset=utf-8", "User-Agent": "TwistedBike-IndexNow/1.0"},
            method="POST")
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                status = response.status
                body = response.read(2048).decode("utf-8", errors="replace")
        except urllib.error.HTTPError as error:
            status = error.code
            body = error.read(2048).decode("utf-8", errors="replace")
        print("IndexNow HTTP %d for %d URL(s): %s" % (status, len(batch), body), flush=True)
        if status not in (200, 202):
            raise RuntimeError("IndexNow rejected submission: HTTP %d" % status)
        if status == 202:
            print("Accepted; search engine key validation pending.", flush=True)

def self_test():
    assert page_url("index.html", "<html>") == ROOT + "/"
    assert page_url("rokaro/index.html", "<html>") == ROOT + "/rokaro/"
    assert page_url("edu.html", "<html>") == ROOT + "/edu.html"
    assert page_url("private.html", '<meta name="robots" content="noindex,follow">') is None
    assert page_url("404.html", "<html>") is None
    assert page_url("alias.html", '<link rel="canonical" href="/rokaro/">') == ROOT + "/rokaro/"
    assert page_url("outside.html", '<link rel="canonical" href="https://example.com/">') is None
    assert own_url("https://elsewhere.test/") is None
    assert own_url(ROOT + "/#anchor") is None
    assert page_url("old.html", None) is None
    xml = lambda *urls: '<urlset>' + ''.join('<url><loc>' + x + '</loc></url>' for x in urls) + '</urlset>'
    data = {
        ("old", "sitemap.xml"): xml(ROOT + "/old.html", ROOT + "/same.html"),
        ("new", "sitemap.xml"): xml(ROOT + "/new.html", ROOT + "/same.html"),
        ("old", "old.html"): "<html>old</html>",
        ("new", "new.html"): "<html>new</html>",
        ("old", "same.html"): "<html>before</html>",
        ("new", "same.html"): "<html>after</html>",
        ("new", "hidden.html"): '<meta name="robots" content="noindex">',
    }
    read = lambda ref, path: data.get((ref, path))
    assert changed_urls(None, "new", [], read) == [ROOT + "/new.html", ROOT + "/same.html"]
    assert changed_urls("old", "new", ["old.html", "new.html", "same.html", "hidden.html", "style.css"], read) == [
        ROOT + "/new.html", ROOT + "/old.html", ROOT + "/same.html"]
    assert changed_urls("new", "new", ["style.css", "test.txt"], read) == []
    print("IndexNow self-tests passed (13 assertions).", flush=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    self_test()
    if args.self_test:
        return
    current = os.environ["GITHUB_SHA"]
    base = previous_success()
    files = git("diff", "--name-only", "--no-renames", "-z", base, current).decode("utf-8").split("\0") if base else []
    urls = changed_urls(base, current, files, read_at)
    print("IndexNow baseline:", base or "initial sitemap submission", flush=True)
    print("IndexNow URL count:", len(urls), flush=True)
    for url in urls:
        print(url, flush=True)
    if not args.dry_run:
        submit(urls)

if __name__ == "__main__":
    main()
