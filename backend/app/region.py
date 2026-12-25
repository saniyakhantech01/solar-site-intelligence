from math import asin, atan2, cos, degrees, floor, hypot, radians, sin


def grid(lat, lon, radius):
    cells = {}
    for i in range(-2, 3):
        for j in range(-2, 3):
            if hypot(i, j) > 2:
                continue
            angle = atan2(j, i)
            arc = hypot(i, j) * radius / 12742
            p = radians(lat)
            a = asin(sin(p) * cos(arc) + cos(p) * sin(arc) * cos(angle))
            b = lon + degrees(
                atan2(sin(angle) * sin(arc) * cos(p), cos(arc) - sin(p) * sin(a))
            )
            x, y = round(degrees(a), 5), round((b + 180) % 360 - 180, 5)
            cells.setdefault((floor(x), floor(y)), (x, y))
    cells[floor(lat), floor(lon)] = (lat, lon)
    return list(cells.values())
