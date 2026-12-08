"""Builds frontend/src/locales/es-419.json from es.json.

LatAm Spanish = European Spanish UI text with LatAm vocabulary, plus the
official LatAm nature and type names from src-tauri/data/names_es419.json.
Rerun after editing es.json:  python scripts/build-es419-locale.py
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ES = ROOT / "frontend/src/locales/es.json"
OUT = ROOT / "frontend/src/locales/es-419.json"
NAMES = ROOT / "src-tauri/data/names_es419.json"

# Spain → LatAm wording. Whole words only.
WORDS = {
    "Añadir": "Agregar", "añadir": "agregar", "Añade": "Agrega", "añade": "agrega",
    "Añadido": "Agregado", "añadido": "agregado", "Añadidos": "Agregados", "añadidos": "agregados",
    "Pulsa": "Presiona", "pulsa": "presiona", "vídeo": "video", "vídeos": "videos",
    "Vídeo": "Video", "Vídeos": "Videos", "ordenador": "computador",
}
PATTERN = re.compile(r"\b(" + "|".join(map(re.escape, WORDS)) + r")\b")


def adapt(value):
    if isinstance(value, dict):
        return {k: adapt(v) for k, v in value.items()}
    if isinstance(value, str):
        return PATTERN.sub(lambda m: WORDS[m.group(1)], value)
    return value


def key(name):
    return re.sub(r"[^a-z0-9]", "", name.lower())


def main():
    data = adapt(json.loads(ES.read_text(encoding="utf-8")))
    names = json.loads(NAMES.read_text(encoding="utf-8"))
    for section, latam in (("natures", names.get("natures", {})), ("types", names.get("types", {}))):
        for english in list(data.get(section, {})):
            if key(english) in latam:
                data[section][english] = latam[key(english)]
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {OUT.name}")


if __name__ == "__main__":
    main()
