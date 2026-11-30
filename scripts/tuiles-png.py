"""Prépare les illustrations PNG des tuiles pour le jeu.

Lit les PNG d'origine (design/tiles/<dossier>/png/, 1024 px, intouchés), les renomme
selon l'id de tuile, les tourne si besoin pour retrouver l'orientation du SVG, retire
toute transparence, recentre au bord les routes et rivières qui sortent à côté du milieu
(pour qu'elles se raccordent aux tuiles voisines) et les enregistre en WebP 768 px dans
design/tiles/<dossier>/jeu/.
Usage : python3 scripts/tuiles-png.py
"""
import json
import os
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / "design" / "tiles"

# id de tuile → fichier PNG d'origine
BASE = {
    "abbaye_PPPP": "Meshy_AI_tile_abbey_isolated.png",
    "abbaye-route_PPRP": "Meshy_AI_tile_abbey_with_road.png",
    "ville-4-cotes-blason_VVVV": "Meshy_AI_tile_city_full_center_tower_shield.png",
    "ville-route-droite_VRPR": "Meshy_AI_tile_city_top_road_horizontal.png",
    "ville-1-cote_VPPP": "Meshy_AI_tile_city_corner_walls.png",
    "ville-traversante-blason_PVPV": "Meshy_AI_tile_city_crossing_shield.png",
    "ville-traversante_PVPV": "Meshy_AI_tile_city_crossing_plain.png",
    "2-villes-opposees_VPVP": "Meshy_AI_tile_city_two_edges_separated.png",
    "2-villes-en-angle_VPPV": "Meshy_AI_tile_city_two_corners_separated.png",
    "ville-route-courbe-droite_VRRP": "Meshy_AI_tile_city_road_barn_bottomright.png",
    "ville-route-courbe-gauche_VPRR": "Meshy_AI_tile_city_road_barn_bottomleft.png",
    "ville-carrefour-3-routes_VRRR": "Meshy_AI_tile_city_village_crossroad.png",
    "ville-angle-blason_VVPP": "Meshy_AI_tile_wall_diagonal_shield.png",
    "ville-angle_VVPP": "Meshy_AI_tile_wall_diagonal_plain.png",
    "ville-angle-route-blason_VRRV": "Meshy_AI_tile_wall_road_house_shield.png",
    "ville-angle-route_VRRV": "Meshy_AI_tile_wall_road_plain.png",
    "ville-3-cotes-blason_VVPV": "Meshy_AI_tile_city_curved_wall_shield.png",
    "ville-3-cotes_VVPV": "Meshy_AI_tile_city_curved_wall_closed.png",
    "ville-3-cotes-route-blason_VVRV": "Meshy_AI_tile_city_large_square_shield.png",
    "ville-3-cotes-route_VVRV": "Meshy_AI_tile1_city_sunburst.png",
    "route-droite_RPRP": "Meshy_AI_tile2_road_sunburst.png",
    "route-courbe_PPRR": "Meshy_AI_tile3_curve_sunburst.png",
    "carrefour-3-routes_PRRR": "Meshy_AI_tile4_village_t_sunburst.png",
    "carrefour-4-routes_RRRR": "Meshy_AI_tile5_village_4way_sunburst.png",
}

# Rivière. Valeur : fichier, ou (fichier, quarts de tour horaires à appliquer).
RIVIERE = {
    "riviere-source_RRAP": "Meshy_AI_tile_river_bridge_waterfall_road.png",
    "riviere-ville-pont_VARA": "Meshy_AI_tile_city_gate_river_bridge_road.png",
    "riviere-2-villes_VAVA": "Meshy_AI_tile_river_separating_two_cities.png",
    "riviere-droite_APAP": "Meshy_AI_tile_river_s_curve_meander.png",
    "riviere-ville-angle_VVAA": "Meshy_AI_tile_river_along_large_city.png",
    "riviere-courbe_APPA": "Meshy_AI_tile_river_bend_cottage_bottomright.png",
    "riviere-abbaye-pont_PARA": "Meshy_AI_tile_abbey_river_bridge.png",
    "riviere-route-courbe_RAAR": "Meshy_AI_tile_road_curve_river_island.png",
    "riviere-pont_ARAR": "Meshy_AI_tile_river_stone_bridge_village.png",
    "riviere-lac_APPP": "Meshy_AI_tile_abbey_lake_river_source.png",
    "riviere-droite-grange_APAP": "Meshy_AI_tile_river_vertical_barn_topright.png",
}

