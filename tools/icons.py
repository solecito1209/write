"""Genera los iconos de Write. Uso: python tools/icons.py (solo biblioteca estándar)."""
import math, pathlib, struct, zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
STOPS = [(0.0, (91, 76, 245)), (0.5, (209, 64, 200)), (1.0, (255, 150, 60))]


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def gradient(t):
    for (p0, c0), (p1, c1) in zip(STOPS, STOPS[1:]):
        if t <= p1:
            return mix(c0, c1, (t - p0) / (p1 - p0))
    return STOPS[-1][1]


def bezier(p, n=60):
    out = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        out.append(tuple(u**3 * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t**3 * p[3][k] for k in (0, 1)))
    return out


# Trazo de tinta que sale de la punta del lápiz.
INK = bezier([(.33, .70), (.44, .88), (.55, .64), (.64, .76)]) + bezier([(.64, .76), (.71, .85), (.78, .80), (.82, .74)])


def segment_distance(x, y, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = dx * dx + dy * dy
    t = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / length)) if length else 0
    return math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)


def color_at(x, y, ink_near):
    color = gradient((x + y) / 2)
    # Brillo suave arriba a la izquierda.
    color = mix(color, (255, 255, 255), max(0, .28 - math.hypot(x - .2, y - .12) * .45))
    if ink_near and min(segment_distance(x, y, a, b) for a, b in zip(INK, INK[1:])) < .027:
        color = (255, 255, 255)

    # Lápiz: coordenadas a lo largo (u, desde la punta) y a lo ancho (v).
    tip, angle = (.31, .69), math.radians(-48)
    dx, dy = x - tip[0], y - tip[1]
    u = dx * math.cos(angle) + dy * math.sin(angle)
    v = -dx * math.sin(angle) + dy * math.cos(angle)
    half = .092
    if 0 <= u <= .15 and abs(v) <= half * u / .15:
        return (45, 35, 80) if u < .052 else (255, 214, 170)
    if .15 < u <= .50 and abs(v) <= half:
        return (255, 196, 30) if v > .031 else (255, 255, 255) if v < -.031 else (255, 224, 80)
    if .50 < u <= .56 and abs(v) <= half:
        return (225, 228, 240)
    if .56 < u <= .64:
        r = .04
        cu = min(u, .64 - r)
        cv = max(-half + r, min(half - r, v))
        if math.hypot(u - cu, v - cv) <= r or (u <= .64 - r and abs(v) <= half):
            return (255, 110, 150)
    return color


def png(size, path, samples=3):
    rows = bytearray()
    for py in range(size):
        rows.append(0)
        for px in range(size):
            total = [0, 0, 0]
            for i in range(samples):
                for j in range(samples):
                    x = (px + (i + .5) / samples) / size
                    y = (py + (j + .5) / samples) / size
                    c = color_at(x, y, .28 < x < .87 and .62 < y < .90)
                    for k in range(3):
                        total[k] += c[k]
            rows.extend(round(t / samples**2) for t in total)

    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))

    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0))
                     + chunk(b'IDAT', zlib.compress(bytes(rows), 9)) + chunk(b'IEND', b''))


for size in (180, 512):
    png(size, ROOT / f'icon-{size}.png')
    print('icon', size)
