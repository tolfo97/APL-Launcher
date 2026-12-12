#!/usr/bin/env python3
"""Builds the tree of Aurora, the public repository of the approved versions, from this repository's.

This repository (the laboratory) is where the work is done and tried; Aurora is what is published, only after
the owner approves it. Both have the same code. Aurora differs in its identity, all of it kept in this folder:

  overlay/   files that replace or join the ones of this repository: README, CHANGELOG, CATALOG, the icon,
             the logo, the Apps2Samsung entry
  parts/     the start-up mark (markup and CSS)
  export.py  this script: takes a commit of the laboratory, changes the few lines that name the app (the
             name, the version, the repository the screens update from), adds the overlay and the start-up
             mark, regenerates version.json and js/build.js, checks everything, and puts the result in a
             clone of Aurora

Usage:
    python3 tools/aurora/export.py --version 2.0.0 --to ../aurora [--rev local-testes] [--notes "…"] [--commit "message"]

Nothing here touches the laboratory's own files. Without --to, the tree is only built and checked, in a
temporary folder that is printed.

An edit that does not find the line it changes stops the script: when the laboratory's file has changed,
change the edit here, never skip it.
"""
import argparse
import io
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OVERLAY = os.path.join(HERE, "overlay")
PARTS = os.path.join(HERE, "parts")

NAME = "Aurora"
REPO = "tolfo97/Aurora"

# Not in Aurora: this folder, the funding link of the original's author, the original's French README, and
# the Apps2Samsung entry of the original (Aurora has its own, in the overlay).
DROP = ["tools/aurora", ".github/FUNDING.yml", "README.fr.md", "packaging/apps2samsung/Knikt__APL-Launcher.json"]


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def write(path, text):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def edit(tree, rel, pattern, new, regex=False):
    """Replaces exactly one place of a file, or stops."""
    path = os.path.join(tree, rel)
    text = read(path)
    found = len(re.findall(pattern, text)) if regex else text.count(pattern)
    if found != 1:
        sys.exit("export: %s: expected one match of %r, found %d" % (rel, pattern[:70], found))
    write(path, re.sub(pattern, lambda m: new, text) if regex else text.replace(pattern, new))


def edit_maybe(tree, rel, pattern, new):
    """Like edit(), but the laboratory already carries Aurora's identity since 1.99.56:
    the new text already being there is fine, neither text stops the script."""
    text = read(os.path.join(tree, rel))
    if pattern in text:
        edit(tree, rel, pattern, new)
    elif new not in text:
        sys.exit("export: %s: neither %r nor its Aurora replacement was found" % (rel, pattern[:70]))


def run(cmd, cwd):
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit("export: %s failed\n%s%s" % (" ".join(cmd), r.stdout, r.stderr))
    return r.stdout


