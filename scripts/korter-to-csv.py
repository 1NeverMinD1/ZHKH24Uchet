import csv
import json
import sys
from pathlib import Path

import openpyxl

OUT = Path(sys.argv[1])
FILES = sys.argv[2:]

COLUMNS = {
    "korter_id": "ID ЖК",
    "name": "Название",
    "address": "Адрес",
    "city": "Город",
    "district": "Район",
    "developer": "Застройщик",
    "status": "Статус",
    "completion_text": "Срок сдачи",
    "apartments": "Количество квартир (по Korter)",
    "price_m2_from": "Цена м² от, ₸",
    "price_from": "Цена квартиры от, ₸",
    "latitude": "Широта",
    "longitude": "Долгота",
    "url": "Источник",
    "collected_at": "Дата сбора",
    "sales_status": "Статус продаж",
    "progress_updated_at": "Обновление хода строительства",
    "housing_class": "Характеристика: Класс",
    "houses_count": "Характеристика: Количество домов",
    "floors": "Характеристика: Этажность",
    "technology": "Характеристика: Технология строительства",
    "sections": "Характеристика: Количество секций",
    "elevator": "Характеристика: Наличие лифта",
    "heating": "Характеристика: Отопление",
    "parking": "Характеристика: Паркинг",
    "walls": "Характеристика: Стены",
    "facade": "Характеристика: Фасад",
    "insulation": "Характеристика: Утепление",
    "finishing": "Характеристика: Отделка квартир",
    "ceiling_height": "Характеристика: Высота потолков",
    "windows": "Характеристика: Окна",
    "flat_area": "Характеристика: Площадь квартир",
    "seismic": "Характеристика: Сейсмостойкость",
}

HOUSE_COLUMNS = {
    "name": "Название",
    "queue": "Очередь",
    "address": "Адрес",
    "floors": "Этажность",
    "year": "Год сдачи",
    "quarter": "Квартал сдачи",
}


def text(value):
    if value is None:
        return ""
    return " ".join(str(value).split())


OUT.mkdir(parents=True, exist_ok=True)
complexes = 0
houses = 0

with (OUT / "korter_complexes.csv").open("w", encoding="utf-8", newline="") as cfile, \
        (OUT / "korter_houses.csv").open("w", encoding="utf-8", newline="") as hfile:
    cwriter = csv.writer(cfile)
    hwriter = csv.writer(hfile)
    cwriter.writerow(list(COLUMNS))
    hwriter.writerow(["korter_id", *HOUSE_COLUMNS])

    for path in FILES:
        sheet = openpyxl.load_workbook(path, read_only=True).worksheets[0]
        rows = sheet.iter_rows(values_only=True)
        header = [text(cell) for cell in next(rows)]
        index = {name: i for i, name in enumerate(header)}
        houses_at = index.get("Дома проекта")

        for row in rows:
            get = lambda name: text(row[index[name]]) if name in index and index[name] < len(row) else ""
            korter_id = get("ID ЖК")
            if not korter_id:
                continue
            cwriter.writerow([get(source) for source in COLUMNS.values()])
            complexes += 1

            raw = row[houses_at] if houses_at is not None and houses_at < len(row) else None
            try:
                items = json.loads(raw) if raw else []
            except ValueError:
                items = []
            for item in items:
                hwriter.writerow([korter_id, *[text(item.get(key)) for key in HOUSE_COLUMNS.values()]])
                houses += 1

print(f"ЖК: {complexes}, домов: {houses}")