# Le prieur : tuiles du jeu de base avec un jardin. Un fichier peut venir d'un autre dossier.
ABBE = {
    "ville-1-cote-jardin_VPPP": "ville-1-cote-jardin_VPPP.webp",
    "2-villes-opposees-jardin_VPVP": "2-villes-opposees-jardin_VPVP.webp",
    "2-villes-en-angle-jardin_VPPV": "2-villes-en-angle-jardin_VPPV.webp",
    "ville-angle-blason-jardin_VVPP": "ville-angle-blason-jardin_VVPP.webp",
    "ville-angle-jardin_VVPP": "ville-angle-jardin_VVPP.webp",
    "ville-3-cotes-jardin_VVPV": "ville-3-cotes-jardin_VVPV.webp",
    "route-droite-jardin_RPRP": "route-droite-jardin_RPRP.webp",
    "route-courbe-jardin_PPRR": "route-courbe-jardin_PPRR.webp",
    "villes-4-cotes-jardin_VVVV": "villes-4-cotes-jardin_VVVV.webp",
    "auberge-route-droite-jardin_PRPR": "auberge-route-droite-jardin_PRPR.webp",
    # Variante au potager de la rivière courbe, dessinée tournée de 180°.
    "riviere-courbe-jardin_APPA": ("../../riviere/png/Meshy_AI_tile_farm_crop_river_island.png", 2),
}

AUBERGES = {
    "abbaye-route-traversante_PRPR": "abbaye-route-traversante_PRPR.webp",
    "ville-route-courbe-auberge_VPRR": "ville-route-courbe-auberge_VPRR.webp",
    "ville-traversante-routes-blason_RVRV": "ville-traversante-routes-blason_RVRV.webp",
    "ville-diagonale_PPPV": "ville-diagonale_PPPV.webp",
    "ville-angle-route-est_VRPV": "ville-angle-route-est_VRPV.webp",
    "ville-route-porte_VPRP": "ville-route-porte_VPRP.webp",
    "ville-angle-route-auberge_VPRV": "ville-angle-route-auberge_VPRV.webp",
    "ville-angle-cap-blason_VPVV": "ville-angle-cap-blason_VPVV.webp",
    "ville-angle-route-auberge-blason_VRRV": "ville-angle-route-auberge-blason_VRRV.webp",
    "auberge-route-courbe_PPRR": "auberge-route-courbe_PPRR.webp",
    "cathedrale_VVVV": "cathedrale_VVVV.webp",
    "cathedrale-romane_VVVV": "cathedrale-romane_VVVV.webp",
    "routes-double-courbe_RRRR": "routes-double-courbe_RRRR.webp",
    "auberge-carrefour_PRRR": "auberge-carrefour_PRRR.webp",
    "villes-opposees-village_VRVR": "villes-opposees-village_VRVR.webp",
    "villes-3-separees_VVPV": "villes-3-separees_VVPV.webp",
}
# Sans image, car jamais en partie :
#   auberge-route-droite_PRPR et villes-4-cotes_VVVV : leur seule copie est toujours remplacée
#     par la version avec jardin.

ORNITHOPTERES = {
    "orni-route-courbe_PPRR": "orni-route-courbe_PPRR.webp",
    "orni-route-droite_PRPR": "orni-route-droite_PRPR.webp",
    "orni-route-ferme_RPRP": "orni-route-ferme_RPRP.webp",
    "orni-route-droite-diagonale_PRPR": "orni-route-droite-diagonale_PRPR.webp",
    "orni-route-courbe-diagonale_PRRP": "orni-route-courbe-diagonale_PRRP.webp",
    "orni-route-courbe-nord_RPPR": "orni-route-courbe-nord_RPPR.webp",
    "orni-ferme_PPPP": "orni-ferme_PPPP.webp",
    "orni-jardin_PPPP": "orni-jardin_PPPP.webp",
}

FOLDERS = {"base": BASE, "riviere": RIVIERE, "auberges": AUBERGES, "ornithopteres": ORNITHOPTERES, "abbe": ABBE}

SIZE = 768

# --- Raccord des routes et des rivières -------------------------------------------------------
# Une route (ou une rivière) doit traverser le bord pile au milieu, sinon elle se casse au
# raccord avec la tuile voisine. On mesure où elle sort et, si besoin, on pousse doucement
# l'image le long du bord : plein effet au bord, rien à partir de DEPTH vers l'intérieur, et
# seulement autour de la route (le reste du bord, les coins et les villes ne bougent pas).
M = 400           # résolution de mesure
DEPTH = 0.28      # profondeur de l'effet (part de la tuile)
FADE = 0.10       # largeur du fondu sur les côtés de la route (part de la tuile)
TOLERANCE = 0.5   # écart (en %) en dessous duquel on ne touche à rien
CELL = 12         # maille de la déformation, en pixels


