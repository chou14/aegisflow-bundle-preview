#!/usr/bin/env python3
"""PDF text extraction using pdfplumber — far more reliable than pdftotext for complex PDFs."""
import sys
import json

def extract(pdf_path):
    import pdfplumber
    texts = []
    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages):
            text = page.extract_text() or ''
            if text.strip():
                texts.append(text)
    return '\n\n'.join(texts)

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Usage: pdf-extract.py <pdf_path>"}))
        sys.exit(1)
    try:
        text = extract(sys.argv[1])
        print(json.dumps({"text": text, "length": len(text), "mode": "pdfplumber"}))
    except Exception as e:
        print(json.dumps({"error": str(e), "mode": "pdfplumber_error"}))
        sys.exit(1)
