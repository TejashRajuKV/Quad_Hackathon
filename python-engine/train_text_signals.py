"""Train small, optional text signals and report deterministic held-out results."""
import argparse
import csv
import hashlib
import json
import math
import re
import zipfile
from collections import Counter
from itertools import groupby
from pathlib import Path


def words(text):
    cleaned = re.sub(r"https?://\S+|www\.\S+|[\w.+-]+@[\w.-]+\.\w+", " ", text[:30000], flags=re.I)
    return set(re.findall(r"\b[a-z]{3,24}\b", cleaned.lower(), flags=re.ASCII))


def rows(kind, source):
    if kind == "emscad":
        with source.open(encoding="utf-8-sig", newline="") as stream:
            for row in csv.DictReader(stream):
                yield int(row["fraudulent"]), row["description"], " ".join(
                    row.get(field) or "" for field in ("title", "description", "requirements", "benefits")
                )
    else:
        with zipfile.ZipFile(source) as archive:
            for line in archive.read("SMSSpamCollection").decode("utf-8").splitlines():
                label, separator, message = line.partition("\t")
                if separator and label in ("ham", "spam"):
                    yield int(label == "spam"), message, message


def metrics(entries, threshold):
    positives = sum(label for _, label in entries)
    predictions = [label for score, label in entries if score is not None and score >= threshold]
    correct = sum(predictions)
    return {"samples": len(entries), "positives": positives, "alerts": len(predictions),
            "precision": round(correct / len(predictions), 3) if predictions else None,
            "recall": round(correct / positives, 3) if positives else None}


def train(kind, source):
    splits = [[], [], []]
    counts = [Counter(), Counter()]
    totals = [0, 0]
    seen = set()
    minimum = 12 if kind == "emscad" else 3
    row_count = 0
    for row_count, (label, group, text) in enumerate(rows(kind, source), start=1):
        tokens = words(text)
        key = " ".join(sorted(words(group or text)))
        if not key or len(tokens) < minimum or key in seen:
            continue
        seen.add(key)
        bucket = int(hashlib.sha256(key.encode()).hexdigest()[:8], 16) % 10
        split = 0 if bucket < 7 else 1 if bucket < 9 else 2
        splits[split].append((tokens, label))
        if split == 0:
            counts[label].update(tokens)
            totals[label] += 1
    expected = 17880 if kind == "emscad" else 5574
    if row_count != expected:
        raise ValueError(f"Expected {expected} source rows, read {row_count}. Check the dataset file.")

    vocab = {word for word, n in (counts[0] + counts[1]).items() if n >= 5}
    weights = {
        word: round(math.log((counts[1][word] + 1) / (totals[1] + 2)) -
                    math.log((counts[0][word] + 1) / (totals[0] + 2)), 5)
        for word in sorted(vocab)
    }

    def scored(records):
        for tokens, label in records:
            values = [weights[word] for word in sorted(tokens & vocab)]
            yield (sum(values) / len(values) if len(values) >= minimum else None), label

    dev = list(scored(splits[1]))
    ordered = sorted((score, label) for score, label in dev if score is not None)
    alerts = correct = 0
    threshold = None
    for score, group in groupby(reversed(ordered), key=lambda row: row[0]):
        batch = [label for _, label in group]
        alerts += len(batch)
        correct += sum(batch)
        if alerts >= 10 and correct / alerts >= .70:
            threshold = score
    if threshold is None:
        raise ValueError("Dataset could not meet the validation alert/precision floor.")

    return {"version": 1, "kind": kind, "minimum": minimum, "threshold": threshold,
            "validation": metrics(dev, threshold),
            "heldOut": metrics(list(scored(splits[2])), threshold), "weights": weights}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kind", choices=["emscad", "sms"])
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    model = train(args.kind, args.source)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_suffix(".tmp")
    temporary.write_text(json.dumps(model, separators=(",", ":")), encoding="utf-8")
    temporary.replace(args.output)
    print(json.dumps({key: model[key] for key in ("validation", "heldOut")}))
