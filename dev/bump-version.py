#!/usr/bin/env python3
"""Bump the release version everywhere it is hard-coded.

Usage: python3 dev/bump-version.py 6.1.1 6.1.2

Changes: every ?v=NNN cache-busting query (HTML/JS/CSS/manifest), the service
worker cache name in sw.js, and the visible "x.y.z" labels in the page headers.
Run from anywhere; it edits files in the repository root only and prints a summary.
"""
import os, re, sys

def main():
    if len(sys.argv) != 3 or not all(re.fullmatch(r"\d+\.\d+\.\d+", v) for v in sys.argv[1:]):
        sys.exit(__doc__)
    old, new = sys.argv[1:]
    old_q, new_q = "?v=" + old.replace(".", ""), "?v=" + new.replace(".", "")
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    changed = {}
    for name in sorted(os.listdir(root)):
        path = os.path.join(root, name)
        if not os.path.isfile(path) or not name.endswith((".html", ".js", ".css", ".webmanifest")):
            continue
        with open(path, encoding="utf-8") as f:
            text = f.read()
        out = text.replace(old_q, new_q)
        if name == "sw.js":
            out = out.replace("uno-universe-v" + old, "uno-universe-v" + new)
        if name.endswith(".html"):
            out = re.sub(r"(?<![\d.])" + re.escape(old) + r"(?![\d.])", new, out)
        if out != text:
            with open(path, "w", encoding="utf-8") as f:
                f.write(out)
            changed[name] = text.count(old_q)
    left = [n for n in os.listdir(root) if n.endswith((".html", ".js")) and old_q in open(os.path.join(root, n), encoding="utf-8").read()]
    print(f"{old} -> {new}: {len(changed)} files changed, {sum(changed.values())} cache-busting queries")
    if left:
        sys.exit("Still contains " + old_q + ": " + ", ".join(left))
    print("Remember: add UPDATE_" + new.replace(".", "_") + ".txt and a README.txt entry, then run node dev/build-whats-new.cjs (What's new page and the Home note).")

if __name__ == "__main__":
    main()
