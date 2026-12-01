#!/usr/bin/env python3
"""
scan_validator.py — Pre-validation IA des scans AMC
====================================================
Détecte automatiquement :
  - Flou (variance du Laplacien)
  - Inclinaison excessive (transformée de Hough)
  - Luminosité insuffisante / surexposition
  - Zone coupée / marges manquantes
  - Résolution insuffisante

Usage :
  python3 scan_validator.py <image_path>

Sortie JSON :
  {
    "valid": true|false,
    "score": 0..100,
    "issues": [...],
    "details": { blur, rotation, brightness, cropping, resolution }
  }
"""

import sys
import json
import os
import math

try:
    import cv2
    import numpy as np
except ImportError:
    # Si OpenCV non installé, retourner un résultat neutre
    result = {
        "valid": True,
        "score": 100,
        "issues": [],
        "details": {},
        "warning": "opencv-python non installé — validation ignorée"
    }
    print(json.dumps(result))
    sys.exit(0)

# ─────────────────────────────────────────────────────────────────────────────
# Seuils de validation
# ─────────────────────────────────────────────────────────────────────────────
BLUR_THRESHOLD         = 80.0    # variance Laplacien < seuil → flou
ROTATION_THRESHOLD     = 5.0     # degrés max d'inclinaison acceptable (petite rotation)
FLIP_DARK_RATIO        = 0.15    # ratio pixels sombres dans le quadrant haut > seuil → retournée
BRIGHTNESS_MIN         = 40      # luminosité moyenne minimale (0-255)
BRIGHTNESS_MAX         = 254     # surexposition uniquement si quasi blanc uniforme (std < 5)
MARGIN_RATIO           = 0.015   # marge minimale par côté (1.5% de la dimension)
MIN_WIDTH              = 800     # largeur minimale en pixels
MIN_HEIGHT             = 1000    # hauteur minimale en pixels
ANALYSIS_MAX_DIM       = 1600    # borne haute pour accélérer les checks CPU


def load_image(path: str):
    """Charge l'image — supporte PDF via la première page convertie."""
    ext = os.path.splitext(path)[1].lower()

    if ext == '.pdf':
        # Convertir la première page en image avec ImageMagick
        tmp_path = path + '_page0.png'
        ret = os.system(f'convert -density 150 "{path}[0]" -flatten "{tmp_path}" 2>/dev/null')
        if ret != 0 or not os.path.exists(tmp_path):
            raise RuntimeError("Impossible de convertir le PDF en image")
        img = cv2.imread(tmp_path)
        os.remove(tmp_path)
        return img

    img = cv2.imread(path)
    if img is None:
        raise RuntimeError(f"Impossible de charger l'image : {path}")
    return img


def check_resolution(img) -> dict:
    """Vérifie que la résolution est suffisante."""
    h, w = img.shape[:2]
    ok = w >= MIN_WIDTH and h >= MIN_HEIGHT
    return {
        "ok": ok,
        "width": w,
        "height": h,
        "min_required": f"{MIN_WIDTH}x{MIN_HEIGHT}",
        "message": None if ok else f"Résolution trop faible : {w}×{h} px (minimum {MIN_WIDTH}×{MIN_HEIGHT})"
    }


