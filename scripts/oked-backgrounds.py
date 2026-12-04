import csv
import json
import sys
import time
from io import BytesIO
from pathlib import Path

from google import genai
from google.genai import types
from PIL import Image

PROJECT = "eknot-bindex-dias"
LOCATION = "global"
IMAGE_MODEL = "gemini-2.5-flash-image"
TEXT_MODEL = "gemini-2.5-flash-image"

BASE_DIR = Path(r"C:\Users\Dias\Desktop\oked-bg")
CSV_PATH = BASE_DIR / "oked.csv"
SCENES_PATH = BASE_DIR / "scenes.json"
OUT_DIR = BASE_DIR / "images"

STYLE = (
    "Realistic editorial photograph that clearly shows this type of business activity: «{scene}». "
    "The main subject is placed in the right third of the frame, "
    "the left part of the frame is calm and uncluttered. "
    "Muted natural colors, soft daylight, shallow depth of field. "
    "No text, no letters, no numbers, no signs, no logos, no watermarks, "
    "plain unbranded packaging and products, no license plates, no printed labels. "
    "No visible faces: people only from behind, from a distance or cropped by the frame."
)

SCENE_REQUEST = (
    "Опиши одной фразой на английском языке, до 25 слов, реалистичную фотосцену, "
    "которая сразу ассоциируется с видом деятельности: «{name}». "
    "Без текста и надписей, без лиц крупным планом. Ответь только этой фразой."
)

client = genai.Client(
    vertexai=True,
    project=PROJECT,
    location=LOCATION,
    http_options=types.HttpOptions(timeout=120000),
)


def with_retry(action, attempts=6):
    for attempt in range(1, attempts + 1):
        try:
            return action()
        except Exception as error:
            message = str(error)
            transient = ("429", "RESOURCE_EXHAUSTED", "500", "502", "503", "504", "UNAVAILABLE", "DEADLINE", "INTERNAL", "timed out", "Timeout", "Connection", "RemoteProtocol")
            if attempt < attempts and any(mark in message for mark in transient):
                time.sleep(20 * attempt)
                continue
            raise


def scene_for(name):
    response = client.models.generate_content(
        model=TEXT_MODEL,
        contents=SCENE_REQUEST.format(name=name),
        config=types.GenerateContentConfig(response_modalities=["TEXT"]),
    )
    return (response.text or "").strip().strip('"')


def image_for(scene):
    response = client.models.generate_content(
        model=IMAGE_MODEL,
        contents=STYLE.format(scene=scene),
        config=types.GenerateContentConfig(
            response_modalities=["IMAGE"],
            image_config=types.ImageConfig(aspect_ratio="16:9"),
        ),
    )
    candidate = response.candidates[0] if response.candidates else None
    parts = candidate.content.parts if candidate and candidate.content else []
    images = [part.inline_data.data for part in parts or [] if part.inline_data]
    return images[0] if images else None


def main():
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else None
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    with CSV_PATH.open(encoding="utf-8") as file:
        rows = list(csv.DictReader(file))
    if limit:
        rows = rows[:limit]

    scenes = json.loads(SCENES_PATH.read_text(encoding="utf-8")) if SCENES_PATH.exists() else {}
    made = 0

    for index, row in enumerate(rows, start=1):
        code = row["oked_code"]
        name = row["name"] or ""
        target = OUT_DIR / f"{code}.jpg"
        if target.exists():
            continue

        scene = scenes.get(code) or name

        try:
            data = with_retry(lambda: image_for(scene))
        except Exception as error:
            print(f"{index} {code} — ошибка, {name}: {str(error)[:200]}")
            continue
        if not data:
            print(f"{index} {code} — не сгенерировано, {name}")
            continue

        Image.open(BytesIO(data)).convert("RGB").save(target, "JPEG", quality=85)
        made += 1
        print(f"{index} {code} — готово, {name}")
        time.sleep(1)

    print(f"Сгенерировано: {made}")


if __name__ == "__main__":
    main()