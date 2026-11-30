#!/usr/bin/env python3
"""Converte a planilha original (.xls) em data/almanak.json.

Uso:
    python3 scripts/import_xls.py caminho/para/Planilhas_com_anuncios.xls

Mantém os textos exatamente como foram digitados (apenas remove espaços
e quebras de linha nas pontas). Toda normalização acontece depois, no
servidor, para que a transcrição original fique sempre preservada.
"""
import json
import sys
from pathlib import Path

import xlrd  # pip install xlrd

EMPTY = {"", "******", "*******", "*****"}


def clean(v):
    if isinstance(v, float):
        return str(int(v)) if v == int(v) else str(v)
    return " ".join(str(v).replace("\r", "\n").split()) if v is not None else ""


def main(src, dst):
    book = xlrd.open_workbook(src)
    out = []
    for sheet in book.sheets():
        title = clean(sheet.row_values(0)[1]) if sheet.ncols > 1 else sheet.name
        header = [clean(h).lower() for h in sheet.row_values(1)]
        col = {name: header.index(name) for name in header if name}
        for r in range(2, sheet.nrows):
            v = sheet.row_values(r)
            get = lambda name: clean(v[col[name]]) if name in col and col[name] < len(v) else ""
            ano = get("ano")
            nome, endereco = get("nome"), get("endereço")
            if nome in EMPTY and endereco in EMPTY:
                continue  # linha vazia ou "sem registro neste ano"
            out.append({
                "id": f"{sheet.name}:{r + 1}",
                "categoria": sheet.name.strip(),
                "titulo": title,
                "linha": r + 1,
                "ano": int(float(ano)) if ano.replace(".", "", 1).isdigit() else None,
                "nome": nome,
                "endereco": endereco,
                "anuncio": "" if get("anúncio") in EMPTY else get("anúncio"),
                "referencia": "" if get("referência") in EMPTY else get("referência"),
                "observacoes": get("observações"),
            })
    Path(dst).write_text(json.dumps(out, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"{len(out)} registros gravados em {dst}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else str(Path(__file__).parent.parent / "data" / "almanak.json"))