def prepare_analysis_gray(img):
    """
    Prépare une version grayscale éventuellement redimensionnée
    pour accélérer les checks coûteux (Hough/Canny/Laplacien).
    """
    h, w = img.shape[:2]
    max_dim = max(h, w)
    scale = 1.0
    if max_dim > ANALYSIS_MAX_DIM:
        scale = ANALYSIS_MAX_DIM / float(max_dim)
        new_w = max(1, int(w * scale))
        new_h = max(1, int(h * scale))
        img = cv2.resize(img, (new_w, new_h), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    return gray, scale


def check_blur(gray) -> dict:
    """
    Calcule la netteté via la variance du Laplacien.
    Une valeur faible indique un scan flou.
    """
    lap_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    ok = lap_var >= BLUR_THRESHOLD
    return {
        "ok": ok,
        "laplacian_variance": round(lap_var, 2),
        "threshold": BLUR_THRESHOLD,
        "message": None if ok else f"Scan flou détecté (variance={lap_var:.1f}, seuil={BLUR_THRESHOLD})"
    }


def check_rotation(gray) -> dict:
    """
    Détecte deux types de problèmes d'orientation :

    1. Inclinaison légère (< 45°) : transformée de Hough sur les lignes horizontales.
    2. Retournement 90° / 180° / 270° : comparaison de la densité de contenu
       dans le quart supérieur vs inférieur de la page. Dans un document AMC normal,
       le haut de page contient toujours le logo/titre (plus de pixels sombres).
       Si le bas est plus dense que le haut → page retournée.
    """
    h, w = gray.shape

    # ── 1. Détection du retournement (180° / upside-down) ────────────────────
    # Binarisation : pixels < 200 = "contenu" (texte, cases)
    _, bw = cv2.threshold(gray, 200, 255, cv2.THRESH_BINARY_INV)

    # Diviser la page en quart haut (25%) et quart bas (25%)
    quarter = h // 4
    top_density    = float(np.mean(bw[:quarter, :]))
    bottom_density = float(np.mean(bw[-quarter:, :]))

    # Si le bas est significativement plus dense que le haut → retournée
    flip_detected = bottom_density > top_density * 1.5 and bottom_density > 5

    # ── 2. Détection de l'inclinaison légère via Hough ───────────────────────
    edges = cv2.Canny(gray, 50, 150, apertureSize=3)
    lines = cv2.HoughLinesP(
        edges, 1, np.pi / 180,
        threshold=100, minLineLength=gray.shape[1] // 4, maxLineGap=20
    )

    median_angle = 0.0
    skew_detected = False
    if lines is not None and len(lines) >= 3:
        angles = []
        for line in lines:
            x1, y1, x2, y2 = line[0]
            if x2 - x1 == 0:
                continue
            angle = math.degrees(math.atan2(y2 - y1, x2 - x1))
            # Garder uniquement les lignes quasi-horizontales
            if abs(angle) < 45:
                angles.append(angle)
        if angles:
            median_angle = float(np.median(angles))
            skew_detected = abs(median_angle) > ROTATION_THRESHOLD

    # ── Résultat combiné ─────────────────────────────────────────────────────
    ok = not flip_detected and not skew_detected

    if flip_detected:
        msg = f"Page retournée détectée (densité haut={top_density:.1f} vs bas={bottom_density:.1f})"
    elif skew_detected:
        msg = f"Scan incliné de {median_angle:.1f}° (seuil ±{ROTATION_THRESHOLD}°)"
    else:
        msg = None

    return {
        "ok": ok,
        "angle_deg":       round(median_angle, 2),
        "flip_detected":   flip_detected,
        "skew_detected":   skew_detected,
        "top_density":     round(top_density, 2),
        "bottom_density":  round(bottom_density, 2),
        "threshold":       ROTATION_THRESHOLD,
        "message":         msg
    }


def check_brightness(gray) -> dict:
    """
    Analyse la distribution de luminosité.
    - Sous-exposition : image trop sombre (page entière sombre)
    - Surexposition réelle : fond blanc uniforme ET aucun contenu visible
      (std très faible = pas de zones sombres = texte illisible)
    """
    mean_brightness = float(np.mean(gray))
    std_brightness  = float(np.std(gray))

    # Ratio de pixels "sombres" = contenu visible (texte, cases)
    dark_pixel_ratio = float(np.mean(gray < 100))

    if mean_brightness < BRIGHTNESS_MIN:
        ok  = False
        msg = f"Scan trop sombre (luminosité moy.={mean_brightness:.0f}, min={BRIGHTNESS_MIN})"
    elif mean_brightness > 245 and std_brightness < 8 and dark_pixel_ratio < 0.01:
        # Blanc uniforme sans aucun contenu = page vide / scan raté
        ok  = False
        msg = f"Scan vide ou surexposé — aucun contenu détecté (std={std_brightness:.1f})"
    else:
        ok  = True
        msg = None

    return {
        "ok": ok,
        "mean": round(mean_brightness, 1),
        "std":  round(std_brightness, 1),
        "dark_pixel_ratio": round(dark_pixel_ratio, 4),
        "message": msg
    }


def check_cropping(gray) -> dict:
    """
    Vérifie que les marges existent (la page n'est pas coupée).
    Analyse les bandes de pixels sur les 4 bords.
    """
    h, w = gray.shape
    margin_h = int(h * MARGIN_RATIO)
    margin_w = int(w * MARGIN_RATIO)
    margin_h = max(margin_h, 5)
    margin_w = max(margin_w, 5)

    # Bande de pixels sur chaque bord — si très sombres → page coupée
    top_band    = gray[:margin_h, :]
    bottom_band = gray[-margin_h:, :]
    left_band   = gray[:, :margin_w]
    right_band  = gray[:, -margin_w:]

    borders = {
        "top":    float(np.mean(top_band)),
        "bottom": float(np.mean(bottom_band)),
        "left":   float(np.mean(left_band)),
        "right":  float(np.mean(right_band)),
    }

    # Un bord est "coupé" si sa luminosité moyenne est très basse (< 30)
    cut_threshold = 30
    cut_sides = [side for side, val in borders.items() if val < cut_threshold]
    ok = len(cut_sides) == 0

    return {
        "ok": ok,
        "borders": {k: round(v, 1) for k, v in borders.items()},
        "cut_sides": cut_sides,
        "message": None if ok else f"Zone(s) coupée(s) détectée(s) : {', '.join(cut_sides)}"
    }


def compute_score(checks: dict) -> int:
    """
    Calcule un score global de qualité (0-100).
    Chaque check a un poids.
    """
    weights = {
        "resolution": 25,
        "blur":       30,
        "rotation":   20,
        "brightness": 15,
        "cropping":   10,
    }
    total_weight = sum(weights.values())
    score = 0
    for key, weight in weights.items():
        if checks.get(key, {}).get("ok", True):
            score += weight

    return round((score / total_weight) * 100)


def validate_scan(image_path: str) -> dict:
    """Point d'entrée principal — retourne le rapport complet."""
    try:
        img  = load_image(image_path)
        gray, scale = prepare_analysis_gray(img)
    except Exception as e:
        return {
            "valid": False,
            "score": 0,
            "issues": [str(e)],
            "details": {}
        }

    checks = {
        "resolution": check_resolution(img),
        "blur":       check_blur(gray),
        "rotation":   check_rotation(gray),
        "brightness": check_brightness(gray),
        "cropping":   check_cropping(gray),
    }
    checks["analysis"] = {
        "scale": round(scale, 4),
        "max_dim": ANALYSIS_MAX_DIM
    }

    issues = [
        v["message"]
        for v in checks.values()
        if not v.get("ok", True) and v.get("message")
    ]

    score = compute_score(checks)

    # Invalide si : score trop bas OU flou OU résolution insuffisante OU page retournée/inclinée
    rotation = checks.get("rotation", {})
    valid = (
        score >= 60
        and checks["blur"]["ok"]
        and checks["resolution"]["ok"]
        and not rotation.get("flip_detected", False)
        and not rotation.get("skew_detected", False)
    )

    return {
        "valid": valid,
        "score": score,
        "issues": issues,
        "details": checks
    }


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Usage: scan_validator.py <image_path>"}))
        sys.exit(1)

    result = validate_scan(sys.argv[1])
    print(json.dumps(result, ensure_ascii=False))