def build(tree, version, notes):
    # the laboratory's tree at that commit, without untracked files or the history
    for rel in DROP:
        p = os.path.join(tree, rel)
        if os.path.isdir(p):
            shutil.rmtree(p)
        elif os.path.exists(p):
            os.remove(p)

    # the name, the version and the repository the screens update from
    cfg = os.path.join(tree, "launcher/config.xml")
    text = read(cfg)
    text, n = re.subn(r'(<widget[^>]*\sversion=")[^"]+(")', lambda m: m.group(1) + version + m.group(2), text)
    if n != 1:
        sys.exit("export: config.xml: the version attribute was not found once")
    write(cfg, text)
    edit_maybe(tree, "launcher/config.xml", "<name>APL Launcher</name>", "<name>%s</name>" % NAME)
    edit_maybe(tree, "launcher/config.xml",
         '<author href="https://github.com/Knikt/APL-Launcher">Knikt (Gero Corp.)</author>',
         '<author href="https://github.com/%s">tolfo97, based on APL Launcher by Knikt (Gero Corp.)</author>' % REPO)
    edit_maybe(tree, "launcher/config.xml",
         "<description>Apple-TV-style app launcher for Samsung Tizen.</description>",
         "<description>Aurora: an Apple-TV-style app launcher for Samsung Tizen, based on APL Launcher by Knikt.</description>")
    edit_maybe(tree, "launcher/index.html", "<title>APL Launcher</title>", "<title>%s</title>" % NAME)
    edit(tree, "launcher/js/boot.js", r'var REPO = "[^"]+";', 'var REPO = "%s";' % REPO, regex=True)
    edit(tree, ".github/workflows/setup.yml", "          tag_name: v${{ steps.ver.outputs.version }}\n",
         "          tag_name: v${{ steps.ver.outputs.version }}\n          name: %s ${{ steps.ver.outputs.version }}\n" % NAME)
    edit(tree, "LICENSE", "Copyright (c) 2026 Knikt (Gero Corp.)\n",
         "Copyright (c) 2026 Knikt (Gero Corp.)\nCopyright (c) 2026 tolfo97 (the changes of Aurora)\n")

    # the start-up mark: the markup of the boot screen, and its CSS at the end of the stylesheet
    boot = os.path.join(tree, "launcher/index.html")
    html = read(boot)
    m = re.search(r'[ \t]*<div class="boot__mark[^"]*">.*?(?:<span class="boot__bar"><i></i></span>\s*</div>|<span class="boot__sub">Launcher</span>\s*</div>)\n', html, re.S)
    if not m or html.count('<div class="boot__mark') != 1:
        sys.exit("export: index.html: the start-up mark was not found once")
    write(boot, html[:m.start()] + read(os.path.join(PARTS, "boot.html")) + html[m.end():])
    css = os.path.join(tree, "launcher/css/launcher.css")
    base = read(css).split("/* ===================== AURORA START-UP")[0]   # the lab may already carry it
    write(css, base.rstrip("\n") + "\n" + read(os.path.join(PARTS, "boot.css")))

    # the overlay: README, CHANGELOG, CATALOG, the icon, the logo, the Apps2Samsung entry
    for base, _, names in os.walk(OVERLAY):
        for n in names:
            src = os.path.join(base, n)
            dst = os.path.join(tree, os.path.relpath(src, OVERLAY))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copyfile(src, dst)

    # version.json and js/build.js, from config.xml
    out = run([sys.executable, os.path.join(tree, "tools/make-build.py"), "--notes", notes], tree)
    print(out.strip())


def sync(tree, target):
    """Replaces the content of a clone of Aurora with the tree, keeping its .git."""
    if not os.path.isdir(os.path.join(target, ".git")):
        sys.exit("export: %s is not a git clone" % target)
    for n in os.listdir(target):
        if n == ".git":
            continue
        p = os.path.join(target, n)
        shutil.rmtree(p) if os.path.isdir(p) and not os.path.islink(p) else os.remove(p)
    for n in os.listdir(tree):
        src, dst = os.path.join(tree, n), os.path.join(target, n)
        shutil.copytree(src, dst, symlinks=True) if os.path.isdir(src) else shutil.copy2(src, dst)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--version", required=True, help="the Aurora version, e.g. 2.0.0")
    ap.add_argument("--rev", default="HEAD", help="the commit of the laboratory to take (default HEAD)")
    ap.add_argument("--to", help="a clone of Aurora to put the result in")
    ap.add_argument("--notes", default="", help="the sentence the screens show when they install this version")
    ap.add_argument("--commit", help="commit the result in the clone with this message")
    a = ap.parse_args()
    if not re.fullmatch(r"\d+\.\d+\.\d+", a.version):
        sys.exit("export: the version must look like 2.0.0")

    tmp = tempfile.mkdtemp(prefix="aurora-")
    tree = os.path.join(tmp, "tree")
    os.makedirs(tree)
    tar = subprocess.run(["git", "-C", ROOT, "archive", "--format=tar", a.rev], capture_output=True)
    if tar.returncode != 0:
        sys.exit("export: git archive failed: " + tar.stderr.decode())
    with tarfile.open(fileobj=io.BytesIO(tar.stdout)) as t:
        t.extractall(tree, **({"filter": "data"} if hasattr(tarfile, "data_filter") else {}))

    build(tree, a.version, a.notes)
    run([sys.executable, os.path.join(tree, "tools/check.py")], tree)
    print("built and checked:", tree)

    if a.to:
        target = os.path.abspath(a.to)
        sync(tree, target)
        run(["git", "add", "-A"], target)
        print(run(["git", "status", "--short"], target).strip()[:2000] or "no change")
        # the same check, now that git lists the files (it refuses private files that are tracked)
        run([sys.executable, os.path.join(target, "tools/check.py")], target)
        if a.commit:
            run(["git", "commit", "-q", "-m", a.commit], target)
            print("committed in", target)
        shutil.rmtree(tmp)


if __name__ == "__main__":
    main()