def is_road(p):
    r, g, b = p
    hi, lo = max(p), min(p)
    grass = g > r + 12 and g > b + 12
    water = b > r + 25 and b > g
    return hi > 150 and hi - lo < 60 and not grass and not water


def is_water(p):
    r, g, b = p
    return b > r + 25 and b >= g - 10


def exit_of(im, side, code):
    """Centre et largeur (en % le long du bord) de la route ou de la rivière qui sort par `side`."""
    px = im.resize((M, M)).load()
    test = is_road if code == "R" else is_water
    prof = []
    for i in range(M):
        c = 0
        for d in range(3, 9):
            x, y = {"N": (i, d), "S": (i, M - 1 - d), "O": (d, i), "E": (M - 1 - d, i)}[side]
            c += test(px[x, y])
        prof.append(c >= 4)
    runs, start = [], None
    for i, v in enumerate(prof + [False]):
        if v and start is None:
            start = i
        if not v and start is not None:
            if i - start >= 6:
                runs.append((start, i - 1))
            start = None
    if not runs:
        return None
    a, b = min(runs, key=lambda r: abs((r[0] + r[1]) / 2 - M / 2))
    return (a + b) / 2 * 100 / M, (b - a + 1) * 100 / M


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def recenter(im, side, centre, width):
    """Déplace la sortie de `centre` vers 50 % le long du bord `side`."""
    n = im.size[0]
    shift = (50 - centre) / 100 * n          # déplacement le long du bord, en pixels
    mid = (centre + 50) / 200 * n            # milieu entre l'ancienne et la nouvelle sortie
    flat = abs(shift) / 2 + width / 200 * n + 0.04 * n

    def offset(x, y):
        along, depth = {"N": (x, y), "S": (x, n - y), "O": (y, x), "E": (y, n - x)}[side]
        fall = 1 - smooth(depth / (DEPTH * n))
        lat = 1 - smooth((abs(along - mid) - flat) / (FADE * n))
        return shift * fall * lat

    def source(x, y):
        o = offset(x, y)
        return (x - o, y) if side in "NS" else (x, y - o)

    mesh = []
    for y0 in range(0, n, CELL):
        for x0 in range(0, n, CELL):
            x1, y1 = min(x0 + CELL, n), min(y0 + CELL, n)
            quad = (*source(x0, y0), *source(x0, y1), *source(x1, y1), *source(x1, y0))
            mesh.append(((x0, y0, x1, y1), quad))
    return im.transform(im.size, Image.MESH, mesh, Image.BICUBIC)


def edges(folder):
    data = json.load(open(ROOT / folder / "tuiles.json"))
    return {t["id"]: t["bords"] for t in data["tuiles"]}


def align(im, tile_id, bords, report):
    for side, code in bords.items():
        if code not in "RA":
            continue
        found = exit_of(im, side, code)
        if not found:
            report.append(f"  {tile_id} {side} : sortie introuvable")
            continue
        centre, width = found
        if abs(centre - 50) <= TOLERANCE:
            continue
        im = recenter(im, side, centre, width)
        after = exit_of(im, side, code)
        report.append(f"  {tile_id} {side} : {centre:.1f} % → {after[0]:.1f} %" if after else f"  {tile_id} {side} : {centre:.1f} % → ?")
    return im


def main() -> None:
    report = []
    for folder, tiles in FOLDERS.items():
        src, out = ROOT / folder / "png", ROOT / folder / "jeu"
        out.mkdir(exist_ok=True)
        bords = edges(folder)
        for tile_id, spec in tiles.items():
            name, quarters = (spec, 0) if isinstance(spec, str) else spec
            # Aucune transparence en jeu : l'alpha (presque opaque) est ignoré.
            im = Image.open(os.path.normpath(src / name)).convert("RGB")
            if quarters:
                im = im.rotate(-90 * quarters, expand=True)
            im = im.resize((SIZE, SIZE), Image.LANCZOS)
            im = align(im, tile_id, bords[tile_id], report)
            im.save(out / f"{tile_id}.webp", "WEBP", quality=86, method=6)
        print(f"{len(tiles)} tuiles écrites dans {out}")
    if report:
        print("Routes et rivières recentrées au bord :")
        print("\n".join(report))


if __name__ == "__main__":
    main()
