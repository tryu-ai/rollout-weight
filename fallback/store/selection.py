"""Title-only mini study. Run locally on a hash-checked original dataset."""

import hashlib
import json
from pathlib import Path
import re
import sys
import unicodedata

DIGESTS = {
    "examples": "4a735b693b4a424a6fc67f5be6e4c811495c488bbf66d02a602d308b2744263a",
    "products": "25124442d064d64b26f74082d6fa09438d679efc0c183cf28d19064a2b65a265",
}

TOPICS = {
    "us": r"\b(t[\s-]?shirts?|shirts?|sweaters?|jeans|pants|jackets?|pajamas?|blouses?|shorts|sweatshirts?|dresses|dress|towels?|sheets?|cushions?|pillows?|blankets?|curtains?|socks?|scarves|skirt|shoes?|sneakers?|slippers?|boots?|sandals?|hoodies?)\b",
    "es": r"\b(camisetas?|camisas?|jersey|tejanos|chaquetas?|pijamas?|blusas?|pantalones|pantalón|vestidos?|sudaderas?|toallas?|sábanas?|cojines?|almohadas?|mantas?|cortinas?|calcetines|bufandas?|faldas?|zapatos?|zapatillas?|botas?|sandalias?)\b",
    "jp": r"(シャツ|ブラウス|パーカー|セーター|ジャケット|ズボン|スカート|ソックス|タオル|シーツ|クッション|まくら|枕|毛布|ブランケット|カーテン|靴|スニーカー|スリッパ|サンダル|ブーツ|スウェット|パジャマ|パンツ|ワンピース|靴下|ジーンズ)",
}
SIZE = 96
LANGS = ("us", "es", "jp")
EXCLUDE = re.compile(
    r"https?[:/]|www\.|[@<>]|\d{8}|\b(weapon|ammo|knife|gun|blade|tactical|alcohol|army|tobacco|dildo|condom|cannabis|pistol|bullet|military|rifle|medical|vape|cigarette|sexy|se[x]|erotic|adult|ammunition|drug|combat|holster|airsoft|pistola|arma|militar|erótico|cuchillo)\w*|薬|武器|銃|護身|サバゲ|護衛|ミリタリ|セクシー|ナイフ|アダルト|エロ|弾丸",
    re.IGNORECASE,
)


def clean(s):
    return " ".join(unicodedata.normalize("NFKC", s).split())


def digest(s):
    return hashlib.sha256(("shelf/2026/v1/" + s).encode("utf-8")).hexdigest()


def select(root: Path):
    import duckdb

    con = duckdb.connect(config={"threads": 2, "memory_limit": "1400MB"})
    for tag, expected in DIGESTS.items():
        p = root / f"shopping_queries_dataset_{tag}.parquet"
        with p.open("rb") as h:
            if hashlib.file_digest(h, "sha256").hexdigest() != expected:
                raise ValueError(f"Unexpected hash for {tag}")
        con.read_parquet(str(p)).create_view(tag)
    topics = {k: re.compile(r, re.I) for k, r in TOPICS.items()}
    data = {lang: {} for lang in LANGS}
    result = con.execute("""
        SELECT e.example_id, e.query, e.product_locale, p.product_title, e.esci_label
          FROM examples e JOIN products p USING(product_id,product_locale)
         WHERE e.split='test' AND e.large_version=1
           AND e.query IS NOT NULL AND p.product_title IS NOT NULL
    """)
    while batch := result.fetchmany(10000):
        for ref, query, lang, title, label in batch:
            if lang not in topics:
                continue
            q = clean(query)
            if not 2 <= len(q) <= 80 or not topics[lang].search(q):
                continue
            t = clean(title)
            if not 3 <= len(t) <= 260 or not topics[lang].search(t):
                continue
            if EXCLUDE.search(q + " " + t):
                continue
            key = q.casefold()
            rec = dict(query=q, title=t, label=label, ref=str(ref))
            data[lang].setdefault(key, []).append(rec)
    con.close()
    selected = []
    for lang in LANGS:
        pairs = data[lang]
        ordered = sorted(pairs, key=lambda k: digest(lang + "/" + k))
        print(lang, len(ordered), "eligible distinct queries")
        if len(ordered) < SIZE:
            raise ValueError(f"Insufficient queries for {lang}")
        for i, k in enumerate(ordered[:SIZE]):
            row = min(pairs[k], key=lambda t: digest(lang + "/row/" + t["ref"]))
            assert row["label"] in ["E", "S", "C", "I"]
            selected.append(dict(id=f"{lang}-{i + 1:03}", lang=lang, **row))
    return selected


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("python selection.py INPUT_FOLDER PRIVATE_OUTPUT")
    selected = select(Path(sys.argv[1]))
    with Path(sys.argv[2]).open("x", encoding="utf-8") as out:
        for x in selected:
            print(json.dumps(x, ensure_ascii=False, separators=(",", ":")), file=out)
