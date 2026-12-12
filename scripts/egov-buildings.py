import csv
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

SOURCE = Path(sys.argv[1])
OUT = Path(sys.argv[2])
KEY = os.environ.get("EGOV_API_KEY", "")
URL = "https://data.egov.kz/api/v4/s_buildings/data"
BATCH = 50
PAUSE = 1.6
FIELDS = [
    "rca", "id", "number", "full_path_rus", "full_path_kaz", "s_geonim_id", "s_ats_id",
    "s_ground_id", "post_index", "cadastre_number", "actual", "modified", "parent_id",
]

if not KEY:
    sys.exit("Не задан EGOV_API_KEY")

OUT.mkdir(parents=True, exist_ok=True)
pairs_path = OUT / "osi_rca.csv"
buildings_path = OUT / "egov_buildings.csv"
missing_path = OUT / "egov_missing.txt"

text = SOURCE.read_bytes().decode("utf-8-sig", errors="replace")
dialect = csv.Sniffer().sniff(text.splitlines()[0], delimiters="\t;,")
rows = list(csv.reader(text.splitlines(), dialect))
pairs = []
for row in rows[1:]:
    if not row or not row[0].strip().isdigit():
        continue
    bin_ = row[0].strip().zfill(12)
    for code in row[1:]:
        code = code.strip()
        if code.isdigit():
            pairs.append((bin_, code.zfill(16)))

with pairs_path.open("w", encoding="utf-8", newline="") as file:
    writer = csv.writer(file)
    writer.writerow(["bin", "rca"])
    writer.writerows(pairs)

codes = sorted({code for _, code in pairs})
done = set()
if buildings_path.exists():
    with buildings_path.open(encoding="utf-8") as file:
        done |= {row["rca"] for row in csv.DictReader(file)}
if missing_path.exists():
    done |= set(missing_path.read_text(encoding="utf-8").split())
todo = [code for code in codes if code not in done]
print(f"Пар БИН-RCA: {len(pairs)}, уникальных RCA: {len(codes)}, осталось запросить: {len(todo)}")


def fetch(batch):
    source = {"from": 0, "size": BATCH, "query": {"terms": {"rca": batch}}}
    query = urllib.parse.urlencode({"apiKey": KEY, "source": json.dumps(source)})
    for attempt in range(1, 6):
        try:
            with urllib.request.urlopen(f"{URL}?{query}", timeout=60) as response:
                return json.loads(response.read().decode("utf-8"))
        except Exception as error:
            print(f"  ошибка ({attempt}): {error}")
            time.sleep(10 * attempt)
    raise RuntimeError("API не отвечает")


new_file = not buildings_path.exists()
with buildings_path.open("a", encoding="utf-8", newline="") as bfile, \
        missing_path.open("a", encoding="utf-8") as mfile:
    writer = csv.DictWriter(bfile, fieldnames=FIELDS, extrasaction="ignore")
    if new_file:
        writer.writeheader()
    for start in range(0, len(todo), BATCH):
        batch = todo[start:start + BATCH]
        items = fetch(batch) or []
        found = set()
        for item in items:
            if item.get("rca") in batch and item.get("rca") not in found:
                writer.writerow({key: item.get(key, "") for key in FIELDS})
                found.add(item["rca"])
        for code in batch:
            if code not in found:
                mfile.write(code + "\n")
        bfile.flush()
        mfile.flush()
        print(f"{start + len(batch)}/{len(todo)}: найдено {len(found)}")
        time.sleep(PAUSE)

print("Готово")