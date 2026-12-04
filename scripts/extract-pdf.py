import json
import sys
from pathlib import Path


def extract_with_pymupdf(pdf_path: Path):
    import pymupdf

    pages = []
    with pymupdf.open(str(pdf_path)) as doc:
        for index, page in enumerate(doc, start=1):
            text = (page.get_text("text") or "").strip()
            if text:
                pages.append({"n": index, "text": text})
    return pages


def extract_with_pypdf(pdf_path: Path):
    from pypdf import PdfReader

    reader = PdfReader(str(pdf_path))
    pages = []
    for index, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if text:
            pages.append({"n": index, "text": text})
    return pages


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Uso: extract-pdf.py <ruta-al-pdf>"}))
        sys.exit(1)

    pdf_path = Path(sys.argv[1])
    if not pdf_path.is_file():
        print(json.dumps({"error": f"Archivo no encontrado: {pdf_path}"}))
        sys.exit(1)

    for extractor in (extract_with_pymupdf, extract_with_pypdf):
        try:
            pages = extractor(pdf_path)
            print(json.dumps({"pages": pages}, ensure_ascii=True))
            return
        except ImportError:
            continue

    print(
        json.dumps(
            {
                "error": "No se encontró pymupdf ni pypdf en Python. Instala uno con: pip install pypdf"
            },
            ensure_ascii=True,
        )
    )
    sys.exit(2)


if __name__ == "__main__":
    main()
