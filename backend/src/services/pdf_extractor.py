#!/usr/bin/env python3
"""
pdf_extractor.py — Extraction de texte depuis un PDF ou image
=============================================================
Usage :
  python3 pdf_extractor.py <file_path>

Sortie JSON :
  { "text": "...", "pages": 3, "method": "pdfplumber|ocr|raw" }
"""
import sys
import json
import os

def extract_from_pdf(path: str) -> dict:
    try:
        import pdfplumber
        text_parts = []
        with pdfplumber.open(path) as pdf:
            num_pages = len(pdf.pages)
            for page in pdf.pages:
                t = page.extract_text()
                if t:
                    text_parts.append(t.strip())
        full_text = "\n\n".join(text_parts)
        if len(full_text.strip()) > 50:
            return { "text": full_text, "pages": num_pages, "method": "pdfplumber" }
    except Exception as e:
        pass

    # Fallback: pdftotext (poppler)
    try:
        import subprocess
        result = subprocess.run(
            ["pdftotext", "-layout", path, "-"],
            capture_output=True, text=True, timeout=30
        )
        if result.returncode == 0 and len(result.stdout.strip()) > 50:
            return { "text": result.stdout, "pages": 0, "method": "pdftotext" }
    except Exception:
        pass

    return { "text": "", "pages": 0, "method": "failed",
             "error": "Impossible d'extraire le texte du PDF" }


def extract_from_image(path: str) -> dict:
    """Extraction OCR basique via tesseract si disponible."""
    try:
        import subprocess
        result = subprocess.run(
            ["tesseract", path, "stdout", "-l", "fra+eng", "--psm", "3"],
            capture_output=True, text=True, timeout=60
        )
        if result.returncode == 0:
            return { "text": result.stdout, "pages": 1, "method": "ocr_tesseract" }
    except Exception:
        pass
    return { "text": "", "pages": 1, "method": "failed",
             "error": "OCR non disponible pour les images" }


def extract_text(path: str) -> dict:
    if not os.path.exists(path):
        return { "text": "", "pages": 0, "method": "failed",
                 "error": f"Fichier introuvable : {path}" }

    ext = os.path.splitext(path)[1].lower()
    if ext == ".pdf":
        return extract_from_pdf(path)
    elif ext in (".txt", ".md"):
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            content = f.read()
        return { "text": content, "pages": 1, "method": "raw" }
    elif ext in (".png", ".jpg", ".jpeg", ".tif", ".tiff"):
        return extract_from_image(path)
    else:
        return { "text": "", "pages": 0, "method": "unsupported",
                 "error": f"Format non supporté : {ext}" }


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({ "error": "Usage: pdf_extractor.py <file_path>" }))
        sys.exit(1)
    result = extract_text(sys.argv[1])
    print(json.dumps(result, ensure_ascii=False))
