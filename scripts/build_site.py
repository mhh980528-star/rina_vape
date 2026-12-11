"""Build the three Rina Vape routes and their shared app shell."""

import argparse
from html import escape
import json
import os
from pathlib import Path
from shutil import copytree, ignore_patterns


SOURCE = Path(__file__).resolve().parents[1] / "site"
ROUTES = {
    "main": ("main.html", "index.html"),
    "list": ("sub_user.html", "users/index.html"),
    "coupon": ("sub_coupon.html", "coupons/index.html"),
}


def build(output: Path, base_path: str, version: str) -> None:
    if output == SOURCE or SOURCE in output.parents:
        raise ValueError("Build output must be outside the site source directory.")

    shell = (SOURCE / ROUTES["main"][0]).read_text(encoding="utf-8")
    for section, screen in (("users", "list"), ("coupons", "coupon")):
        slot = f"<!-- rina:{section} -->"
        if shell.count(slot) != 1:
            raise ValueError(f"Expected one {slot} in the main page.")
        content = (SOURCE / ROUTES[screen][0]).read_text(encoding="utf-8").rstrip()
        shell = shell.replace(slot, content)

    # Keep all screens available for in-place navigation and swipe previews.
    base = escape(base_path.rstrip("/") + "/", quote=True)
    shell = shell.replace('<base id="rinaAppBase">', f'<base id="rinaAppBase" href="{base}">')
    shell = shell.replace("__RINA_RELEASE__", version)

    source_pages = [source for source, _ in ROUTES.values()]
    copytree(SOURCE, output, dirs_exist_ok=True, ignore=ignore_patterns(*source_pages))
    for screen, (_, route) in ROUTES.items():
        page = output / route
        page.parent.mkdir(parents=True, exist_ok=True)
        page.write_text(shell.replace("__RINA_SCREEN__", screen), encoding="utf-8")
    (output / "release.json").write_text(json.dumps({"version": version}), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--base-path", default=os.environ.get("PAGES_BASE_PATH", ""))
    parser.add_argument("--version", default=os.environ.get("GITHUB_SHA", "__RINA_RELEASE__"))
    args = parser.parse_args()
    build(args.output.resolve(), args.base_path, args.version)
