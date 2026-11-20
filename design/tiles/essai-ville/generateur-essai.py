"""Essai de style ville « Pierre et pré » : génère 3 tuiles SVG."""
import random, sys, os

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)

C = dict(
    pre="#8CC152", pre2="#82B849", pre3="#7DB244", touffe="#5C9430", ombre="#679E39",
    sol="#F1DDB0", rue="#E6CC97",
    mur="#FFF0CF", mur_o="#F0D9A6", joint="#EAD3A0", bord="#DDBE7C",
    toit="#E05A36", toit_o="#C44A2B", toit_l="#B03F23", toit2="#E8693F", toit3="#D9532F",
    fen="#3F4B63", bois="#8A5528", or_="#F2C14E",
    fl1="#E8404A", fl2="#9C7BD6",
    chemin="#FFF5DC", orn="#F0E0B6", blason="#2B5797",
)

def bez(p0, p1, p2, p3, t):
    u = 1 - t
    return tuple(u**3*a + 3*u*u*t*b + 3*u*t*t*c + t**3*d for a, b, c, d in zip(p0, p1, p2, p3))

def road(d):
    s = '<g fill="none">'
    for col, w in (("bord", 22), ("orn", 17), ("chemin", 11), ("orn", 7), ("chemin", 5)):
        s += f'<path d="{d}" stroke="{C[col]}" stroke-width="{w}"/>'
    return s + "</g>"

def meadow(rng, spots):
    s = f'<rect width="200" height="200" fill="{C["pre"]}"/>'
    s += f'<path d="M0 120C50 108 80 142 130 128S185 112 200 122V200H0Z" fill="{C["pre3"]}"/>'
    s += f'<g stroke="{C["touffe"]}" stroke-width="2" stroke-linecap="round" fill="none"><path d="'
    for x, y in spots:
        s += f"M{x} {y}l3-7 3 7"
    s += '"/></g>'
    for x, y in spots[::2]:
        col = C["fl1"] if rng.random() < .5 else C["fl2"]
        s += f'<g fill="{col}"><circle cx="{x+12}" cy="{y-2}" r="2.2"/><circle cx="{x+17}" cy="{y+3}" r="2.2"/></g>'
    return s

def house(x, y, w, rng, roof):
    h, r = 15, 11
    s = f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{C["mur"]}"/>'
    s += f'<polygon points="{x-1},{y+1} {x+3},{y-r} {x+w-3},{y-r} {x+w+1},{y+1}" fill="{roof}"/>'
    s += f'<path d="M{x+1} {y-5}H{x+w-1}" stroke="{C["toit_l"]}" stroke-width="1.4"/>'
    s += f'<rect x="{x+w//2-6}" y="{y+5}" width="5" height="10" fill="{C["bois"]}"/>'
    s += f'<rect x="{x+w//2+3}" y="{y+5}" width="5" height="5" fill="{C["fen"]}"/>'
    return s

def houses(rng, inside, wall_pts=(), skip=lambda x, y: False, margin=8):
    """Rangées de maisons mitoyennes, séparées par des ruelles, loin des remparts."""
    def ok(x, y):
        pts = [(x, y - 12), (x, y + 17)]
        if not all(inside(px, py) and not skip(px, py) for px, py in pts):
            return False
        return all(((px - qx) ** 2 + (py - qy) ** 2) ** .5 >= margin for px, py in pts for qx, qy in wall_pts)
    out = []
    for row, y in enumerate(range(12, 215, 27)):
        x = -10 + (row % 2) * 14
        run = 0
        while x < 205:
            w = rng.choice([22, 24, 26])
            if ok(x, y) and ok(x + w, y):
                if run == 0:
                    out.append(f'<rect x="{x-2}" y="{y+14}" width="{w+4}" height="5" fill="{C["rue"]}"/>')
                else:
                    out[-1] = out[-1]  # rangée continue
                    out.append(f'<rect x="{x-2}" y="{y+14}" width="{w+4}" height="5" fill="{C["rue"]}"/>')
                out.append(f'<rect x="{x}" y="{y}" width="4" height="15" fill="{C["mur_o"]}"/>' if run == 0 else "")
                out.append(house(x, y, w, rng, C["toit"] if run % 2 == 0 else C["toit3"]))
                run += 1
                x += w
                if run >= rng.choice([5, 6]):
                    x += 5
                    run = 0
            else:
                x += 4
                run = 0
    return "".join(out)

def tower(x, y, r=10):
    s = f'<ellipse cx="{x}" cy="{y+r*.9:.1f}" rx="{r*1.3:.1f}" ry="{r*.35:.1f}" fill="{C["ombre"]}" opacity="0"/>'
    s += f'<rect x="{x-r}" y="{y-r*.4:.1f}" width="{2*r}" height="{r*1.3:.1f}" fill="{C["mur"]}"/>'
    s += f'<rect x="{x-r}" y="{y-r*.4:.1f}" width="{r*.5:.1f}" height="{r*1.3:.1f}" fill="{C["mur_o"]}"/>'
    s += f'<ellipse cx="{x}" cy="{y+r*.9:.1f}" rx="{r}" ry="{r*.3:.1f}" fill="{C["mur"]}"/>'
    s += f'<polygon points="{x-r-2},{y-r*.3:.1f} {x},{y-r*2.1:.1f} {x+r+2},{y-r*.3:.1f}" fill="{C["toit"]}"/>'
    s += f'<polygon points="{x-r-2},{y-r*.3:.1f} {x},{y-r*2.1:.1f} {x},{y-r*.3:.1f}" fill="{C["toit_o"]}"/>'
    s += f'<rect x="{x+r*.2:.1f}" y="{y+r*.05:.1f}" width="{r*.35:.1f}" height="{r*.5:.1f}" fill="{C["fen"]}"/>'
    return s

