import sys
from pathlib import Path

import numpy as np
from PIL import Image

IMAGES = Path(r"C:\Users\Dias\Desktop\oked-bg\images")
TOP = int(sys.argv[1]) if len(sys.argv) > 1 else 60

results = []
for file in sorted(IMAGES.glob("*.jpg")):
    gray = np.asarray(Image.open(file).convert("L"), dtype=np.float32)
    width = gray.shape[1]
    left, right = int(width * 0.35), int(width * 0.65)
    diff = np.abs(gray[:, left + 1 : right + 1] - gray[:, left:right])
    column = np.median(diff, axis=0)
    best = int(column.argmax())
    results.append((float(column[best]), file.stem, left + best))

results.sort(reverse=True)
for score, code, x in results[:TOP]:
    print(f"{code}  {score:6.1f}  x={x}")