"""Does brightness tell mined ground from dry farms? Share of each picture brighter than a mark, forest evened first."""
import glob
import json
import sys

sys.path.insert(0, "spike")
import thennow_four as four

for a in json.load(open(f"{four.OUT}/areas.json", encoding="utf8")):
    print(a["n"], a["district"], "| class map said", a["then"], a["now"])
    for mark in (100, 120, 140):
        row = []
        for e in four.ORDER:
            if glob.glob(f"{four.OUT}/{a['n']}-{e}.json"):
                v, _ = four.load(a["n"], e)
                row.append(f"{(v[..., 0] > mark).mean():6.1%}")
        print("   red over", mark, *row)
