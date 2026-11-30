"""Générateur des tuiles d'Aigues-Mortes, style « Pierre et pré » (voir DESIGN.md).

Usage : python3 -I design/tiles/generateur.py
  (écrit design/tiles/base et design/tiles/riviere)

Chaque tuile est décrite par ses villes, ses routes, son village éventuel et
ses zones (pour le moteur). Le dessin respecte les règles de DESIGN.md :
routes au milieu des bords et perpendiculaires, villes qui touchent leurs
côtés sur toute la longueur, maisons alignées, blason dessiné en dernier.

Segments de bord (sens horaire, 3 par côté) :
  N : 0 gauche, 1 centre, 2 droite      E : 3 haut, 4 centre, 5 bas
  S : 6 droite, 7 centre, 8 gauche      O : 9 bas, 10 centre, 11 haut

Code des bords dans le nom des fichiers : V ville, R route, P pré, A eau (rivière).
"""
import json, os, random, re, sys, zlib

C = dict(
    pre="#8CC152", pre2="#82B849", pre3="#7DB244", touffe="#5C9430", ombre="#679E39",
    sol="#F1DDB0", rue="#E6CC97",
    mur="#FFF0CF", mur_o="#F0D9A6",
    toit="#E05A36", toit_o="#C44A2B", toit_l="#B03F23", toit3="#D9532F",
    fen="#3F4B63", bois="#8A5528", bois_o="#6E431E",
    fl1="#E8404A", fl2="#9C7BD6", fl3="#F2C14E",
    arbre="#3F9A48", arbre_o="#2F7D3A", roc="#C9C0AE", roc_o="#B0A691",
    chemin="#FFF5DC", orn="#F0E0B6", bord="#DDBE7C", gravier="#E6CF98",
    rp_o="#B08F52", rp="#E8CB8A", rp_top="#F6E3B4", blason="#2B5797",
    rive="#D9C389", eau="#3F8FD0", eau2="#5BA7E0", eau_c="#A9D3F2", roseau="#4E8A2E",
)

# ---------- géométrie ----------

def rot(p, k):
    """Rotation de k quarts de tour horaires autour du centre de la tuile."""
    x, y = p
    for _ in range(k % 4):
        x, y = 200 - y, x
    return (x, y)

def bez(q, t):
    u = 1 - t
    return tuple(u**3*a + 3*u*u*t*b + 3*u*t*t*c + t**3*d for a, b, c, d in zip(*q))

def sample(q, n=48):
    return [bez(q, i / n) for i in range(n + 1)]

def bez_d(q):
    (a, b, c, d) = q
    f = lambda p: f"{p[0]:g} {p[1]:g}"
    return f"M{f(a)}C{f(b)} {f(c)} {f(d)}"

