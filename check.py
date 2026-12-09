#!/usr/bin/env python3
"""Validate everything in content/. Run before every commit: python3 check.py"""
import json
import re
import sys
from pathlib import Path

CONTENT = Path(__file__).resolve().parent / "content"
ID = re.compile(r"^[a-z0-9][a-z0-9-]*$")  # ids end up in URLs and file paths


def nonempty_str(v):
    return isinstance(v, str) and v.strip() != ""


def check_set(path, errors):
    rel = path.relative_to(CONTENT.parent)
    if not path.exists():
        errors.append(f"{rel}: listed in content/index.json but the file doesn't exist")
        return
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        errors.append(f"{rel}: invalid JSON ({e})")
        return
    if not isinstance(data, dict):
        errors.append(f"{rel}: must be an object with 'cards' (and optionally 'quiz')")
        return

    cards = data.get("cards")
    if not isinstance(cards, list) or not cards:
        errors.append(f"{rel}: 'cards' must be a non-empty list")
        cards = []
    seen = set()
    for n, c in enumerate(cards, 1):
        if not (isinstance(c, dict) and nonempty_str(c.get("q")) and nonempty_str(c.get("a"))):
            errors.append(f"{rel}: card {n} needs non-empty 'q' and 'a' strings")
            continue
        if c["q"] in seen:  # progress is keyed by question text
            errors.append(f"{rel}: card {n} repeats the question {c['q']!r}")
        seen.add(c["q"])

    quiz = data.get("quiz", [])
    if not isinstance(quiz, list):
        errors.append(f"{rel}: 'quiz' must be a list")
        quiz = []
    for n, q in enumerate(quiz, 1):
        where = f"{rel}: quiz question {n}"
        if not isinstance(q, dict) or not nonempty_str(q.get("q")):
            errors.append(f"{where} needs a non-empty 'q'")
            continue
        choices = q.get("choices")
        if not (isinstance(choices, list) and 2 <= len(choices) <= 8 and all(nonempty_str(c) for c in choices)):
            errors.append(f"{where}: 'choices' must be 2 to 8 non-empty strings")
            continue
        ans = q.get("answer")
        if type(ans) is not int or not 0 <= ans < len(choices):
            errors.append(f"{where}: 'answer' must be an index from 0 to {len(choices) - 1}")
        if "why" in q and not isinstance(q["why"], str):
            errors.append(f"{where}: 'why' must be a string")


def check(errors):
    try:
        manifest = json.loads((CONTENT / "index.json").read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        errors.append(f"content/index.json: {e}")
        return 0
    if not isinstance(manifest, list):
        errors.append("content/index.json: must be a list of subjects")
        return 0

    listed, subject_ids = set(), set()
    for s in manifest:
        if not isinstance(s, dict):
            errors.append("content/index.json: every subject must be an object")
            continue
        sid = s.get("id")
        if not (isinstance(sid, str) and ID.match(sid)):
            errors.append(f"content/index.json: subject id {sid!r} must be lowercase letters, digits and dashes")
            continue
        if sid in subject_ids:
            errors.append(f"content/index.json: subject {sid!r} is listed twice")
        subject_ids.add(sid)
        if not nonempty_str(s.get("name")):
            errors.append(f"content/index.json: subject {sid!r} needs a 'name'")
        sets = s.get("sets")
        if not isinstance(sets, list) or not sets:
            errors.append(f"content/index.json: subject {sid!r} needs a non-empty 'sets' list")
            continue
        for t in sets:
            tid = t.get("id") if isinstance(t, dict) else None
            if not (isinstance(tid, str) and ID.match(tid)):
                errors.append(f"content/index.json: set id {tid!r} in {sid!r} must be lowercase letters, digits and dashes")
                continue
            if not nonempty_str(t.get("title")):
                errors.append(f"content/index.json: set {sid}/{tid} needs a 'title'")
            path = CONTENT / sid / f"{tid}.json"
            if path in listed:
                errors.append(f"content/index.json: set {sid}/{tid} is listed twice")
            listed.add(path)
            check_set(path, errors)

    for p in sorted(CONTENT.glob("*/*.json")):
        if p not in listed:
            errors.append(f"{p.relative_to(CONTENT.parent)}: not listed in content/index.json, so nobody can open it")
    for p in sorted(CONTENT.glob("*/*.md")):
        if p.with_suffix(".json") not in listed:
            errors.append(f"{p.relative_to(CONTENT.parent)}: notes with no matching set")
    return len(listed)


if __name__ == "__main__":
    errors = []
    count = check(errors)
    if errors:
        print("\n".join(f"✗ {e}" for e in errors))
        sys.exit(1)
    print(f"✓ content OK ({count} sets)")