def wall(d):
    o, f, top = "#B08F52", "#E8CB8A", "#F6E3B4"
    return (f'<g fill="none">'
            f'<path d="{d}" stroke="{C["ombre"]}" stroke-width="19"/>'
            f'<path d="{d}" stroke="{o}" stroke-width="16" stroke-dasharray="6 4"/>'
            f'<path d="{d}" stroke="{f}" stroke-width="14" stroke-dasharray="4 6" stroke-dashoffset="-1"/>'
            f'<path d="{d}" stroke="{o}" stroke-width="11"/>'
            f'<path d="{d}" stroke="{f}" stroke-width="9"/>'
            f'<path d="{d}" stroke="{top}" stroke-width="3"/></g>')

def shield(x, y, s=1.0):
    return (f'<g transform="translate({x} {y}) scale({s})">'
            f'<path d="M0 0h26v13c0 9-6 15-13 18C6 28 0 22 0 13z" fill="#fff" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>'
            f'<path d="M0 0h26v13c0 9-6 15-13 18C6 28 0 22 0 13z" fill="#fff" stroke="{C["blason"]}" stroke-width="2.2"/>'
            f'<path d="M13 0h13v13c0 9-6 15-13 18z" fill="{C["blason"]}"/></g>')

def gate(x, y):
    s = f'<rect x="{x-14}" y="{y-14}" width="28" height="22" fill="{C["mur"]}"/>'
    s += f'<rect x="{x-14}" y="{y-14}" width="6" height="22" fill="{C["mur_o"]}"/>'
    s += f'<g fill="{C["mur"]}">' + "".join(f'<rect x="{x-14+i*8}" y="{y-19}" width="5" height="6"/>' for i in range(4)) + "</g>"
    s += f'<path d="M{x-7} {y+8}v-10a7 7 0 0 1 14 0v10z" fill="{C["bois"]}"/>'
    s += f'<path d="M{x} {y-9}v17" stroke="#6E431E" stroke-width="1.4"/>'
    return s

def svg(name, body, note, clip="M0 0H200V200H0Z"):
    open(f"{OUT}/{name}.svg", "w").write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">\n'
        f'<!-- {note} Style « Pierre et pré », voir DESIGN.md. -->\n'
        f'<defs><clipPath id="v"><path d="{clip}"/></clipPath></defs>\n{body}\n</svg>\n')

# 1. Ville pleine, 4 côtés, blason (VVVV)
rng = random.Random(1)
b = f'<rect width="200" height="200" fill="{C["sol"]}"/>'
b += f'<ellipse cx="100" cy="112" rx="30" ry="16" fill="{C["rue"]}"/>'
b += houses(rng, lambda x, y: True, skip=lambda x, y: ((x - 100) ** 2 / 34 ** 2 + (y - 104) ** 2 / 26 ** 2) < 1)
b += tower(100, 100, 17)
b += shield(12, 10)
s = open  # noqa
svg("ville-4-cotes-blason_VVVV", b, "Ville sur les 4 côtés, avec blason.")

# 2. Ville sur 2 côtés adjacents (haut + gauche) + route courbe droite-bas, blason (VRRV)
rng = random.Random(2)
P = ((200, 0), (140, 40), (40, 140), (0, 200))
city_d = "M0 0H200C140 40 40 140 0 200Z"
inside = lambda x, y: (x + y) < 190
b = meadow(rng, [(150, 40), (176, 70), (60, 176), (150, 150), (182, 180), (120, 182)])
b += road("M215 100H190C150 100 100 150 100 190V215")
b += f'<path d="{city_d}" fill="{C["sol"]}"/>'
b += f'<g clip-path="url(#v)">' + houses(rng, inside, [bez(*P, i / 40) for i in range(41)], skip=lambda x, y: False) + "</g>"
b += wall("M200 0C140 40 40 140 0 200")
b += shield(12, 10)
svg("ville-2-cotes-route-courbe-blason_VRRV", b, clip=city_d, note= "Ville sur 2 côtés adjacents (haut, gauche), route courbe de droite vers le bas, avec blason.")

# 3. Ville sur 3 côtés, porte et route vers le bas, blason (VVRV)
rng = random.Random(3)
P = ((0, 200), (40, 128), (160, 128), (200, 200))
city_d = "M0 0H200V200C160 128 40 128 0 200Z"
inside = lambda x, y: y < 150 - abs(x - 100) * .05 - (0 if abs(x - 100) > 60 else 0) and not (y > 140 - (1 - ((x - 100) / 100) ** 2) * 0)
inside = lambda x, y: y < (bez(*P, max(0, min(1, x / 200)))[1] - 8)
b = meadow(rng, [(30, 176), (64, 186), (140, 182), (170, 172)])
b += road("M100 150V215")
b += f'<path d="{city_d}" fill="{C["sol"]}"/>'
b += f'<g clip-path="url(#v)">' + houses(rng, inside, [bez(*P, i / 40) for i in range(41)], skip=lambda x, y: 78 < x < 122 and y > 112) + "</g>"
b += wall("M0 200C40 128 160 128 200 200")
gx, gy = bez(*P, .5)
b += gate(round(gx), round(gy) + 2)
b += shield(12, 10)
svg("ville-3-cotes-porte-route-blason_VVRV", b, clip=city_d, note= "Ville sur 3 côtés (haut, droite, gauche), porte et route vers le bas, avec blason.")
print("ok")