def inside_poly(pt, poly):
    x, y = pt
    ok = False
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i], poly[i - 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            ok = not ok
    return ok

def dist_min(p, pts):
    return min(((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2) ** .5 for q in pts) if pts else 1e9

def path_points(d, n=16):
    """Points le long d'un chemin SVG simple (commandes absolues M H V C S)."""
    toks = re.findall(r"[MHVCS]|-?[\d.]+", d)
    pts, cur, last_c, i, cmd = [], (0, 0), None, 0, None
    while i < len(toks):
        if toks[i] in "MHVCS":
            cmd = toks[i]; i += 1
        num = lambda k: float(toks[i + k])
        if cmd == "M":
            cur = (num(0), num(1)); pts.append(cur); i += 2; last_c = None
        elif cmd in "HV":
            nxt = (num(0), cur[1]) if cmd == "H" else (cur[0], num(0))
            pts += [(cur[0] + (nxt[0] - cur[0]) * k / n, cur[1] + (nxt[1] - cur[1]) * k / n) for k in range(1, n + 1)]
            cur, last_c, i = nxt, None, i + 1
        elif cmd == "C":
            q = (cur, (num(0), num(1)), (num(2), num(3)), (num(4), num(5)))
            pts += sample(q, n)[1:]; cur, last_c, i = q[3], q[2], i + 6
        elif cmd == "S":
            c1 = (2 * cur[0] - last_c[0], 2 * cur[1] - last_c[1]) if last_c else cur
            q = (cur, c1, (num(0), num(1)), (num(2), num(3)))
            pts += sample(q, n)[1:]; cur, last_c, i = q[3], q[2], i + 4
    return pts

CORNERS = [(0, 0), (200, 0), (200, 200), (0, 200)]

# Formes de ville canoniques (orientation : ville au nord). Une forme = son rempart
# (courbe de Bézier) + les coins de tuile qui ferment la zone de ville.
SHAPES = {
    "cap":    dict(walls=[((0, 0), (40, 82), (160, 82), (200, 0))], close=[]),
    "cap_s":  dict(walls=[((0, 0), (40, 74), (160, 74), (200, 0))], close=[]),   # cap plus plat (deux villes)
    "cap_a":  dict(walls=[((0, 0), (90, 64), (160, 74), (200, 0))], close=[]),   # cap qui s'écarte du coin gauche
    "cap_b":  dict(walls=[((0, 0), (40, 74), (110, 64), (200, 0))], close=[]),   # cap qui s'écarte du coin droit
    "angle":  dict(walls=[((200, 0), (140, 40), (40, 140), (0, 200))], close=[(0, 0)]),  # nord + ouest
    "angle_s": dict(walls=[((200, 0), (120, 30), (30, 120), (0, 200))], close=[(0, 0)]),  # angle moins profond (deux villes face à face)
    "trois":  dict(walls=[((0, 200), (40, 128), (160, 128), (200, 200))], close=[(200, 0), (0, 0)]),
    "cap_r":  dict(walls=[((0, 0), (40, 56), (160, 56), (200, 0))], close=[]),   # cap étroit (à côté d'une rivière)
    "coin":   dict(walls=[((0, 0), (60, 74), (140, 44), (200, 0)), ((0, 200), (40, 120), (130, 64), (200, 0))], close=[]),  # ouest, en pointe jusqu'au coin nord-est
    "bande":  dict(walls=[((0, 0), (60, 62), (140, 62), (200, 0)), ((200, 200), (140, 138), (60, 138), (0, 200))], close=[]),
    # bande remontée vers le nord, pour laisser la place à une autre ville au sud
    "bande_n": dict(walls=[((0, 0), (60, 52), (140, 52), (200, 0)), ((200, 146), (140, 108), (60, 108), (0, 146))], close=[]),
}

def city(shape, k):
    """Retourne (polygone, remparts) d'une forme de ville tournée de k quarts de tour."""
    sh = SHAPES.get(shape, dict(walls=[]))
    walls = [tuple(rot(p, k) for p in w) for w in sh["walls"]]
    if shape == "pleine":
        return [(0, 0), (200, 0), (200, 200), (0, 200)], []
    if shape in ("bande", "bande_n"):
        poly = sample(walls[0]) + sample(walls[1])
    elif shape == "coin":
        poly = sample(walls[0]) + sample(walls[1])[::-1]
    elif shape == "trois":
        poly = sample(walls[0]) + [rot(p, k) for p in [(200, 0), (0, 0)]]
    elif shape in ("angle", "angle_s"):
        poly = sample(walls[0]) + [rot((0, 0), k)]
    else:  # cap : le rempart va d'un coin à l'autre du même côté
        poly = sample(walls[0])
    return poly, walls

# ---------- dessin ----------

def road_svg(d):
    s = '<g fill="none">'
    for col, w in (("bord", 22), ("orn", 17), ("chemin", 11), ("orn", 7), ("chemin", 5)):
        s += f'<path d="{d}" stroke="{C[col]}" stroke-width="{w}"/>'
    return s + "</g>"

def wall_svg(q):
    d = bez_d(q)
    return (f'<g fill="none">'
            f'<path d="{d}" stroke="{C["ombre"]}" stroke-width="19"/>'
            f'<path d="{d}" stroke="{C["rp_o"]}" stroke-width="16" stroke-dasharray="6 4"/>'
            f'<path d="{d}" stroke="{C["rp"]}" stroke-width="14" stroke-dasharray="4 6" stroke-dashoffset="-1"/>'
            f'<path d="{d}" stroke="{C["rp_o"]}" stroke-width="11"/>'
            f'<path d="{d}" stroke="{C["rp"]}" stroke-width="9"/>'
            f'<path d="{d}" stroke="{C["rp_top"]}" stroke-width="3"/></g>')

def house(x, y, w, roof):
    h, r = 15, 11
    s = f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{C["mur"]}"/>'
    s += f'<polygon points="{x-1},{y+1} {x+3},{y-r} {x+w-3},{y-r} {x+w+1},{y+1}" fill="{roof}"/>'
    s += f'<path d="M{x+1} {y-5}H{x+w-1}" stroke="{C["toit_l"]}" stroke-width="1.4"/>'
    s += f'<rect x="{x+w//2-6}" y="{y+5}" width="5" height="10" fill="{C["bois"]}"/>'
    s += f'<rect x="{x+w//2+3}" y="{y+5}" width="5" height="5" fill="{C["fen"]}"/>'
    return s

def houses(rng, poly, wall_pts, avoid=lambda x, y: False):
    """Rangées de maisons mitoyennes alignées, ruelle toutes les 5–6 maisons."""
    def ok(x, y):
        for p in ((x, y - 12), (x, y + 17)):
            if not inside_poly(p, poly) or avoid(*p) or dist_min(p, wall_pts) < 8:
                return False
        return True
    out = []
    for row, y in enumerate(range(12, 215, 27)):
        x, run = -10 + (row % 2) * 14, 0
        while x < 205:
            w = rng.choice([22, 24, 26])
            if ok(x, y) and ok(x + w, y):
                out.append(f'<rect x="{x-2}" y="{y+14}" width="{w+4}" height="5" fill="{C["rue"]}"/>')
                if run == 0:
                    out.append(f'<rect x="{x}" y="{y}" width="4" height="15" fill="{C["mur_o"]}"/>')
                out.append(house(x, y, w, C["toit"] if run % 2 == 0 else C["toit3"]))
                run += 1
                x += w
                if run >= rng.choice([5, 6]):
                    x, run = x + 5, 0
            else:
                x, run = x + 4, 0
    return "".join(out)

def gate(x, y):
    s = f'<rect x="{x-14}" y="{y-14}" width="28" height="22" fill="{C["mur"]}"/>'
    s += f'<rect x="{x-14}" y="{y-14}" width="6" height="22" fill="{C["mur_o"]}"/>'
    s += f'<g fill="{C["mur"]}">' + "".join(f'<rect x="{x-14+i*8}" y="{y-19}" width="5" height="6"/>' for i in range(4)) + "</g>"
    s += f'<path d="M{x-7} {y+8}v-10a7 7 0 0 1 14 0v10z" fill="{C["bois"]}"/>'
    s += f'<path d="M{x} {y-9}v17" stroke="{C["bois_o"]}" stroke-width="1.4"/>'
    return s

def shield(x, y):
    p = "M0 0h26v13c0 9-6 15-13 18C6 28 0 22 0 13z"
    return (f'<g transform="translate({x} {y})">'
            f'<path d="{p}" fill="#fff" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>'
            f'<path d="{p}" fill="#fff" stroke="{C["blason"]}" stroke-width="2.2"/>'
            f'<path d="M13 0h13v13c0 9-6 15-13 18z" fill="{C["blason"]}"/></g>')

GOODS = dict(vin="#7A3B8F", ble="#E2A72E", tissu="#2E6FB8")

def goods_icon(kind, x, y):
    """Médaillon de marchandise (extension marchands et bâtisseurs) : grappe, gerbe ou rouleau d'étoffe.
    (x, y) : centre du médaillon."""
    s = f'<circle cx="{x+1.5}" cy="{y+2.5}" r="16" fill="{C["rp_o"]}" opacity=".45"/>'
    s += f'<circle cx="{x}" cy="{y}" r="16" fill="#fff"/><circle cx="{x}" cy="{y}" r="13.5" fill="{C["mur"]}" stroke="{C["bord"]}" stroke-width="2"/>'
    if kind == "vin":
        s += f'<path d="M{x} {y-9}c2-3 6-4 9-3c-2 3-5 4-9 3z" fill="{C["arbre"]}"/><path d="M{x} {y-10}v4" stroke="{C["bois"]}" stroke-width="1.6"/>'
        for dx, dy in ((-5, -4), (0, -4), (5, -4), (-2.5, 0.5), (2.5, 0.5), (0, 5)):
            s += f'<circle cx="{x+dx}" cy="{y+dy}" r="3" fill="{GOODS["vin"]}"/>'
        s += f'<circle cx="{x-1}" cy="{y-5}" r="1" fill="#fff" opacity=".6"/>'
    elif kind == "ble":
        for a in (-24, 0, 24):
            s += f'<g transform="rotate({a} {x} {y+10})"><path d="M{x} {y+10}V{y-8}" stroke="{C["bois"]}" stroke-width="1.4"/>'
            for gy in (-9, -5, -1):
                s += f'<ellipse cx="{x-2}" cy="{y+gy}" rx="1.7" ry="2.8" fill="{GOODS["ble"]}" transform="rotate(-28 {x-2} {y+gy})"/>'
                s += f'<ellipse cx="{x+2}" cy="{y+gy}" rx="1.7" ry="2.8" fill="{GOODS["ble"]}" transform="rotate(28 {x+2} {y+gy})"/>'
            s += "</g>"
        s += f'<path d="M{x-4} {y+5}h8" stroke="{C["bois_o"]}" stroke-width="2"/>'
    else:  # tissu : rouleau d'étoffe dont un pan se déroule
        c, co = GOODS["tissu"], "#23558E"
        s += f'<path d="M{x-6} {y+2}C{x-2} {y+8} {x+4} {y+4} {x+10} {y+9}L{x+8} {y+2}C{x+3} {y-1} {x-1} {y+1} {x-4} {y-2}z" fill="{C["fl1"]}"/>'
        s += f'<rect x="{x-9}" y="{y-9}" width="13" height="11" fill="{c}"/>'
        s += f'<ellipse cx="{x+4}" cy="{y-3.5}" rx="3" ry="5.5" fill="{co}"/><ellipse cx="{x+4}" cy="{y-3.5}" rx="1" ry="2" fill="{C["fl3"]}"/>'
        s += f'<path d="M{x-9} {y-5}h13M{x-9} {y-1}h13" stroke="{co}" stroke-width="1"/>'
    return s

def village(cx, cy):
    s = f'<ellipse cx="{cx}" cy="{cy+4}" rx="32" ry="22" fill="{C["ombre"]}"/>'
    s += f'<ellipse cx="{cx}" cy="{cy}" rx="30" ry="20" fill="{C["rue"]}"/>'
    for hx, hy, w in ((cx - 24, cy - 14, 22), (cx + 3, cy - 18, 22), (cx - 11, cy + 2, 24)):
        s += f'<rect x="{hx}" y="{hy}" width="4" height="15" fill="{C["mur_o"]}"/>' + house(hx, hy, w, C["toit"])
    return s

def abbey():
    """Abbaye validée (design/tiles/abbaye-route.svg), centrée sur la tuile."""
    return f'''<ellipse cx="104" cy="131" rx="56" ry="10" fill="{C["ombre"]}"/>
<path d="M58 131v-8h12v8M140 131v-8h14v8" fill="#E8D6AE"/>
<g stroke="{C["touffe"]}" stroke-width="2" stroke-linecap="round"><path d="M142 123v-6M147 123v-7M152 123v-6"/></g>
<rect x="62" y="82" width="66" height="46" fill="{C["mur"]}"/><rect x="62" y="82" width="10" height="46" fill="{C["mur_o"]}"/>
<g stroke="#EAD3A0" stroke-width="1.4"><path d="M72 94H128M72 106H128M72 118H128M84 82v12M104 94v12M118 82v12M90 106v12M114 106v12"/></g>
<path d="M62 128v-40l-4 4v36zM128 128v-40l4 4v36z" fill="{C["mur_o"]}"/>
<polygon points="56,84 95,56 134,84" fill="{C["toit"]}"/><polygon points="56,84 95,56 95,84" fill="{C["toit_o"]}"/>
<path d="M68 79H122M75 73H115M83 67H107M89 62H101" stroke="{C["toit_l"]}" stroke-width="1.4"/>
<circle cx="95" cy="73" r="4.5" fill="{C["mur"]}"/><circle cx="95" cy="73" r="3" fill="{C["fen"]}"/><path d="M95 70v6M92 73h6" stroke="{C["fl3"]}" stroke-width="1.2"/>
<rect x="124" y="58" width="24" height="70" fill="{C["mur"]}"/><rect x="124" y="58" width="6" height="70" fill="{C["mur_o"]}"/>
<g stroke="#EAD3A0" stroke-width="1.4"><path d="M130 96H148M130 110H148M139 96v14"/></g>
<polygon points="120,60 136,34 152,60" fill="{C["toit"]}"/><polygon points="120,60 136,34 136,60" fill="{C["toit_o"]}"/>
<path d="M126 54H146M131 46H141" stroke="{C["toit_l"]}" stroke-width="1.4"/>
<path d="M136 26V36M132 30H140" stroke="#7A4E22" stroke-width="2" stroke-linecap="round"/>
<path d="M130 76a6 6 0 0 1 12 0v11h-12z" fill="{C["fen"]}"/><path d="M133 80a3 3 0 0 1 6 0v3h-6z" fill="{C["fl3"]}"/>
<path d="M88 128v-19a7 7 0 0 1 14 0v19z" fill="{C["bois"]}"/>
<path d="M95 102v26" stroke="{C["bois_o"]}" stroke-width="1.4"/><circle cx="99" cy="117" r="1.2" fill="{C["fl3"]}"/>
<path d="M76 98a4 4 0 0 1 8 0v9h-8zM108 98a4 4 0 0 1 8 0v9h-8z" fill="{C["fen"]}"/>
<path d="M80 94v13M112 94v13" stroke="{C["mur"]}" stroke-width="1"/>
<rect x="84" y="128" width="22" height="3" fill="#E8D6AE"/>'''

def garden(x, y, sc=1):
    """Jardin de l'abbé : potager clos d'une haie, quatre carrés de cultures autour d'une croix d'allées."""
    if sc != 1:
        return f'<g transform="translate({x} {y}) scale({sc}) translate({-x} {-y})">{garden(x, y)}</g>'
    w, h = 54, 42
    l, t = x - w / 2, y - h / 2
    s = f'<ellipse cx="{x}" cy="{t+h+1}" rx="{w/2+3}" ry="5" fill="{C["ombre"]}"/>'
    s += f'<rect x="{l}" y="{t}" width="{w}" height="{h}" rx="8" fill="{C["arbre_o"]}"/>'
    s += f'<rect x="{l+2}" y="{t+1}" width="{w-4}" height="{h-6}" rx="7" fill="{C["arbre"]}"/>'
    s += f'<rect x="{l+6}" y="{t+6}" width="{w-12}" height="{h-13}" rx="2" fill="#B9803F"/>'
    # allées en croix, et l'entrée au sud
    s += f'<path d="M{x} {t+6}V{t+h}M{l+6} {t+6+(h-13)/2:.1f}H{l+w-6}" stroke="{C["gravier"]}" stroke-width="4"/>'
    s += f'<rect x="{x-4}" y="{t+h-8}" width="8" height="8" fill="{C["gravier"]}"/>'
    # cultures : rangs de pousses, quelques fleurs et un chou
    rows = ""
    bx = (l + 9, x + 4)
    by = (t + 9, t + 6 + (h - 13) / 2 + 4)
    for i, cx in enumerate(bx):
        for j, cy in enumerate(by):
            for k in range(3):
                rows += f'<circle cx="{cx+2+k*5.5:.1f}" cy="{cy+2:.1f}" r="2"/><circle cx="{cx+2+k*5.5:.1f}" cy="{cy+7:.1f}" r="2"/>'
    s += f'<g fill="#4FA83F">{rows}</g>'
    s += f'<g fill="{C["fl3"]}"><circle cx="{l+12:.1f}" cy="{t+12:.1f}" r="1.6"/><circle cx="{x+15:.1f}" cy="{t+h-15:.1f}" r="1.6"/></g>'
    s += f'<g fill="{C["fl1"]}"><circle cx="{x+9:.1f}" cy="{t+10:.1f}" r="1.6"/><circle cx="{l+18:.1f}" cy="{t+h-12:.1f}" r="1.6"/></g>'
    return s

def inn(x, y):
    """Auberge : maison à colombages, cheminée et enseigne. (x, y) : milieu du pied de façade."""
    s = f'<ellipse cx="{x+2}" cy="{y+2}" rx="28" ry="6" fill="{C["ombre"]}"/>'
    s += f'<rect x="{x-20}" y="{y-26}" width="40" height="26" fill="{C["mur"]}"/>'
    s += f'<rect x="{x-20}" y="{y-26}" width="8" height="26" fill="{C["mur_o"]}"/>'
    s += f'<path d="M{x-20} {y-13}H{x+20}M{x-4} {y-26}v13M{x+12} {y-26}v13" stroke="{C["bois_o"]}" stroke-width="1.6"/>'
    s += f'<rect x="{x+6}" y="{y-50}" width="6" height="14" fill="{C["mur_o"]}"/>'
    s += f'<polygon points="{x-25},{y-24} {x-15},{y-42} {x+15},{y-42} {x+25},{y-24}" fill="{C["toit"]}"/>'
    s += f'<polygon points="{x-25},{y-24} {x-15},{y-42} {x},{y-42} {x},{y-24}" fill="{C["toit_o"]}"/>'
    s += f'<path d="M{x-19} {y-30}H{x+19}M{x-16} {y-36}H{x+16}" stroke="{C["toit_l"]}" stroke-width="1.4"/>'
    s += f'<g fill="{C["fen"]}"><rect x="{x-9}" y="{y-22}" width="5" height="6"/><rect x="{x+4}" y="{y-22}" width="5" height="6"/><rect x="{x+10}" y="{y-10}" width="5" height="6"/></g>'
    s += f'<path d="M{x-4} {y}v-8a4 4 0 0 1 8 0v8z" fill="{C["bois"]}"/>'
    # enseigne : une chope dorée sur un panneau de bois
    s += f'<path d="M{x+20} {y-18}h9" stroke="{C["bois_o"]}" stroke-width="1.6"/>'
    s += f'<rect x="{x+23}" y="{y-17}" width="10" height="9" rx="1.5" fill="{C["bois"]}"/>'
    s += f'<rect x="{x+26}" y="{y-15}" width="4" height="5" fill="{C["fl3"]}"/>'
    return s

def farm(x, y):
    """Ferme isolée : maison basse, appentis et petite barrière."""
    s = f'<ellipse cx="{x+2}" cy="{y+2}" rx="22" ry="5" fill="{C["ombre"]}"/>'
    s += f'<rect x="{x+6}" y="{y-10}" width="14" height="10" fill="{C["bois"]}"/>'
    s += f'<polygon points="{x+4},{y-9} {x+8},{y-16} {x+22},{y-16} {x+22},{y-9}" fill="{C["bois_o"]}"/>'
    s += house(x - 16, y - 15, 22, C["toit3"])
    s += f'<path d="M{x-22} {y+5}H{x+22}M{x-20} {y+1}v6M{x-10} {y+1}v6M{x} {y+1}v6M{x+10} {y+1}v6M{x+20} {y+1}v6" stroke="{C["bois"]}" stroke-width="1.6"/>'
    return s

def cathedral():
    """Cathédrale au cœur de la ville : nef, transept et clocher à flèche."""
    m, mo, t, to, tl = C["mur"], C["mur_o"], C["toit"], C["toit_o"], C["toit_l"]
    return f'''<ellipse cx="104" cy="160" rx="70" ry="12" fill="{C["ombre"]}"/>
<rect x="30" y="140" width="146" height="22" fill="{C["rue"]}"/>
<rect x="60" y="92" width="110" height="62" fill="{m}"/><rect x="60" y="92" width="12" height="62" fill="{mo}"/>
<g stroke="#EAD3A0" stroke-width="1.4"><path d="M72 108H170M72 124H170M72 140H170"/></g>
<g fill="{C["fen"]}"><path d="M86 112a4 4 0 0 1 8 0v14h-8zM110 112a4 4 0 0 1 8 0v14h-8zM146 112a4 4 0 0 1 8 0v14h-8z"/></g>
<polygon points="54,94 72,66 176,66 176,94" fill="{t}"/><polygon points="54,94 72,66 112,66 112,94" fill="{to}"/>
<path d="M62 86H176M68 76H176" stroke="{tl}" stroke-width="1.4"/>
<rect x="118" y="78" width="40" height="76" fill="{m}"/><rect x="118" y="78" width="8" height="76" fill="{mo}"/>
<polygon points="112,80 138,52 164,80" fill="{t}"/><polygon points="112,80 138,52 138,80" fill="{to}"/>
<circle cx="138" cy="98" r="7" fill="{m}"/><circle cx="138" cy="98" r="5" fill="{C["blason"]}"/><path d="M138 93v10M133 98h10" stroke="{C["fl3"]}" stroke-width="1.2"/>
<path d="M131 154v-22a7 7 0 0 1 14 0v22z" fill="{C["bois"]}"/>
<rect x="32" y="58" width="30" height="96" fill="{m}"/><rect x="32" y="58" width="8" height="96" fill="{mo}"/>
<g stroke="#EAD3A0" stroke-width="1.4"><path d="M40 80H62M40 104H62M40 128H62"/></g>
<path d="M43 88a4 4 0 0 1 8 0v10h-8zM43 112a4 4 0 0 1 8 0v10h-8z" fill="{C["fen"]}"/>
<polygon points="28,60 47,10 66,60" fill="{t}"/><polygon points="28,60 47,10 47,60" fill="{to}"/>
<path d="M36 46H58M40 34H54" stroke="{tl}" stroke-width="1.4"/>
<path d="M47 2V12M43 6H51" stroke="#7A4E22" stroke-width="2" stroke-linecap="round"/>
<path d="M40 154v-14a7 7 0 0 1 14 0v14z" fill="{C["bois"]}"/>'''

def tower(x, y, r=17):
    s = f'<rect x="{x-r}" y="{y-r*.4:.1f}" width="{2*r}" height="{r*1.3:.1f}" fill="{C["mur"]}"/>'
    s += f'<rect x="{x-r}" y="{y-r*.4:.1f}" width="{r*.5:.1f}" height="{r*1.3:.1f}" fill="{C["mur_o"]}"/>'
    s += f'<ellipse cx="{x}" cy="{y+r*.9:.1f}" rx="{r}" ry="{r*.3:.1f}" fill="{C["mur"]}"/>'
    s += f'<polygon points="{x-r-2},{y-r*.3:.1f} {x},{y-r*2.1:.1f} {x+r+2},{y-r*.3:.1f}" fill="{C["toit"]}"/>'
    s += f'<polygon points="{x-r-2},{y-r*.3:.1f} {x},{y-r*2.1:.1f} {x},{y-r*.3:.1f}" fill="{C["toit_o"]}"/>'
    s += f'<rect x="{x+r*.2:.1f}" y="{y+r*.05:.1f}" width="{r*.35:.1f}" height="{r*.5:.1f}" fill="{C["fen"]}"/>'
    return s

def tuft(x, y):
    return f"M{x:.0f} {y:.0f}l3-7 3 7"

def tree_pin(x, y):
    return (f'<ellipse cx="{x}" cy="{y+20}" rx="14" ry="4" fill="{C["ombre"]}"/>'
            f'<rect x="{x-3}" y="{y}" width="6" height="20" fill="{C["bois"]}"/>'
            f'<ellipse cx="{x}" cy="{y-4}" rx="20" ry="9" fill="{C["arbre_o"]}"/>'
            f'<ellipse cx="{x-4}" cy="{y-7}" rx="12" ry="5" fill="{C["arbre"]}"/>')

def tree_cypres(x, y):
    return (f'<ellipse cx="{x}" cy="{y+2}" rx="9" ry="3" fill="{C["ombre"]}"/>'
            f'<path d="M{x} {y}c-7 0-8-10-6-22s4-18 6-20c2 2 4 8 6 20s1 22-6 22z" fill="{C["arbre_o"]}"/>'
            f'<path d="M{x} {y}c-4 0-5-10-4-22s2-16 4-20z" fill="{C["arbre"]}"/>')

def rocks(x, y):
    return (f'<ellipse cx="{x+8}" cy="{y+2}" rx="14" ry="3.5" fill="{C["ombre"]}"/>'
            f'<path d="M{x} {y}l7-11 9 3 4 8z" fill="{C["roc"]}"/><path d="M{x+7} {y-11}l9 3 4 8h-11z" fill="{C["roc_o"]}"/>'
            f'<path d="M{x+20} {y+4}l4-6 6 2 2 5z" fill="{C["roc"]}"/>')

def river_svg(d):
    """Rivière : berge sablée, eau, reflets clairs (plus large qu'une route)."""
    return (f'<g fill="none" stroke-linecap="round">'
            f'<path d="{d}" stroke="{C["ombre"]}" stroke-width="40"/>'
            f'<path d="{d}" stroke="{C["rive"]}" stroke-width="36"/>'
            f'<path d="{d}" stroke="{C["eau"]}" stroke-width="28"/>'
            f'<path d="{d}" stroke="{C["eau2"]}" stroke-width="16"/>'
            f'<path d="{d}" stroke="{C["eau_c"]}" stroke-width="2.4" stroke-dasharray="7 15" stroke-dashoffset="3"/>'
            f'</g>')

def water_body(cx, cy, rx, ry):
    """Étendue d'eau (source ou lac) avec sa berge."""
    return (f'<ellipse cx="{cx}" cy="{cy+3}" rx="{rx+6}" ry="{ry+6}" fill="{C["ombre"]}"/>'
            f'<ellipse cx="{cx}" cy="{cy}" rx="{rx+5}" ry="{ry+5}" fill="{C["rive"]}"/>'
            f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{C["eau"]}"/>'
            f'<ellipse cx="{cx-rx*.12:.0f}" cy="{cy-ry*.1:.0f}" rx="{rx*.7:.0f}" ry="{ry*.62:.0f}" fill="{C["eau2"]}"/>'
            f'<path d="M{cx-rx*.45:.0f} {cy-ry*.2:.0f}h{rx*.3:.0f}M{cx+rx*.05:.0f} {cy+ry*.25:.0f}h{rx*.35:.0f}" stroke="{C["eau_c"]}" stroke-width="2.4" stroke-linecap="round"/>')

def reeds(x, y):
    return (f'<g stroke="{C["roseau"]}" stroke-width="2.2" stroke-linecap="round" fill="none">'
            f'<path d="M{x} {y}v-14M{x+5} {y}l2-12M{x-5} {y}l-2-11"/></g>'
            f'<g fill="{C["bois"]}"><ellipse cx="{x}" cy="{y-15}" rx="1.8" ry="4"/><ellipse cx="{x+7}" cy="{y-13}" rx="1.8" ry="4"/></g>')

def bridge(cx=100, cy=100, vertical=False):
    """Pont de pierre centré en (cx, cy) : route ouest-est sur une rivière nord-sud,
    ou route nord-sud sur une rivière ouest-est (vertical=True)."""
    s = f'<rect x="74" y="84" width="52" height="32" fill="{C["ombre"]}" opacity=".35"/>'
    s += f'<rect x="76" y="86" width="48" height="28" fill="{C["rp"]}"/>'
    s += f'<rect x="76" y="91" width="48" height="18" fill="{C["chemin"]}"/>'
    for y in (84, 112):
        s += f'<rect x="72" y="{y}" width="56" height="6" fill="{C["rp_o"]}"/><rect x="72" y="{y}" width="56" height="3" fill="{C["rp_top"]}"/>'
    rot = " rotate(90 100 100)" if vertical else ""
    return f'<g transform="translate({cx - 100} {cy - 100}){rot}">{s}</g>'

# ---------- tuiles ----------
# routes : chemins SVG (prolongés au-delà du bord, coupés par le cadre)
R_E_S = "M215 100H190C150 100 100 150 100 190V215"
R_O_S = "M-15 100H10C50 100 100 150 100 190V215"
R_N_S = "M100 -15V215"
TO_CENTER = {  # route du milieu d'un bord jusqu'au village (cx, cy)
    "N": lambda cx, cy: f"M100 -15V{cy}",
    "S": lambda cx, cy: f"M100 215V{cy}",
    "E": lambda cx, cy: f"M215 100H170C140 100 {cx+10} {cy} {cx} {cy}",
    "O": lambda cx, cy: f"M-15 100H30C60 100 {cx-10} {cy} {cx} {cy}",
}

def V(seg, blason=False): return dict(type="ville", segments=seg, blason=blason)
def R(seg): return dict(type="route", segments=seg)
def P(seg, villes=()): return dict(type="pre", segments=seg, villes=list(villes))

R_ABBAYE = "M100 128C96 146 110 156 106 168C102 178 100 182 100 186V215"
R_DEPART = "M-15 100H20C60 100 70 112 100 112S140 100 180 100H215"
TOUS = list(range(12))

TILES = [
    dict(id="abbaye_PPPP", nom="Abbaye", n=4, abbaye=True,
         zones=[dict(type="abbaye", segments=[]), P(TOUS)]),
    dict(id="abbaye-route_PPRP", nom="Abbaye avec route", n=2, abbaye=True, routes=[R_ABBAYE],
         zones=[dict(type="abbaye", segments=[]), R([7]), P([8, 9, 10, 11, 0, 1, 2, 3, 4, 5, 6])]),
    dict(id="ville-4-cotes-blason_VVVV", nom="Ville sur les 4 côtés, avec blason", n=1, villes=[("pleine", 0)], place=True, blason=True,
         zones=[V(TOUS, True)]),
    dict(id="ville-route-droite_VRPR", nom="Ville sur un côté et route droite (dont la tuile de départ)", n=4, villes=[("cap", 0)], routes=[R_DEPART],
         depart=True, zones=[V([0, 1, 2]), R([4, 10]), P([3, 11], [0]), P([5, 6, 7, 8, 9])]),
    # id, nom, bords N E S O, exemplaires, villes [(forme, rotation)], routes, village, blason, zones
    dict(id="ville-1-cote_VPPP", nom="Ville sur un côté", n=5, villes=[("cap", 0)],
         zones=[V([0, 1, 2]), P(list(range(3, 12)), [0])]),
    dict(id="ville-traversante-blason_PVPV", nom="Ville traversante, avec blason", n=2, villes=[("bande", 0)], blason=True,
         zones=[V([3, 4, 5, 9, 10, 11], True), P([0, 1, 2], [0]), P([6, 7, 8], [0])]),
    dict(id="ville-traversante_PVPV", nom="Ville traversante", n=1, villes=[("bande", 0)],
         zones=[V([3, 4, 5, 9, 10, 11]), P([0, 1, 2], [0]), P([6, 7, 8], [0])]),
    dict(id="2-villes-opposees_VPVP", nom="Deux villes sur des côtés opposés", n=3, villes=[("cap_s", 0), ("cap_s", 2)],
         zones=[V([0, 1, 2]), V([6, 7, 8]), P([3, 4, 5, 9, 10, 11], [0, 1])]),
    dict(id="2-villes-en-angle_VPPV", nom="Deux villes sur des côtés voisins", n=2, villes=[("cap_a", 0), ("cap_b", 3)],
         zones=[V([0, 1, 2]), V([9, 10, 11]), P([3, 4, 5, 6, 7, 8], [0, 1])]),
    dict(id="ville-route-courbe-droite_VRRP", nom="Ville sur un côté, route courbe à droite", n=3, villes=[("cap", 0)], routes=[R_E_S],
         zones=[V([0, 1, 2]), R([4, 7]), P([5, 6]), P([3, 8, 9, 10, 11], [0])]),
    dict(id="ville-route-courbe-gauche_VPRR", nom="Ville sur un côté, route courbe à gauche", n=3, villes=[("cap", 0)], routes=[R_O_S],
         zones=[V([0, 1, 2]), R([10, 7]), P([8, 9]), P([3, 4, 5, 6, 11], [0])]),
    dict(id="ville-carrefour-3-routes_VRRR", nom="Ville sur un côté, carrefour à 3 routes", n=3, villes=[("cap", 0)],
         village=(100, 118, "ESO"),
         zones=[V([0, 1, 2]), R([4]), R([7]), R([10]), P([3, 11], [0]), P([5, 6]), P([8, 9])]),
    dict(id="ville-angle-blason_VVPP", nom="Ville en angle, avec blason", n=2, villes=[("angle", 1)], blason=True,
         zones=[V([0, 1, 2, 3, 4, 5], True), P(list(range(6, 12)), [0])]),
    dict(id="ville-angle_VVPP", nom="Ville en angle", n=3, villes=[("angle", 1)],
         zones=[V([0, 1, 2, 3, 4, 5]), P(list(range(6, 12)), [0])]),
    dict(id="ville-angle-route-blason_VRRV", nom="Ville en angle et route courbe, avec blason", n=2, villes=[("angle", 0)], routes=[R_E_S], blason=True,
         zones=[V([0, 1, 2, 9, 10, 11], True), R([4, 7]), P([5, 6]), P([3, 8], [0])]),
    dict(id="ville-angle-route_VRRV", nom="Ville en angle et route courbe", n=3, villes=[("angle", 0)], routes=[R_E_S],
         zones=[V([0, 1, 2, 9, 10, 11]), R([4, 7]), P([5, 6]), P([3, 8], [0])]),
    dict(id="ville-3-cotes-blason_VVPV", nom="Ville sur 3 côtés, avec blason", n=1, villes=[("trois", 0)], blason=True,
         zones=[V([0, 1, 2, 3, 4, 5, 9, 10, 11], True), P([6, 7, 8], [0])]),
    dict(id="ville-3-cotes_VVPV", nom="Ville sur 3 côtés", n=3, villes=[("trois", 0)],
         zones=[V([0, 1, 2, 3, 4, 5, 9, 10, 11]), P([6, 7, 8], [0])]),
    dict(id="ville-3-cotes-route-blason_VVRV", nom="Ville sur 3 côtés et route, avec blason", n=2, villes=[("trois", 0)], routes=["M100 150V215"], porte=True, blason=True,
         zones=[V([0, 1, 2, 3, 4, 5, 9, 10, 11], True), R([7]), P([6], [0]), P([8], [0])]),
    dict(id="ville-3-cotes-route_VVRV", nom="Ville sur 3 côtés et route", n=1, villes=[("trois", 0)], routes=["M100 150V215"], porte=True,
         zones=[V([0, 1, 2, 3, 4, 5, 9, 10, 11]), R([7]), P([6], [0]), P([8], [0])]),
    dict(id="route-droite_RPRP", nom="Route droite", n=8, routes=[R_N_S],
         zones=[R([1, 7]), P([2, 3, 4, 5, 6]), P([8, 9, 10, 11, 0])]),
    dict(id="route-courbe_PPRR", nom="Route courbe", n=9, routes=[R_O_S],
         zones=[R([10, 7]), P([8, 9]), P([0, 1, 2, 3, 4, 5, 6, 11])]),
    dict(id="carrefour-3-routes_PRRR", nom="Carrefour à 3 routes", n=4, village=(100, 104, "ESO"),
         zones=[R([4]), R([7]), R([10]), P([11, 0, 1, 2, 3]), P([5, 6]), P([8, 9])]),
    dict(id="carrefour-4-routes_RRRR", nom="Carrefour à 4 routes", n=1, village=(100, 100, "NESO"),
         zones=[R([1]), R([4]), R([7]), R([10]), P([2, 3]), P([5, 6]), P([8, 9]), P([11, 0])]),
]

# ---------- extension : la rivière ----------
def A(seg): return dict(type="riviere", segments=seg)

RV_N_S = "M100 -15V10C100 50 78 70 80 100S100 150 100 190V215"      # rivière droite, un peu sinueuse
RV_N_S2 = "M100 -15V8C100 40 130 52 124 84S76 112 82 150S100 178 100 192V215"  # rivière droite qui serpente
RV_O_E = "M-15 100H10C40 100 60 92 100 100S160 108 190 100H215"        # rivière ouest-est, passe par le centre
RV_O_E_BAS = "M-15 100H6C36 100 56 114 100 114S164 100 194 100H215"  # ouest-est, descend au centre (abbaye au nord), bords au milieu
RV_N_O = "M100 -15V8C98 52 52 98 8 100H-15"                            # rivière courbe nord-ouest
RV_O_S = "M-15 100H8C52 98 98 142 100 192V215"                          # rivière courbe ouest-sud
RV_E_S = "M215 100H192C148 98 102 142 100 192V215"                      # rivière courbe est-sud
RV_DROIT = "M100 -15V215"
RT_N_E = "M100 -15V10C100 50 150 100 190 100H215"                       # route courbe nord-est
RT_N_O = "M100 -15V10C100 50 50 100 10 100H-15"                         # route courbe nord-ouest

# Composition de la rivière : 12 tuiles, 10 types (bords N E S O, A = eau).
RIVIERE = [
    dict(id="riviere-source_RRAP", nom="Source de la rivière et route courbe (tuile de départ)", n=1, depart=True,
         rivieres=["M86 128C90 160 100 175 100 190V215"], eaux=[(84, 118, 26, 19)], roseaux=[(52, 128), (118, 134)],
         routes=[RT_N_E],
         # Route et rivière se rejoignent au pont de la source : le pré du bas est coupé en deux (gauche : 3, bas à droite : 4).
         zones=[A([7]), R([1, 4]), P([2, 3]), P([8, 9, 10, 11, 0]), P([5, 6])]),
    dict(id="riviere-ville-pont_VARA", nom="Ville, rivière et route sur un pont", n=1, villes=[("cap_s", 0)], porte_cap=True,
         rivieres=[RV_O_E], routes=["M100 50V215"], pont=(100, 100, True),
         # La route de la porte au pont coupe le pré du haut en deux (gauche : zone 3, droite : zone 6).
         zones=[V([0, 1, 2]), A([4, 10]), R([7]), P([11], [0]), P([5, 6]), P([8, 9]), P([3], [0])]),
    dict(id="riviere-2-villes_VAVA", nom="Rivière entre deux villes", n=1, villes=[("cap_s", 0), ("cap_s", 2)],
         rivieres=[RV_O_E],
         zones=[V([0, 1, 2]), V([6, 7, 8]), A([4, 10]), P([3, 11], [0]), P([5, 9], [1])]),
    dict(id="riviere-droite_APAP", nom="Rivière droite", n=1, rivieres=[RV_N_S2],
         zones=[A([1, 7]), P([2, 3, 4, 5, 6]), P([8, 9, 10, 11, 0])]),
    # même tuile, autre dessin (grange en haut à droite) : un type à part pour avoir ses propres pions
    dict(id="riviere-droite-grange_APAP", nom="Rivière droite et grange", n=1, rivieres=[RV_N_S2], ferme=(150, 50),
         zones=[A([1, 7]), P([2, 3, 4, 5, 6]), P([8, 9, 10, 11, 0])]),
    dict(id="riviere-ville-angle_VVAA", nom="Ville en angle et rivière courbe", n=1, villes=[("angle", 1)],
         rivieres=[RV_O_S],
         zones=[V([0, 1, 2, 3, 4, 5]), A([10, 7]), P([8, 9]), P([11, 6], [0])]),
    dict(id="riviere-courbe_APPA", nom="Rivière courbe", n=2, rivieres=[RV_N_O],
         zones=[A([1, 10]), P([11, 0]), P([2, 3, 4, 5, 6, 7, 8, 9])]),
    dict(id="riviere-abbaye-pont_PARA", nom="Abbaye, rivière et route sur un pont", n=1, abbaye=True, abbaye_pos=(34, -14, .7),
         rivieres=[RV_O_E_BAS], routes=["M100 76V215"], pont=(100, 114, True),
         zones=[dict(type="abbaye", segments=[]), A([4, 10]), R([7]), P([11, 0, 1, 2, 3]), P([5, 6]), P([8, 9])]),
    dict(id="riviere-route-courbe_RAAR", nom="Route courbe et rivière courbe", n=1, rivieres=[RV_E_S], routes=[RT_N_O],
         zones=[R([1, 10]), A([4, 7]), P([11, 0]), P([5, 6]), P([2, 3, 8, 9])]),
    dict(id="riviere-pont_ARAR", nom="Rivière et route sur un pont", n=1, rivieres=[RV_DROIT], routes=["M-15 100H215"], pont=(100, 100),
         zones=[A([1, 7]), R([4, 10]), P([2, 3]), P([5, 6]), P([8, 9]), P([11, 0])]),
    dict(id="riviere-lac_APPP", nom="Lac et abbaye (fin de la rivière)", n=1, abbaye=True, abbaye_pos=(76, 66, .62),
         rivieres=["M100 -15V40"], eaux=[(78, 82, 54, 40)], roseaux=[(28, 148), (150, 52)],
         zones=[dict(type="abbaye", segments=[]), A([1]), P([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0])]),
]

# ---------- extension : auberges et cathédrales ----------
def RA(seg): return dict(type="route", segments=seg, auberge=True)
def VC(seg): return dict(type="ville", segments=seg, cathedrale=True)

R_O_E = "M-15 100H10C50 100 70 112 100 110S160 96 190 100H215"
R_PORTE_E = "M96 96C118 112 150 100 190 100H215"   # de la porte d'une ville en angle (nord-ouest) vers l'est
R_PORTE_S = "M96 96C102 128 96 160 100 190V215"    # de la même porte vers le sud
R_CAP_S = "M100 60C100 100 118 124 106 156S100 196 100 215"  # de la porte d'une ville au nord vers le sud

AUBERGES = [
    dict(id="auberge-route-courbe_PPRR", nom="Route courbe et auberge au bord du lac", n=1, routes=[R_O_S],
         auberge=(118, 74), eaux=[(156, 118, 22, 15)],
         zones=[RA([10, 7]), P([8, 9]), P([0, 1, 2, 3, 4, 5, 6, 11])]),
    dict(id="auberge-route-droite_PRPR", nom="Route droite et auberge au bord du lac", n=1, routes=[R_O_E],
         auberge=(64, 74), eaux=[(138, 54, 26, 14)],
         zones=[RA([4, 10]), P([11, 0, 1, 2, 3]), P([5, 6, 7, 8, 9])]),
    dict(id="auberge-carrefour_PRRR", nom="Carrefour sans village et auberge au bord du lac", n=1,
         carrefour=(100, 112, "ESO"), auberge=(100, 88), eaux=[(100, 30, 36, 12)],
         zones=[RA([4]), R([7]), RA([10]), P([11, 0, 1, 2, 3]), P([5, 6]), P([8, 9])]),
    dict(id="abbaye-route-traversante_PRPR", nom="Abbaye coupant une route", n=1, abbaye=True,
         routes=["M-15 100H20C44 100 50 122 64 124", "M215 100H180C156 100 150 122 138 124"],
         zones=[dict(type="abbaye", segments=[]), R([10]), R([4]), P([11, 0, 1, 2, 3]), P([5, 6, 7, 8, 9])]),
    dict(id="routes-double-courbe_RRRR", nom="Deux routes courbes", n=1, routes=[RT_N_O, R_E_S], ferme=(100, 104),
         zones=[R([1, 10]), R([4, 7]), P([11, 0]), P([2, 3, 8, 9]), P([5, 6])]),
    dict(id="ville-angle-route-est_VRPV", nom="Ville en angle, route de la porte vers l'est", n=1, villes=[("angle", 0)],
         routes=[R_PORTE_E], portes=[(0, 0, -2)], ferme=(150, 164),
         zones=[V([0, 1, 2, 9, 10, 11]), R([4]), P([3], [0]), P([5, 6, 7, 8], [0])]),
    dict(id="ville-diagonale_PPPV", nom="Ville à l'ouest, en pointe jusqu'au coin", n=1, villes=[("coin", 0)],
         zones=[V([9, 10, 11]), P([0, 1, 2], [0]), P([3, 4, 5, 6, 7, 8], [0])]),
    # 1 seul exemplaire, toujours dans sa version avec jardin
    dict(id="villes-4-cotes_VVVV", nom="Quatre villes, une par côté, autour d'un pré", n=1,
         villes=[("cap_s", 0), ("cap_s", 1), ("cap_s", 2), ("cap_s", 3)], ferme=(100, 96),
         zones=[V([0, 1, 2]), V([3, 4, 5]), V([6, 7, 8]), V([9, 10, 11]), dict(type="pre", segments=[], villes=[0, 1, 2, 3], centre=[50, 68])]),
    dict(id="villes-3-separees_VVPV", nom="Trois villes, une par côté, autour d'un pré ouvert au sud", n=1,
         villes=[("cap_s", 0), ("cap_s", 1), ("cap_s", 3)], ferme=(100, 150),
         zones=[V([0, 1, 2]), V([3, 4, 5]), V([9, 10, 11]), P([6, 7, 8], [0, 1, 2])]),
    dict(id="villes-opposees-village_VRVR", nom="Deux villes opposées, village et routes", n=1,
         villes=[("cap_s", 0), ("cap_s", 2)], village=(100, 100, "EO"), routes=["M100 52V100", "M100 148V100"],
         portes=[(0, 0, -2), (1, 0, 2)],
         zones=[V([0, 1, 2]), V([6, 7, 8]), R([4]), R([10]), P([11], [0]), P([3], [0]), P([5], [1]), P([9], [1])]),
    dict(id="ville-route-porte_VPRP", nom="Ville sur un côté, route de la porte vers le sud", n=1, villes=[("cap", 0)],
         routes=[R_CAP_S], portes=[(0, 0, -2)],
         zones=[V([0, 1, 2]), R([7]), P([8, 9, 10, 11], [0]), P([3, 4, 5, 6], [0])]),
    dict(id="cathedrale_VVVV", nom="Cathédrale gothique", n=1, villes=[("pleine", 0)], cathedrale=True,
         zones=[VC(TOUS)]),
    dict(id="cathedrale-romane_VVVV", nom="Cathédrale romane", n=1, villes=[("pleine", 0)], cathedrale=True,
         zones=[VC(TOUS)]),
    dict(id="ville-angle-route-auberge-blason_VRRV", nom="Ville en angle avec blason, route courbe et auberge", n=1,
         villes=[("angle", 0)], blason=True, routes=[R_E_S], auberge=(162, 150), eaux=[(170, 184, 18, 8)],
         zones=[V([0, 1, 2, 9, 10, 11], True), RA([4, 7]), P([5, 6]), P([3, 8], [0])]),
    dict(id="ville-route-courbe-auberge_VPRR", nom="Ville sur un côté, route courbe et auberge", n=1, villes=[("cap", 0)],
         routes=[R_O_S], auberge=(132, 124), eaux=[(160, 162, 22, 14)],
         zones=[V([0, 1, 2]), RA([10, 7]), P([8, 9]), P([3, 4, 5, 6, 11], [0])]),
    dict(id="ville-angle-route-auberge_VPRV", nom="Ville en angle, route de la porte vers le sud et auberge", n=1,
         villes=[("angle", 0)], routes=[R_PORTE_S], portes=[(0, 0, -2)], auberge=(150, 128), eaux=[(160, 172, 20, 12)],
         zones=[V([0, 1, 2, 9, 10, 11]), RA([7]), P([8], [0]), P([3, 4, 5, 6], [0])]),
    dict(id="ville-angle-cap-blason_VPVV", nom="Ville en angle avec blason et ville au sud", n=1,
         villes=[("angle", 0), ("cap_b", 2)], blason=True,
         zones=[V([0, 1, 2, 9, 10, 11], True), V([6, 7, 8]), P([3, 4, 5], [0, 1])]),
    dict(id="ville-traversante-routes-blason_RVRV", nom="Ville traversante avec blason, routes jusqu'aux portes", n=1,
         villes=[("bande", 0)], blason=True, routes=["M100 -15V40", "M100 215V160"], portes=[(0, 0, -2), (0, 1, 2)],
         zones=[V([3, 4, 5, 9, 10, 11], True), R([1]), R([7]), P([0], [0]), P([2], [0]), P([6], [0]), P([8], [0])]),
]


# ---------- extension : marchands et bâtisseurs ----------
# Villes avec une marchandise (vin, blé, tissu) : celui qui les termine gagne un jeton par symbole.
def VM(seg, bien): return dict(type="ville", segments=seg, marchandise=bien)

R_GATE_E = "M100 60C100 92 140 100 190 100H215"          # de la porte d'une ville au nord vers l'est
R_ANGLE_NE_S = "M104 96C100 130 96 160 100 190V215"       # de la porte d'une ville en angle nord-est vers le sud
R_ANGLE_2_E = "M215 100H190C160 100 142 72 138 56"        # ville en angle nord-ouest, porte haute, vers l'est
R_ANGLE_2_S = "M100 215V190C100 160 72 142 56 138"        # même ville, porte basse, vers le sud
R_ABBAYE_O = "M-15 100H20C44 100 50 122 64 124"
R_ABBAYE_E = "M215 100H180C156 100 150 122 138 124"

def traders_variants(bien, tiles):
    return [dict(t, id=t["id"].replace("@", bien), nom=t["nom"].replace("@", NOM_BIEN[bien]), bien=(bien, *t["bien"]),
                 zones=[dict(z, marchandise=bien) if z.get("marchandise") == "@" else z for z in t["zones"]]) for t in tiles]

NOM_BIEN = dict(vin="vin", ble="blé", tissu="tissu")

def M_angle_ouest(n=1): return dict(id="villes-angle-et-ouest-route-@_VVRV", nom="Ville en angle (@) et ville à l'ouest, route de la porte vers le sud", n=n,
    villes=[("angle", 1), ("cap_r", 3)], routes=[R_ANGLE_NE_S], portes=[(0, 0, 0)], bien=(160, 40),
    zones=[VM([0, 1, 2, 3, 4, 5], "@"), V([9, 10, 11]), R([7]), P([8], [0, 1]), P([6], [0])])
def M_trav_route(n=1): return dict(id="ville-traversante-route-@_PVRV", nom="Ville traversante (@), route de la porte vers le sud", n=n,
    villes=[("bande", 0)], routes=["M100 215V152"], portes=[(0, 1, 2)], bien=(40, 100),
    zones=[VM([3, 4, 5, 9, 10, 11], "@"), R([7]), P([0, 1, 2], [0]), P([6], [0]), P([8], [0])])
def M_angle(n=1, ferme=(146, 152)): return dict(id="ville-angle-@_VPPV", nom="Ville en angle (@)", n=n, villes=[("angle", 0)], ferme=ferme, bien=(40, 40),
    zones=[VM([0, 1, 2, 9, 10, 11], "@"), P([3, 4, 5, 6, 7, 8], [0])])
def M_angle_2_routes(ferme=None): return dict(id="ville-angle-2-routes-@_VRRV", nom="Ville en angle (@), deux routes jusqu'à ses portes", n=1,
    villes=[("angle", 0)], routes=[R_ANGLE_2_E, R_ANGLE_2_S], portes_t=[(0, 0, .3, 0), (0, 0, .7, 0)], bien=(40, 40), **({"ferme": ferme} if ferme else {}),
    zones=[VM([0, 1, 2, 9, 10, 11], "@"), R([4]), R([7]), P([3], [0]), P([5, 6], [0]), P([8], [0])])
def M_trav(n=1): return dict(id="ville-traversante-@_PVPV", nom="Ville traversante (@)", n=n, villes=[("bande", 0)], bien=(40, 100),
    zones=[VM([3, 4, 5, 9, 10, 11], "@"), P([0, 1, 2], [0]), P([6, 7, 8], [0])])

MARCHANDS = [
    dict(id="ville-route-est_VRPP", nom="Ville sur un côté, route de la porte vers l'est", n=1, villes=[("cap", 0)],
         routes=[R_GATE_E], portes=[(0, 0, -2)], ferme=(58, 152),
         zones=[V([0, 1, 2]), R([4]), P([3], [0]), P([5, 6, 7, 8, 9, 10, 11], [0])]),
    dict(id="pont_RRRR", nom="Deux routes qui se croisent sur un pont", n=1, routes=[R_N_S, "M-15 100H215"], pont=(100, 100),
         zones=[R([1, 7]), R([4, 10]), P([11, 0]), P([2, 3]), P([5, 6]), P([8, 9])]),
    dict(id="ville-pont-chaumiere_VPRR", nom="Ville sur un côté, route vers le sud, pont et chemin de la chaumière", n=1, villes=[("cap", 0)],
         routes=["M100 60V215", "M-15 100H140"], portes=[(0, 0, -2)], pont=(100, 100), ferme=(164, 114),
         zones=[V([0, 1, 2]), R([7]), R([10]), P([11], [0]), P([8, 9]), P([3, 4, 5, 6], [0])]),
    dict(id="abbaye-3-routes_PRRR", nom="Abbaye au bout de trois routes", n=1, abbaye=True,
         routes=[R_ABBAYE_O, R_ABBAYE_E, R_ABBAYE],
         zones=[dict(type="abbaye", segments=[]), R([10]), R([4]), R([7]), P([11, 0, 1, 2, 3]), P([5, 6]), P([8, 9])]),
    # blé (6)
    *traders_variants("ble", [
        M_angle_ouest(),
        M_trav_route(),
        dict(id="ville-angle-route-@_VPRV", nom="Ville en angle (@), route de la porte vers le sud", n=2,
             villes=[("angle", 0)], routes=[R_PORTE_S], portes=[(0, 0, -2)], ferme=(152, 150), bien=(40, 40),
             zones=[VM([0, 1, 2, 9, 10, 11], "@"), R([7]), P([8], [0]), P([3, 4, 5, 6], [0])]),
        M_angle(),
        dict(id="ville-3-cotes-@_VVPV", nom="Ville sur 3 côtés (@)", n=1, villes=[("trois", 0)], bien=(100, 52),
             zones=[VM([0, 1, 2, 3, 4, 5, 9, 10, 11], "@"), P([6, 7, 8], [0])]),
    ]),
    # tissu (5)
    *traders_variants("tissu", [
        dict(id="ville-angle-route-@_VVRP", nom="Ville en angle (@), route de la porte vers le sud", n=1,
             villes=[("angle", 1)], routes=[R_ANGLE_NE_S], portes=[(0, 0, 0)], ferme=(48, 160), bien=(160, 40),
             zones=[VM([0, 1, 2, 3, 4, 5], "@"), R([7]), P([8, 9, 10, 11], [0]), P([6], [0])]),
        M_angle_ouest(),
        dict(id="villes-3-@_VVVV", nom="Trois villes (une avec @) autour d'un pré", n=1,
             villes=[("angle", 0), ("cap_r", 1), ("cap_r", 2)], bien=(38, 38),
             zones=[VM([0, 1, 2, 9, 10, 11], "@"), V([3, 4, 5]), V([6, 7, 8]), dict(type="pre", segments=[], villes=[0, 1, 2], centre=[64, 64])]),
        M_trav(),
        M_angle_2_routes(),
    ]),
    # vin (9)
    *traders_variants("vin", [
        dict(id="villes-traversante-et-sud-@_PVVV", nom="Ville traversante (@) et ville au sud", n=1,
             villes=[("bande_n", 0), ("cap_r", 2)], bien=(40, 78),
             zones=[VM([3, 4, 5, 9, 10, 11], "@"), V([6, 7, 8]), P([0, 1, 2], [0]), dict(type="pre", segments=[], villes=[0, 1], centre=[22, 74])]),
        M_trav(),
        dict(id="ville-traversante-routes-@_RVRV", nom="Ville traversante (@), routes jusqu'aux portes", n=1,
             villes=[("bande", 0)], routes=["M100 -15V48", "M100 215V152"], portes=[(0, 0, -2), (0, 1, 2)], bien=(40, 100),
             zones=[VM([3, 4, 5, 9, 10, 11], "@"), R([1]), R([7]), P([0], [0]), P([2], [0]), P([6], [0]), P([8], [0])]),
        M_trav_route(),
        M_angle(ferme=(150, 158)),
        M_angle_2_routes(ferme=(156, 160)),
        dict(id="ville-3-cotes-route-@_VVRV", nom="Ville sur 3 côtés (@), route de la porte vers le sud", n=1,
             villes=[("trois", 0)], routes=["M100 150V215"], porte=True, bien=(44, 44),
             zones=[VM([0, 1, 2, 3, 4, 5, 9, 10, 11], "@"), R([7]), P([6], [0]), P([8], [0])]),
        dict(id="ville-angle-route-est-@_VRPV", nom="Ville en angle (@), route de l'est jusqu'à la porte", n=1,
             villes=[("angle", 0)], routes=[R_ANGLE_2_E], portes_t=[(0, 0, .3, 0)], bien=(40, 40),
             zones=[VM([0, 1, 2, 9, 10, 11], "@"), R([4]), P([3], [0]), P([5, 6, 7, 8], [0])]),
        dict(id="villes-diagonale-@_VVVV", nom="Deux villes en angle (une avec @), pré en diagonale", n=1,
             villes=[("angle_s", 0), ("angle_s", 2)], bien=(36, 36),
             zones=[VM([0, 1, 2, 9, 10, 11], "@"), V([3, 4, 5, 6, 7, 8]), dict(type="pre", segments=[], villes=[0, 1], centre=[50, 50])]),
    ]),
]

# ---------- extension : les ornithoptères ----------
# Chaque tuile porte une machine volante ; sa flèche donne la direction du vol (droite ou diagonale).

TOILE, TOILE_O, FLECHE, FLECHE_O = "#F6EBCB", "#DCC79A", "#E8642C", "#B8461A"

def ornithopter(x, y, diag=False):
    """Machine volante vue du ciel : poutre de bois, deux ailes de toile nervurées, queue en éventail,
    et une grande flèche orange qui pointe vers l'ouest (ou le nord-ouest si diag)."""
    wing = "M-4 -4C-10 -18 -6 -32 6 -40C10 -30 16 -22 22 -16C18 -12 12 -8 8 -4Z"
    ribs = "M-2 -6L4 -36M2 -5L12 -28M5 -5L18 -19"
    s = f'<ellipse cx="10" cy="14" rx="30" ry="12" fill="{C["ombre"]}" opacity=".8"/>'
    for sy in (1, -1):  # aile du haut, puis aile du bas (symétrique)
        s += f'<g transform="scale(1 {sy})"><path d="{wing}" fill="{TOILE}" stroke="{C["bois_o"]}" stroke-width="2" stroke-linejoin="round"/>'
        s += f'<path d="{ribs}" stroke="{TOILE_O}" stroke-width="1.6"/></g>'
    s += f'<path d="M22 0l12 -8v16z" fill="{TOILE}" stroke="{C["bois_o"]}" stroke-width="2" stroke-linejoin="round"/>'
    s += f'<rect x="-20" y="-2.5" width="44" height="5" rx="2" fill="{C["bois"]}" stroke="{C["bois_o"]}" stroke-width="1.2"/>'
    s += f'<circle cx="-4" cy="0" r="5" fill="{C["bois_o"]}"/><circle cx="-4" cy="0" r="2.4" fill="{C["fl3"]}"/>'
    # la flèche, par-dessus, cernée de blanc pour se lire sur l'herbe
    arrow = "M-40 0L-24 -11V-4H36V4H-24V11Z"
    s += f'<path d="{arrow}" fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>'
    s += f'<path d="{arrow}" fill="{FLECHE}" stroke="{FLECHE_O}" stroke-width="1.4" stroke-linejoin="round"/>'
    return f'<g transform="translate({x} {y}) rotate({45 if diag else 0})">{s}</g>'

R_N_O = "M100 -15V10C100 50 50 100 10 100H-15"
R_ONDULE = "M-15 100H10C40 100 50 86 76 90S120 112 150 104S180 100 190 100H215"

def O(tid, nom, pos, diag=False, **kw):
    """Tuile ornithoptère : `pos` = centre de la machine volante (sur 200)."""
    return dict(id=tid, nom=nom, n=1, orni=(*pos, diag), **kw)

ORNITHOPTERES = [
    O("orni-route-courbe_PPRR", "Route courbe, machine volante vers l'ouest", (120, 54),
      routes=[R_O_S], zones=[R([10, 7]), P([8, 9]), P([11, 0, 1, 2, 3, 4, 5, 6])]),
    O("orni-route-droite_PRPR", "Route droite, machine volante vers l'ouest", (78, 60),
      routes=[R_ONDULE], zones=[R([4, 10]), P([11, 0, 1, 2, 3]), P([5, 6, 7, 8, 9])]),
    O("orni-route-ferme_RPRP", "Route droite et ferme, machine volante vers l'ouest", (62, 64),
      routes=[R_N_S], ferme=(150, 128), zones=[R([1, 7]), P([2, 3, 4, 5, 6]), P([8, 9, 10, 11, 0])]),
    O("orni-route-droite-diagonale_PRPR", "Route droite, machine volante vers le nord-ouest", (44, 42),
      diag=True, routes=[R_ONDULE], zones=[R([4, 10]), P([11, 0, 1, 2, 3]), P([5, 6, 7, 8, 9])]),
    O("orni-route-courbe-diagonale_PRRP", "Route courbe, machine volante vers le nord-ouest", (46, 44),
      diag=True, routes=[R_E_S], zones=[R([4, 7]), P([5, 6]), P([8, 9, 10, 11, 0, 1, 2, 3])]),
    O("orni-route-courbe-nord_RPPR", "Route courbe vers le nord, machine volante vers l'ouest", (116, 128),
      routes=[R_N_O], zones=[R([1, 10]), P([11, 0]), P([2, 3, 4, 5, 6, 7, 8, 9])]),
    O("orni-ferme_PPPP", "Pré et ferme, machine volante vers l'ouest", (58, 110),
      ferme=(136, 52), zones=[P(TOUS)]),
    O("orni-jardin_PPPP", "Pré et jardin, machine volante vers le nord-ouest", (48, 46),
      diag=True, jardin=(126, 140, 1), zones=[P(TOUS), dict(type="jardin", segments=[], centre=[63, 70])]),
]

# ---------- extension : l'abbé et ses jardins ----------
# 8 tuiles du jeu de base (un exemplaire de chacun de ces types) ont un jardin, comme dans la boîte
# d'origine récente ; centre calé sur le potager des illustrations peintes.
# (type de base, exemplaires avec jardin, centre du jardin en pixels sur 200)
JARDINS = [
    ("ville-1-cote_VPPP", 1, (68, 112)),
    ("2-villes-opposees_VPVP", 1, (64, 100)),
    ("2-villes-en-angle_VPPV", 1, (138, 120)),
    ("ville-angle-blason_VVPP", 1, (66, 148)),
    ("ville-angle_VVPP", 1, (66, 150)),
    ("ville-3-cotes_VVPV", 1, (102, 154, .72)),  # pré étroit : jardin plus petit, à côté du paysan
    ("route-droite_RPRP", 1, (54, 124)),
    ("route-courbe_PPRR", 1, (136, 44)),
    # avec la rivière : une des deux rivières courbes, jardin dans le coin opposé au virage
    ("riviere-courbe_APPA", 1, (134, 144)),  # sur le potager de l'illustration peinte
    # avec les auberges et cathédrales
    ("auberge-route-droite_PRPR", 1, (128, 144)),
    ("villes-4-cotes_VVVV", 1, (104, 100, .85)),
]

def garden_variant(base_id, n, pos):
    pos = (*pos, 1)[:3]  # (x, y, échelle)
    t = next(t for t in TILES + RIVIERE + AUBERGES if t["id"] == base_id)
    name, edges = base_id.rsplit("_", 1)
    v = dict(t, id=f"{name}-jardin_{edges}", nom=f"{t['nom']}, avec jardin", n=n, jardin=pos, base=base_id)
    v.pop("depart", None)
    v.pop("ferme", None)  # le jardin remplace la ferme
    v["zones"] = t["zones"] + [dict(type="jardin", segments=[], centre=[pos[0] / 2, pos[1] / 2])]
    return v

ABBE = [garden_variant(*j) for j in JARDINS]

def edges_of(code):
    return list(code.split("_")[-1])

def draw(t):
    rng = random.Random(zlib.crc32(t["id"].encode()))
    cities = [city(s, k) for s, k in t.get("villes", [])]
    routes = list(t.get("routes", []))
    vil = t.get("village")
    if vil:
        cx, cy, dirs = vil
        routes += [TO_CENTER[d](cx, cy) for d in dirs]
    road_pts = [p for d in routes for p in path_points(d)]
    rivers = list(t.get("rivieres", []))
    river_pts = [p for d in rivers for p in path_points(d)]
    waters = list(t.get("eaux", []))
    ab = t.get("abbaye_pos", (0, 0, 1))
    # Bâtiments isolés (auberge, ferme) et carrefour : le décor les évite.
    blocks = [(x, y - 20, 32, 30) for x, y in ([t["auberge"]] if t.get("auberge") else [])]
    blocks += [(x, y - 8, 28, 20) for x, y in ([t["ferme"]] if t.get("ferme") else [])]
    blocks += [(x, y, 44, 44) for x, y, _ in ([t["orni"]] if t.get("orni") else [])]
    jc = t.get("carrefour")
    if jc:
        routes += [TO_CENTER[d](jc[0], jc[1]) for d in jc[2]]
        road_pts = [p for d in routes for p in path_points(d)]
    def near_road(x, y, r):
        if any(((x - cx) ** 2 / (rx + r) ** 2 + (y - cy) ** 2 / (ry + r) ** 2) < 1 for cx, cy, rx, ry in blocks): return True
        if dist_min((x, y), road_pts) < r + 13: return True
        if dist_min((x, y), river_pts) < r + 22: return True
        if any(((x - cx) ** 2 / (rx + r + 8) ** 2 + (y - cy) ** 2 / (ry + r + 8) ** 2) < 1 for cx, cy, rx, ry in waters): return True
        if vil and ((x - vil[0]) ** 2 / 44 ** 2 + (y - vil[1]) ** 2 / 34 ** 2) < 1: return True
        jd = t.get("jardin")
        if jd and abs(x - jd[0]) < 27 * jd[2] + r + 6 and abs(y - jd[1]) < 21 * jd[2] + r + 8: return True
        if t.get("abbaye"):
            ax, ay = 100 * ab[2] + ab[0], 92 * ab[2] + ab[1]
            if ((x - ax) ** 2 / (66 * ab[2]) ** 2 + (y - ay) ** 2 / (56 * ab[2]) ** 2) < 1: return True
        return False
    wall_pts = [p for poly, walls in cities for w in walls for p in sample(w, 40)]
    def free(x, y, r):
        if not (r < x < 200 - r and r < y < 200 - r): return False
        if any(inside_poly((x, y), poly) for poly, _ in cities): return False
        if dist_min((x, y), wall_pts) < r + 14: return False
        return not near_road(x, y, r)

    b = f'<rect width="200" height="200" fill="{C["pre"]}"/>'
    b += f'<path d="M0 0H200V60C150 48 120 70 80 58S20 40 0 52Z" fill="{C["pre2"]}"/>'
    b += f'<path d="M0 150C40 140 70 160 110 150S170 140 200 150V200H0Z" fill="{C["pre3"]}"/>'
    # décors du pré
    deco, tufts = "", ""
    big = rng.random() < .8
    for _ in range(300 if big else 0):
        x, y = rng.uniform(20, 180), rng.uniform(30, 180)
        if free(x, y, 22):
            deco += rng.choice([tree_pin, tree_cypres, rocks])(round(x), round(y))
            break
    for _ in range(400):
        x, y = rng.uniform(8, 192), rng.uniform(14, 194)
        if free(x, y, 6) and len(tufts) < 160:
            tufts += tuft(x, y)
    for _ in range(300):
        x, y = rng.uniform(8, 192), rng.uniform(8, 192)
        if free(x, y, 7) and deco.count("<circle") < 10:
            col = rng.choice([C["fl1"], C["fl2"], C["fl1"], C["fl3"]])
            deco += f'<g fill="{col}"><circle cx="{x:.0f}" cy="{y:.0f}" r="2.2"/><circle cx="{x+5:.0f}" cy="{y+4:.0f}" r="2.2"/></g>'
    b += f'<path d="{tufts}" stroke="{C["touffe"]}" stroke-width="2" stroke-linecap="round" fill="none"/>' + deco
    for d in rivers:
        b += river_svg(d)
    for cx, cy, rx, ry in waters:
        b += water_body(cx, cy, rx, ry)
    for x, y in t.get("roseaux", []):
        b += reeds(x, y)
    for d in routes:
        b += road_svg(d)
    if t.get("pont"):
        b += bridge(*t["pont"])
    if jc:
        b += f'<circle cx="{jc[0]}" cy="{jc[1]}" r="12" fill="{C["chemin"]}"/>'
    if t.get("ferme"):
        b += farm(*t["ferme"])
    if t.get("auberge"):
        b += inn(*t["auberge"])
    if t.get("jardin"):
        gx, gy, sc = t["jardin"]
        if any(inside_poly((gx + dx * sc, gy + dy * sc), poly) for poly, _ in cities for dx in (-30, 30) for dy in (-24, 24)) \
                or dist_min((gx, gy), road_pts) < 40 * sc or dist_min((gx, gy), wall_pts) < 34 * sc:
            raise SystemExit(f"jardin mal placé : {t['id']}")
        b += garden(gx, gy, sc)
    # villes
    defs = ""
    for i, (poly, walls) in enumerate(cities):
        pts = " ".join(f"{x:.1f},{y:.1f}" for x, y in poly)
        defs += f'<clipPath id="v{i}"><polygon points="{pts}"/></clipPath>'
        b += f'<polygon points="{pts}" fill="{C["sol"]}"/>'
        wp = [p for w in walls for p in sample(w, 40)]
        avoid = (lambda x, y: 78 < x < 122 and y > 112) if t.get("porte") else (lambda x, y: False)
        if t.get("place"):
            b += f'<ellipse cx="100" cy="112" rx="30" ry="16" fill="{C["rue"]}"/>'
            avoid = lambda x, y: ((x - 100) ** 2 / 34 ** 2 + (y - 104) ** 2 / 26 ** 2) < 1
        if t.get("cathedrale"):
            avoid = lambda x, y: 34 < x < 168 and y < 142
        b += f'<g clip-path="url(#v{i})">' + houses(rng, poly, wp, avoid) + "</g>"
    for poly, walls in cities:
        for w in walls:
            b += wall_svg(w)
    if t.get("porte"):
        gx, gy = bez(cities[0][1][0], .5)
        b += gate(round(gx), round(gy) + 2)
    if t.get("porte_cap"):
        gx, gy = bez(cities[0][1][0], .5)
        b += gate(round(gx), round(gy) - 2)
    for ci, wi, dy in t.get("portes", []):  # portes de ville : (ville, rempart, décalage)
        gx, gy = bez(cities[ci][1][wi], .5)
        b += gate(round(gx), round(gy) + dy)
    for ci, wi, tt, dy in t.get("portes_t", []):  # (ville, rempart, position sur le rempart 0..1, décalage)
        gx, gy = bez(cities[ci][1][wi], tt)
        b += gate(round(gx), round(gy) + dy)
    if t.get("cathedrale"):
        b += f'<g transform="translate(101 84) scale(.76) translate(-104 -86)">{cathedral()}</g>'
    if vil:
        b += village(vil[0], vil[1])
    if t.get("place"):
        b += tower(100, 100)
    if t.get("abbaye"):
        b += f'<g transform="translate({ab[0]} {ab[1]}) scale({ab[2]})">{abbey()}</g>' if t.get("abbaye_pos") else abbey()
    if t.get("bien"):
        kind, pos = t["bien"][0], t["bien"][1:]
        x, y = pos  # agrandi pour rester lisible sur une petite tuile
        b += f'<g transform="translate({x} {y}) scale(1.3) translate({-x} {-y})">{goods_icon(kind, x, y)}</g>'
    if t.get("orni"):
        b += ornithopter(*t["orni"])
    if t.get("blason"):
        poly = cities[0][0]
        for sx, sy in ((12, 10), (162, 10), (12, 84), (162, 84), (87, 84), (150, 84), (24, 80)):
            box = [(sx - 4, sy - 4), (sx + 30, sy - 4), (sx - 4, sy + 35), (sx + 30, sy + 35)]
            if all(inside_poly(p, poly) and dist_min(p, wall_pts) > 8 for p in box):
                b += shield(sx, sy)
                break
        else:
            raise SystemExit(f"pas de place pour le blason : {t['id']}")
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">\n'
            f'<!-- {t["nom"]}. Aigues-Mortes, style « Pierre et pré », voir DESIGN.md. -->\n'
            f'<defs>{defs}</defs>\n{b}\n</svg>\n')

SETS = {
    "base": (TILES, "Tuiles du jeu de base"),
    "riviere": (RIVIERE, "Extension : la rivière"),
    "auberges": (AUBERGES, "Extension : auberges et cathédrales"),
    "marchands": (MARCHANDS, "Extension : marchands et bâtisseurs"),
    "ornithopteres": (ORNITHOPTERES, "Extension : les ornithoptères"),
    "abbe": (ABBE, "Extension : l'abbé et ses jardins (tuiles du jeu de base avec jardin)"),
}

def main(name, out):
    tiles, titre = SETS[name]
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):  # les types retirés ne doivent pas rester
        if f.endswith(".svg"):
            os.remove(os.path.join(out, f))
    manifest = []
    for t in tiles:
        open(f"{out}/{t['id']}.svg", "w").write(draw(t))
        manifest.append(dict(id=t["id"], nom=t["nom"], fichier=f"{t['id']}.svg", exemplaires=t["n"],
                             bords=dict(zip("NESO", edges_of(t["id"]))), blason=bool(t.get("blason")), **({"base": t["base"]} if t.get("base") else {}), **({"tuile_de_depart": "1 des exemplaires est la tuile de départ (verso foncé)"} if t.get("depart") else {}),
                             zones=t["zones"], **({"ornithoptere": dict(centre=[t["orni"][0] / 2, t["orni"][1] / 2], direction=[-1, -1] if t["orni"][2] else [-1, 0])} if t.get("orni") else {})))
    data = dict(
        description=f"{titre} d'Aigues-Mortes. Orientation de référence telle que dessinée ; le jeu les fait tourner.",
        segments="12 segments de bord en sens horaire : N 0-2 (gauche à droite), E 3-5 (haut en bas), S 6-8 (droite à gauche), O 9-11 (bas en haut). "
                 "Le champ villes d'un pré liste les villes de la même tuile qui le touchent, par leur rang parmi les zones de type ville (0 = première ville listée). Sert au score des paysans. "
                 "Bords : V ville, R route, P pré, A eau.",
        total_exemplaires=sum(t["n"] for t in tiles),
        tuiles=manifest,
    )
    json.dump(data, open(f"{out}/tuiles.json", "w"), ensure_ascii=False, indent=2)
    cards = "".join(
        f'<figure><img src="{t["id"]}.svg" alt="{t["nom"]}"><figcaption><b>×{t["n"]}</b> {t["nom"]}<code>{t["id"]}</code></figcaption></figure>'
        for t in tiles)
    open(f"{out}/apercu.html", "w").write(
        f'<!doctype html><meta charset="utf-8"><title>{titre}, Aigues-Mortes</title>'
        '<style>body{margin:0;padding:24px;background:#eceee7;color:#1f2a22;font-family:Georgia,serif}'
        '.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:20px}'
        'figure{margin:0}img{width:100%;display:block;border-radius:4px}figcaption{font-size:14px;margin-top:6px}'
        'code{display:block;font-size:11px;color:#586459;word-break:break-all}</style>'
        f'<h1>{titre} ({sum(t["n"] for t in tiles)} exemplaires, {len(tiles)} types)</h1><div class="g">{cards}</div>')
    print(f"{name} : {len(tiles)} types, {data['total_exemplaires']} exemplaires")

if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    for name in sys.argv[1:] or SETS:
        main(name, os.path.join(here, name))
