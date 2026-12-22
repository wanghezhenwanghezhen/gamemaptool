"""Portable city survey & design. All coordinates below are game road tiles unless marked M."""

import collections as C
import hashlib
import json
import math
import random
import sys
from pathlib import Path
from statistics import median
from shapely.geometry import shape, MultiPoint, Polygon
from shapely.ops import unary_union
from shapely import contains_xy, prepare


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def load(path):
    return json.loads(Path(path).read_text("utf-8-sig"))


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def save(name, data):
    with (out / name).open("x", encoding="utf8") as f:
        json.dump(data, f, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def mid(p):
    x, y, w, h = p["rect"]
    return (x + w / 2, y + h / 2)


def role(p):
    t = p["rawTags"]
    b = t.get("building")
    if (
        not p.get("rect")
        or b in ("shed", "hut", "no", "construction", "wall", "garage", "garages", "roof", "ruins")
        or t.get("building:part") not in (None, "no")
        or p.get("role") == "site"
    ):
        return None
    if (
        t.get("shop") not in (None, "no", "vacant")
        or b in ("retail", "supermarket", "kiosk")
        or t.get("amenity") in ("restaurant", "fast_food", "marketplace", "cafe", "bar")
    ):
        return "商店"
    if p["name"] != p["id"] and (
        t.get("heritage")
        or t.get("historic") not in (None, "no")
        or b in ("castle", "palace", "temple", "cathedral", "train_station", "gatehouse", "church")
        or t.get("tourism") in ("attraction", "museum", "gallery")
    ):
        return "名片"
    if b in ("house", "apartments", "detached", "residential", "bungalow", "terrace", "dormitory"):
        return "居住"
    if b in ("school", "public", "library", "hospital", "university", "civic", "sports_hall") or t.get(
        "amenity"
    ) in (
        "school",
        "library",
        "college",
        "university",
        "clinic",
        "community_centre",
        "hospital",
        "post_office",
    ):
        return "服务"


def quality(p):
    x, y, w, h = p["rect"]
    return (
        1.6 * (p["name"] != p["id"])
        + 0.7 * (p["heightSource"] == "osm.height")
        + 0.35 * (p["heightSource"] == "inferred.levels")
        + min(1.5, math.log1p(w * h) / 6)
        + 0.75 * any(k in p["rawTags"] for k in ("historic", "shop", "heritage", "amenity"))
    )


def summary(p):
    return dict(
        id=p["id"],
        name=p["name"],
        role=role(p),
        xyM=list(map(round, mid(p))),
        tags={
            k: v
            for k, v in p["rawTags"].items()
            if k
            in (
                "name",
                "building",
                "tourism",
                "shop",
                "amenity",
                "heritage",
                "historic",
                "building:levels",
                "height",
            )
        },
    )


def survey():
    rows = sorted(parcels.values(), key=lambda p: (-quality(p), p["id"]))
    roles = C.Counter(role(p) for p in rows)
    ranked = C.Counter()
    for i in roads:
        line = ways[i]
        name = line["tags"].get("name")
        if name:
            ranked[name] += sum(math.dist(a, b) for a, b in zip(line["xy"], line["xy"][1:]))
    centers = []
    for p in rows:
        if role(p) != "商店":
            continue
        xy = mid(p)
        if all(math.dist(xy, c["xyM"]) > radius for c in centers):
            centers.append(summary(p))
        if len(centers) >= 8:
            break
    info = dict(
        schema="city-survey/1",
        city=src["title"],
        **binding,
        counts={k or "未判": v for k, v in roles.items()},
        candidates=[summary(p) for p in rows if role(p) or p["name"] != p["id"]],
        bridgeWays=[
            dict(id=i, name=ways[i]["tags"].get("name", i))
            for i in roads
            if ways[i]["tags"].get("bridge") not in (None, "no")
        ],
        streets=[dict(name=n, lengthM=round(length)) for n, length in ranked.most_common()],
        landscapes=[{k: f[k] for k in ["id", "name", "kind", "areaM2"]} for f in landscape],
        separatedStoreCandidates=centers,
    )
    save("survey.json", info)
    # Defaults are proposals. A name or a high score alone cannot ratify an identity.
    n = max(1, min(150, sum(roles[k] for k in kinds) // 3))
    draft = dict(
        schema="city-design/1",
        **binding,
        title=src["title"],
        author="rules",
        reason="自动基线，城市重点与跨越关系待审",
        structure="districts",
        story=[],
        highlights=[],
        markets=[],
        exclude=[],
        crossings=[],
        forms={},
        quotas={k: min(roles[k], max(1, round(n * w))) for k, w in zip(kinds, [0.18, 0.33, 0.28, 0.21])},
        grid=[270, 290],
        metersPerCell=3,
        spacing=7,
        maxGap=6,
        eventsPerKind=16,
        seed=20261221,
    )
    save("brief.json", draft)
    return info["counts"]


def check_brief(b):
    b.setdefault("forms", {})
    forms = {
        "公共组团",
        "站房双翼",
        "台阶柱廊",
        "圆形层台",
        "椭圆穹顶",
        "门楼台基",
        "重檐台基",
        "退台商厦",
        "院落",
        "沿街店面",
    }
    require(
        isinstance(b["forms"], dict)
        and all(i in parcels and form in forms for i, form in b["forms"].items()),
        "Unknown form or object",
    )
    allowed = (
        set(binding)
        | {"forms"}
        | set(
            "author reason title schema structure story highlights markets exclude crossings quotas grid metersPerCell spacing maxGap eventsPerKind seed".split()
        )
    )
    require(
        set(b) == allowed and b["schema"] == "city-design/1",
        "Unknown/missing design keys: " + str(set(b) ^ allowed),
    )
    require(all(b[k] == v for k, v in binding.items()), "Stale source or road view binding")
    require(
        all(isinstance(b[k], str) and b[k].strip() for k in ("title", "author", "reason")),
        "Missing decision author, title or basis",
    )
    require(b["structure"] in ("north-south", "east-west", "districts", "coastal"), "Unsupported structure")
    require(
        set(b["quotas"]) == set(kinds)
        and all(type(n) == int and 0 <= n <= 300 for n in b["quotas"].values())
        and 1 <= sum(b["quotas"].values()) <= 400,
        "Invalid building budget",
    )
    require(
        len(b["grid"]) == 2 and all(type(v) == int and 90 <= v <= 400 and v % 5 == 0 for v in b["grid"]),
        "Grid must be 90..400 and divisible by 5",
    )
    require(
        type(b["metersPerCell"]) in (int, float) and 0.25 <= b["metersPerCell"] <= 100,
        "Invalid metres per cell",
    )
    for k, lo, hi in [
        ("spacing", 5, 14),
        ("maxGap", 2, 20),
        ("eventsPerKind", 0, 60),
        ("seed", 0, 2**32 - 1),
    ]:
        require(type(b[k]) == int and lo <= b[k] <= hi, "Invalid " + k)
    seen = set()
    for key in ("story", "highlights", "markets", "exclude"):
        require(isinstance(b[key], list), "Expected array " + key)
        for i in b[key]:
            require(i in parcels and i not in seen, "Unknown/duplicate object " + str(i))
            seen.add(i)
    require(
        len(b["story"]) + len(b["highlights"]) <= b["quotas"]["名片"]
        and len(b["markets"]) <= b["quotas"]["商店"],
        "Anchor count exceeds budget",
    )
    if b["structure"] in ("north-south", "east-west"):
        require(len(b["story"]) >= 2, "Linear procession requires at least two story IDs")
    require(
        isinstance(b["crossings"], list)
        and all(i in roads and ways[i]["tags"].get("bridge") not in (None, "no") for i in b["crossings"]),
        "Only identified bridge ways can cross water",
    )


D = [(0, -1), (1, 0), (0, 1), (-1, 0)]


def plus(a, b):
    return a[0] + b[0], a[1] + b[1]


def key(a):
    return "%d,%d" % a


def center(p):
    return [(v + 0.5) * 5 for v in p]


def unit(r):
    return [v * 5 for v in r]


def boxcells(r):
    x, y, w, h = r
    return {(i, j) for i in range(x, x + w) for j in range(y, y + h)}


def components(points):
    todo = set(points)
    while todo:
        p = min(todo)
        todo.remove(p)
        q = [p]
        for v in q:
            for d in D:
                u = plus(v, d)
                if u in todo:
                    todo.remove(u)
                    q.append(u)
        yield set(q)


def distances(starts):
    q = list(starts)
    ds = dict.fromkeys(q, 0)
    for v in q:
        for u in adj[v]:
            if u not in ds:
                ds[u] = ds[v] + 1
                q.append(u)
    return ds


def route(a, b):
    ds = distances([b])
    path = [a]
    while path[-1] != b:
        path.append(min(adj[path[-1]], key=ds.get))
    return list(map(key, path))


def extent(values):
    x = sorted(values)
    skip = int(len(x) * 0.005)
    return x[skip], x[-skip - 1]


def project(p):
    return tuple(round(2 + (p[j] - lo[j]) * scale[j], 4) for j in range(2))


def tiles(a, b):
    steps = max(1, math.ceil(math.dist(a, b) * 1.5))
    for z in range(steps + 1):
        yield tuple(round(a[k] + (b[k] - a[k]) * z / steps) for k in range(2))


def in_frame(p):
    return 1 <= p[0] < W - 1 and 1 <= p[1] < H - 1


def raster():
    samples = C.defaultdict(list)
    hist = [C.Counter(), C.Counter()]
    bridges = set()
    for i, r in roads.items():
        if i not in cfg["crossings"] and (r.get("level", "surface") != "surface" or r.get("layer", 0) != 0):
            continue
        pts = list(map(project, ways[i]["xy"]))
        for a, b in zip(pts, pts[1:]):
            dim = int(abs(a[0] - b[0]) > abs(a[1] - b[1]))
            for v in tiles(a, b):
                if not in_frame(v):
                    continue
                samples[v].append(i)
                hist[dim][v[dim]] += 1 + min(r["widthM"], 40) * 0.1 + r["rank"]
                if i in cfg["crossings"]:
                    bridges.add(v)
    require(samples, "No usable surface roads in the buildable area")
    nature = {}
    # The gameplay mask samples each tile at its centre, never fabricating a bridge.
    for f in sorted(landscape, key=lambda a: (a["kind"] == "water", a["areaM2"])):
        poly = shape(f["geometry"])
        a, b, c, d = poly.bounds
        left, top = project((a, b))
        right, bottom = project((c, d))
        prepare(poly)
        for x in range(max(1, math.ceil(left)), min(W - 1, math.floor(right) + 1)):
            for y in range(max(1, math.ceil(top)), min(H - 1, math.floor(bottom) + 1)):
                if contains_xy(poly, lo[0] + (x - 2) / scale[0], lo[1] + (y - 2) / scale[1]):
                    nature[(x, y)] = f
    return samples, hist, nature, bridges


def rail_positions(dim, spacing):
    length = (W, H)[dim]
    locks = []
    front = sorted(set(round(pos[i][dim]) for i in cfg["markets"]))
    if axis == dim:
        locks.append(round(median(pos[i][dim] for i in cfg["story"])))
    elif axis is not None and front:
        locks.append(round(median(pos[i][dim] for i in cfg["markets"])))
    for n in front if axis == dim or axis is None else []:
        if all(abs(n - v) >= 4 for v in locks):
            locks.append(n)
    rails = {2, length - 3}
    for v in locks:
        if min(abs(v - n) for n in rails) >= 4:
            rails.add(v)
    # Subdivide the longest remaining gap, balancing the two sides against local street concentration.
    while True:
        a, b = max(zip(sorted(rails), sorted(rails)[1:]), key=lambda r: r[1] - r[0])
        if b - a <= spacing + 1:
            break
        candidates = range(a + 4, b - 3)
        if not candidates:
            break
        pick = max(candidates, key=lambda n: math.log1p(hist[dim][n]) - 0.36 * abs(n - (a + b) / 2))
        rails.add(pick)
    return sorted(rails)


def mesh(spacing):
    rails = [rail_positions(k, spacing) for k in (0, 1)]
    raw = {p for p in domain if p[0] in rails[0] or p[1] in rails[1]}
    # Stitch short interruptions along shorelines. Never draw a straight connection across blocked water.
    blocked = water - bridges
    wet = raw & blocked
    raw -= blocked
    for dim, columns in enumerate(rails):

        def pt(col, n):
            return (col, n) if dim == 0 else (n, col)

        for col in columns:
            for n in sorted(v[1 - dim] for v in wet if v[dim] == col):
                if pt(col, n - 1) not in raw:
                    continue
                end = n
                while pt(col, end) in wet:
                    end += 1
                if end - n > spacing or pt(col, end) not in raw:
                    continue
                paths = []
                for turn in (1, -1, 2, -2):
                    if any(abs(col + turn - j) < 3 for j in columns if j != col):
                        continue
                    for uPad, vPad in ((0, 0), (0, 1), (1, 0), (1, 1)):
                        a, b = n - 1 - uPad, end + vPad
                        if pt(col, a) not in raw or pt(col, b) not in raw:
                            continue
                        bend = {pt(col + turn, j) for j in range(a, b + 1)}
                        bend.update(
                            pt(j, k)
                            for j in range(min(col, col + turn), max(col, col + turn) + 1)
                            for k in (a, b)
                        )
                        if not bend <= domain - blocked:
                            continue
                        cut = {pt(col, k) for k in range(a + 1, b)} & raw
                        if any(p[1 - dim] in rails[1 - dim] for p in cut):
                            continue
                        merged = (raw - cut) | bend
                        if any(
                            all((x + i, y + j) in merged for i in (0, 1) for j in (0, 1))
                            for u, v in bend
                            for x in (u - 1, u)
                            for y in (v - 1, v)
                        ):
                            continue
                        paths.append((len(bend - raw) + 0.2 * len(bend - samples.keys()), bend, cut))
                if paths:
                    _, bend, cut = min(paths, key=lambda a: a[0])
                    raw = (raw - cut) | bend
    # Retain cycle-supported streets; only accepted bridge tiles may span a sampled water cell.
    while True:
        leaves = {v for v in raw if sum(plus(v, d) in raw for d in D) < 2}
        if not leaves:
            break
        raw -= leaves
    parts = sorted(components(raw), key=len, reverse=True)
    require(parts, "No closed street block. Widen the extract, review bridges or change spacing.")
    cells = parts[0]
    blocks = [b for b in components(board - cells) if (0, 0) not in b]
    land = set.union(*blocks) if blocks else set()
    graph = {p: [plus(p, d) for d in D if plus(p, d) in cells] for p in sorted(cells)}
    return graph, blocks, land, rails, len(parts) - 1


def prepare_grid():
    global \
        samples, \
        hist, \
        nature, \
        water, \
        bridges, \
        board, \
        domain, \
        adj, \
        blocks, \
        inside, \
        rails, \
        axisLine, \
        marketLines
    samples, hist, nature, bridges = raster()
    water = {p for p, f in nature.items() if f["kind"] == "water"}
    board = boxcells([0, 0, W, H])
    # Bound roads to an occupied envelope. Coast mode follows the local distribution more tightly.
    hull = MultiPoint([p for p in pos.values() if in_frame(p)] or list(samples)).convex_hull.buffer(2.5)
    prepare(hull)
    domain = {p for p in board if in_frame(p) and contains_xy(hull, *p)}
    if cfg["structure"] == "coastal":
        nearby = {plus(p, (i, j)) for p in samples for i in range(-3, 4) for j in range(-3, 4)}
        domain &= nearby
    # Solve several nearby densities on identical inputs. Prefer low anchor detour at a bounded road cost.
    best = None
    for spacing in sorted({max(5, cfg["spacing"] - 1), cfg["spacing"], min(14, cfg["spacing"] + 1)}):
        try:
            adj, blocks, inside, rails, dropped = mesh(spacing)
        except ValueError as err:
            trials.append(dict(spacing=spacing, skip=str(err)))
            continue
        points = [min(adj, key=lambda p: math.dist(pos[i], p)) for i in cfg["story"] + cfg["markets"]]
        walk = points[: len(cfg["story"])]
        steps = sum(distances([a])[b] for a, b in zip(walk, walk[1:]))
        miss = sum(math.dist(pos[i], p) for i, p in zip(cfg["story"] + cfg["markets"], points))
        ratio = len(adj) / len(domain)
        coverage = len(inside | set(adj)) / len(domain)
        score = round(
            coverage * 95
            - abs(ratio - 0.31) * 68
            - 0.12 * steps
            - miss
            - abs(spacing - cfg["spacing"]) * 1.1
            - dropped * 2,
            3,
        )
        trials.append(
            dict(
                spacing=spacing,
                coverage=round(coverage, 3),
                score=score,
                tiles=len(adj),
                provisionalSteps=steps,
                omittedComponents=dropped,
            )
        )
        if not best or score > best[0]:
            best = (score, adj, blocks, inside, rails, spacing, dropped)
    require(best, "Could not form a connected city network")
    _, adj, blocks, inside, rails, win, lost = best
    for v in trials:
        v["selected"] = v["spacing"] == win
    if lost:
        warnings.append("隔离路网未纳入主图，需复核桥位与连通性 " + str(lost))
    axisLine = (
        None
        if axis is None
        else min(rails[axis], key=lambda n: abs(n - median(pos[i][axis] for i in cfg["story"])))
    )
    marketLines = []
    for i in cfg["markets"]:
        d = 0 if axis is None else axis
        marketLines.append((d, min(rails[d], key=lambda v: abs(v - pos[i][d])), pos[i][1 - d]))
    require(inside, "No enclosed plots")


def road_class(p):
    if p in bridges and p in water:
        return "桥"
    if axis is not None and p[axis] == axisLine:
        return "轴"
    if any(n == p[j] and abs(p[1 - j] - y) <= cfg["spacing"] * 1.5 for j, n, y in marketLines):
        return "市"
    if axis is not None and p[1 - axis] == crossLine:
        return "横"
    if any(plus(p, d) not in inside and plus(p, d) not in adj for d in D):
        return "环"
    return "干" if max((roads[i]["rank"] for i in samples.get(p, [])), default=0) >= 3 else "巷"


def graph_rows():
    rs = []
    stations = []
    network = []
    for p, nbr in adj.items():
        near = p if p in samples else min(samples, key=lambda v: math.dist(v, p))
        matches = samples[near]
        if p in water:
            matches = [i for i in matches if i in cfg["crossings"]]
        i = max(matches, key=lambda i: (roads[i]["rank"], roads[i]["widthM"], i))
        r = roads[i]
        name = ways[i]["tags"].get("name") or i
        cat = road_class(p)
        ident = "tile/" + key(p)
        detail = dict(
            r,
            id=ident,
            sourceRoad=i,
            sourceWidthM=r["widthM"],
            sourceWidthBasis=r["widthBasis"],
            widthM=5 * cfg["metersPerCell"],
            widthBasis="game-grid",
            designClass=cat,
            corridor=name,
            relation="sampled" if p == near else "design-link",
            offsetTiles=round(math.dist(p, near), 2),
        )
        rs.append(dict(id=ident, rect=unit([*p, 1, 1]), color=r["color"], road=detail))
        stations.append(
            dict(
                id=key(p),
                x=p[0],
                y=p[1],
                next=list(map(key, nbr)),
                kind=cat,
                roadName=name,
                sourceRoad=i,
                ports="".join(k for k, d in zip("NESW", D) if plus(p, d) in adj),
            )
        )
        for q in nbr:
            if p < q:
                network.append(
                    dict(
                        id="edge/" + key(p) + "_" + key(q),
                        nodes=[key(p), key(q)],
                        xy=[center(p), center(q)],
                        tags={"highway": "pedestrian"},
                    )
                )
    return rs, stations, network


def district(p):
    return ("西" if p[0] < W / 2 else "东") + ("北" if p[1] < H / 2 else "南")


def options(g, kind, pin):
    sizes = [(3, 3), (3, 2), (2, 3), (2, 2)] if kind in ("名片", "居住") else [(2, 2), (3, 2), (2, 3)]
    for w, h in sizes + [(2, 1), (1, 2), (1, 1)]:
        for a, b in D:
            x, y = g
            r = (
                x + (1 if a == 1 else -w if a == -1 else -(w // 2)),
                y + (1 if b == 1 else -h if b == -1 else -(h // 2)),
                w,
                h,
            )
            part = boxcells(r)
            if part <= inside and not (part & used or part & water) and (pin or not part & parks):
                yield r


def best_slot(g, kind, pin=False):
    return next(options(g, kind, pin), None)


def source_recipe(p, r):
    """Place imported convex pieces as one entity. Never fit by stretching or rotating."""
    x, y, w, h = unit(r)
    k = cfg["metersPerCell"]
    geom = p.get("geometry")
    pieces = p.get("members", [])
    if not geom or not pieces:
        return None, "missing-source"
    poly = shape(geom)
    if poly.is_empty or not poly.is_valid or poly.geom_type not in ("Polygon", "MultiPolygon"):
        return None, "invalid-source"
    if poly.geom_type == "MultiPolygon" and len(poly.geoms) != 1:
        return None, "multiple-footprints"
    left, top, right, bottom = poly.bounds
    if right - left > w * k + 1e-7 or bottom - top > h * k + 1e-7:
        return None, "plot-too-small"
    ox, oy = x + w / 2 - (left + right) / (2 * k), y + h / 2 - (top + bottom) / (2 * k)
    height = p.get("height")
    z = (height if height and height > 0 else 6) / k
    result, cells, ids = [], [], set()
    for m in pieces:
        pts = m.get("outlineXY") or []
        if (m.get("role") != "building" or m.get("group") != p["id"] or len(pts) < 3
                or not m.get("id") or m["id"] in ids):
            return None, "invalid-members"
        ids.add(m["id"])
        cell = Polygon(pts)
        if not cell.is_valid or not cell.equals(cell.convex_hull):
            return None, "invalid-members"
        cells.append(cell)
        loop = [[a / k + ox, b / k + oy] for a, b in pts]
        a, b, c, d = cell.bounds
        result.append(dict(id=m["id"], name=p["name"], group=p["id"], role="building",
                           rect=[a / k + ox, b / k + oy, (c - a) / k, (d - b) / k],
                           outlineXY=loop, rings=[[[u, v, t] for u, v in loop] for t in (0, z)],
                           base=0, height=z, heightSource=p["heightSource"] if height and height > 0
                           else "design.placeholder", color="#fcfcf8"))
    if not math.isclose(sum(cell.area for cell in cells), poly.area) or not unary_union(cells).equals(poly):
        return None, "incomplete-members"
    return (z, result, "OSM 原轮廓"), [ox, oy]


def recipe(p, r, kind):
    if p["id"] not in cfg.get("forms", {}):
        fitted, why = source_recipe(p, r)
        if fitted:
            return fitted
        # Keep the station, reserve a protected site, never invent a replacement building.
        return 0, [dict(id=p["id"] + "/reserved", group=p["id"], role="site", protected=True,
                        name=p["name"], rect=unit(r), height=0, color="#dadad4")], "待复核 · " + why
    # Explicit game forms are illustrative and may intentionally use several masses.
    x, y, w, h = unit(r)
    model = cfg["forms"][p["id"]]
    nominal = {"名片": 6.8, "居住": 3.1, "服务": 4, "商店": 3.6}[kind]
    if p["id"] in cfg["story"]:
        nominal = 8.5
    if model == "退台商厦":
        nominal = 5.5
    height = p.get("height") if p.get("heightSource") in ("osm.height", "inferred.levels") else None
    z = round(
        nominal if not height else max(nominal * 0.73, min(nominal * 1.34, height / cfg["metersPerCell"])), 2
    )
    ms = []

    def box(u, v, a, b, top, base=0, rings=None):
        q = dict(
            id=p["id"] + "/" + str(len(ms)),
            group=p["id"],
            name=p["name"],
            role="building",
            rect=[x + w * u, y + h * v, w * a, h * b],
            base=z * base,
            height=z * (top - base),
            color="#fcfcf8",
        )
        if rings:
            q["rings"] = []
            for H, scale in rings:
                if model in ("圆形层台", "椭圆穹顶"):
                    t = [
                        (
                            0.5 + math.cos(j * math.pi / 10) * a * scale / 2,
                            0.5 + math.sin(j * math.pi / 10) * b * scale / 2,
                        )
                        for j in range(20)
                    ]
                else:
                    t = [
                        (0.5 + du * a * scale / 2, 0.5 + dv * b * scale / 2)
                        for du, dv in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
                    ]
                q["rings"].append([[x + w * U, y + h * V, H * z] for U, V in t])
        ms.append(q)

    if model in ("门楼台基", "重檐台基"):
        box(0.04, 0.1, 0.92, 0.8, 0.26)
        box(0.16, 0.24, 0.68, 0.52, 0.61, 0.26)
        box(0.05, 0.13, 0.9, 0.74, 0.77, 0.61, [(0.61, 1), (0.77, 0.63)])
        box(0.27, 0.31, 0.46, 0.38, 0.85, 0.77)
        box(0.17, 0.21, 0.66, 0.58, 1, 0.85, [(0.85, 1), (1, 0.37)])
    elif model == "圆形层台":
        for a, b, v, k in [
            (0, 0.18, 0.98, 0.85),
            (0.18, 0.5, 0.76, 0.57),
            (0.50, 0.76, 0.58, 0.57),
            (0.76, 1, 0.43, 0.12),
        ]:
            box((1 - v) / 2, (1 - v) / 2, v, v, b, a, [(a, v / v), (b, k)])
    elif model == "椭圆穹顶":
        box(0.04, 0.1, 0.92, 0.8, 1, 0, [(0, 1), (0.35, 0.96), (0.68, 0.78), (0.9, 0.48), (1, 0.15)])
    elif model == "院落":
        box(0.06, 0.06, 0.88, 0.25, 1)
        box(0.06, 0.32, 0.2, 0.59, 0.7)
        box(0.74, 0.32, 0.2, 0.59, 0.7)
        box(0.28, 0.74, 0.43, 0.17, 0.56)
    elif model == "退台商厦":
        box(0.06, 0.06, 0.88, 0.88, 0.48)
        box(0.06, 0.06, 0.65, 0.88, 0.76, 0.48)
        box(0.06, 0.06, 0.65, 0.61, 1, 0.76)
    elif model in ("台阶柱廊", "站房双翼"):
        box(0.05, 0.1, 0.9, 0.8, 0.26)
        box(0.07, 0.14, 0.86, 0.5, 0.84, 0.26)
        box(0.25, 0.2, 0.5, 0.58, 1, 0.84)
        for j in range(6):
            box(0.14 + j * 0.135, 0.69, 0.05, 0.06, 0.84, 0.26)
        if model == "站房双翼":
            for j in (0.08, 0.75):
                box(j, 0.15, 0.16, 0.44, 1, 0.84)
    elif model == "公共组团":
        box(0.07, 0.09, 0.85, 0.52, 1)
        box(0.07, 0.62, 0.34, 0.29, 0.63)
        box(0.68, 0.62, 0.24, 0.29, 0.63)
    else:
        box(0.06, 0.07, 0.88, 0.71, 1)
        box(0.06, 0.78, 0.88, 0.15, 0.55)
    return z, ms, model


def place(i, kind, g, r, reason, priority):
    p = parcels[i]
    require(
        i not in chosen and g not in gates and boxcells(r) <= inside - used - water, "Conflicting placement"
    )
    gates[g] = kind
    used.update(boxcells(r))
    chosen.add(i)
    names.add(p["name"])
    z, ms, model = recipe(p, r, kind)
    exact = model == "OSM 原轮廓"
    explicit = i in cfg.get("forms", {})
    k = cfg["metersPerCell"]
    footprint = dict(mode="source-footprint" if exact else "game-design" if explicit else "reserved",
                     geometryM=p.get("geometry"), memberIds=[m.get("id") for m in p.get("members", [])],
                     metersPerCell=k, sourceHeightM=p.get("height"), osmVersion=p.get("osmVersion"),
                     review="verify-footprint-and-site" if exact else "block-single-replacement")
    if exact:
        a, b = p["members"][0]["outlineXY"][0]
        u, v = ms[0]["outlineXY"][0]
        footprint["offsetU"] = [u - a / k, v - b / k]
    elif not explicit:
        warnings.append(i + " " + model)
    cat = {"名片": "地标建筑", "商店": "商店建筑", "居住": "居民区"}.get(kind)
    dec = dict(
        sourceId=i,
        sourceRectM=p["rect"],
        footprint=footprint,
        heightSource=p["heightSource"],
        observedUse=p.get("use"),
        observedHeightM=p.get("height") if p["heightSource"] == "osm.height" else None,
        estimatedHeightM=p.get("height") if p["heightSource"] == "inferred.levels" else None,
        role=kind,
        station=key(g),
        origin=pos[i],
        district=district(g),
        priority=priority,
        model=model,
        gameHeightU=z,
        reason=reason,
        plotRectU=unit(r),
        evidence=summary(p)["tags"],
        offsetTiles=round(math.dist(g, pos[i]), 2),
    )
    label = p["name"] if p["name"] != i else kind + " · " + i
    picked.append(
        dict(
            id=i,
            name=label,
            sourceRef=p["sourceRef"],
            rawTags=p["rawTags"],
            classification=dict(category=cat, basis={"category": "规划候选 · " + reason}) if cat else {},
            designTags=[],
            rect=unit(r),
            station=key(g),
            entranceNodes=[key(g)],
            entrance=center(g),
            use=kind,
            height=z or None,
            heightSource=ms[0]["heightSource"] if exact else "design.placeholder",
            gameDecision=dec,
            members=ms,
        )
    )
    if dec["offsetTiles"] > cfg["spacing"]:
        warnings.append("较大位置偏移 " + label + " " + str(dec["offsetTiles"]))


def anchors():
    last = None
    for field, kind, tag in [
        ("story", "名片", "剧情锚点"),
        ("markets", "商店", "商圈锚点"),
        ("highlights", "名片", "定址优先"),
    ]:
        for i in cfg[field]:
            a = pos[i]
            distFromLast = distances([last]) if last is not None else {}

            def score(p):
                cost = math.dist(p, a)
                if field == "story" and axis is not None:
                    cost += abs(p[axis] - axisLine) * 4
                    if last is not None and (p[1 - axis] - last[1 - axis]) * direction < 2:
                        cost += 20
                    if last is not None:
                        cost += 0.6 * distFromLast[p]
                if field == "markets" and road_class(p) != "市":
                    cost += 4
                return cost

            candidates = []
            for g in sorted(adj, key=score):
                if candidates and score(g) > min(c[0] for c in candidates) + 4:
                    break
                if g in gates:
                    continue
                r = best_slot(g, kind, True)
                if r:
                    candidates.append((score(g) - 0.29 * r[2] * r[3], g, r))
            require(candidates, "No room for required anchor " + i)
            _, g, r = min(candidates)
            place(i, kind, g, r, tag + " · " + cfg["reason"], tag)
            if field == "story":
                last = g


def fill():
    from heapq import nsmallest

    remain = cfg["quotas"].copy()
    for k in gates.values():
        remain[k] -= 1
    margin = cfg["spacing"] * 1.45
    choices = {}
    available = sorted(set(adj) - gates.keys())
    for kind in kinds:
        if not remain[kind]:
            continue
        pool = [i for i, p in parcels.items() if i not in chosen and i not in excluded and role(p) == kind]
        if not pool:
            continue
        qs = {i: quality(parcels[i]) for i in pool}
        for g in available:
            near = nsmallest(24, ((d - qs[i], i) for i in pool if (d := math.dist(pos[i], g)) <= margin))
            if near:
                choices[kind, g] = near
    gap = distances(gates) if gates else dict.fromkeys(adj, W + H)
    spreads = {k: distances([g for g in gates if gates[g] == k]) for k in kinds}
    counts = C.Counter((district(g), v) for g, v in gates.items())

    def offer(k, g):
        rows = choices.get((k, g))
        if not rows or g in gates:
            return
        while rows and (rows[0][1] in chosen or parcels[rows[0][1]]["name"] in names):
            rows.pop(0)
        if not rows:
            return
        if (k, g) not in slots:
            slots[k, g] = best_slot(g, k)
        r = slots[k, g]
        if r and used.intersection(boxcells(r)):
            r = slots[k, g] = best_slot(g, k)
        if r:
            a, i = rows[0]
            shops = spreads["商店"].get(g)
            value = (
                min(12, spreads[k].get(g, 12)) * 0.95
                + min(7, gap[g]) * 0.52
                - 0.65 * counts[district(g), k]
                - a
                + 0.26 * r[2] * r[3]
                - 0.9 * (len(adj[g]) > 2)
            )
            if k == "商店" and road_class(g) == "市":
                value += 4
            if k == "居住" and shops is not None:
                value -= max(0, shops - 3) * 2.8 + 0.2 * shops
            if k == "服务" and shops is not None:
                value -= max(0, shops - 6) * 0.7
            return value, i, g, r, k

    def accept(best, late):
        _, i, g, r, k = best
        style = "边缘补点" if late else "街坊补位"
        msg = style + " · " + district(g) + " · 原最近入口 " + str(gap[g]) + " 步" if gates else "首个候选"
        place(i, k, g, r, msg, style)
        remain[k] -= 1
        counts[district(g), k] += 1
        for v, d in distances([g]).items():
            gap[v] = min(gap[v], d)
            spreads[k][v] = min(spreads[k].get(v, d), d)

    slots = {}
    for k in kinds:
        reserve = min(remain[k] // 8, 5) if k != "名片" else 0
        while remain[k] > reserve:
            best = max((o for g in available if (o := offer(k, g))), default=None)
            if not best:
                break
            accept(best, False)
    # Use held slots to repair poorly served stretches first. Record every iteration.
    while sum(remain.values()):
        target = {p: d for p, d in gap.items() if d > cfg["maxGap"]}
        best = None
        cache = {}
        for k, n in remain.items():
            if not n:
                continue
            for g in available:
                o = offer(k, g)
                if not o:
                    continue
                bonus = 0
                if target and gap[g] >= 3:
                    if g not in cache:
                        reach = distances([g])
                        cache[g] = sum(max(0, d - max(cfg["maxGap"], reach[p])) for p, d in target.items())
                    bonus = cache[g] * 10
                v = (o[0] + bonus, *o[1:], bonus)
                if not best or v > best:
                    best = v
        if not best:
            break
        before = max(gap.values())
        accept(best[:-1], best[-1] > 0)
        repairs.append(dict(id=best[1], before=before, after=max(gap.values()), reduction=best[-1] / 10))
    require(gates, "No eligible building. Review tags and budget.")
    if max(gap.values()) > cfg["maxGap"]:
        warnings.append("距入口最远 " + str(max(gap.values())) + " 步，目标 " + str(cfg["maxGap"]) + " 步")
    for k, n in remain.items():
        if n:
            warnings.append(k + "缺 " + str(n) + " 处，需补数据、预算或临街空间")
    return gap


def event_sample():
    rng = random.Random(cfg["seed"])
    guard = distances([g for g in list(gates)[: len(cfg["story"])]])
    options = {}
    for g, p in zip(gates, picked):
        if gates[g] not in ("名片", "商店"):
            continue
        for v, d in distances([g]).items():
            if (
                d in (1, 2)
                and len(adj[v]) == 2
                and v not in gates
                and (d == 1 or any(a in adj[g] and a not in gates for a in adj[v]))
            ):
                options[g, v] = d, p
    result = []
    usedG = set()
    by = C.Counter()
    for j in range(cfg["eventsPerKind"]):
        for k in ("名片", "商店"):
            opts = [
                (
                    rng.random() * 1.7
                    - 0.95 * by[district(v), k]
                    - 0.35 * d
                    + 0.1 * min(guard.get(v, 10), 10),
                    g,
                    v,
                )
                for (g, v), (d, p) in options.items()
                if gates[g] == k and g not in usedG and guard.get(v, 10) >= 3
            ]
            if not opts:
                continue
            _, g, v = max(opts)
            d, p = options[g, v]
            result.append(
                dict(
                    kind="地标关" if k == "名片" else "商店关",
                    role=k,
                    station=key(v),
                    target=p["id"],
                    gate=key(g),
                    name=p["name"],
                    distance=d,
                    district=district(v),
                )
            )
            usedG.add(g)
            by[district(v), k] += 1
            for u, n in distances([v]).items():
                guard[u] = min(guard.get(u, n), n)
    for k in ("名片", "商店"):
        missing = cfg["eventsPerKind"] - sum(e["role"] == k for e in result)
        if missing:
            warnings.append(k + "关联关卡缺 " + str(missing) + " 处")
    return result


def ground():
    zones = []
    sites = []

    def label(p):
        if p in nature:
            f = nature[p]
            return f["name"], f["id"], "水面" if f["kind"] == "water" else "园林"
        if any(abs(p[j] - n) <= 2 and abs(p[1 - j] - v) < cfg["spacing"] for j, n, v in marketLines):
            return "商业街", "design", "商街"
        if axis is not None and abs(p[axis] - axisLine) <= 2:
            return "轴线留白", "design", "广场"
        return district(p) + "街坊", "design", "街坊"

    colors = {"水面": "#87bec7", "园林": "#b7d0a8", "商街": "#ebdfbf", "广场": "#eee1cf", "街坊": "#e3e9df"}
    for idx, block in enumerate(blocks):
        zones.append(
            dict(
                id=idx + 1,
                cells=sorted(block),
                plots=[p["id"] for p in picked if tuple(x // 5 for x in p["rect"][:2]) in block],
            )
        )
        free = block - used
        while free:
            x, y = min(free)
            info = label((x, y))
            w = h = 1
            while (x + w, y) in free and label((x + w, y)) == info:
                w += 1
            while all((i, y + h) in free and label((i, y + h)) == info for i in range(x, x + w)):
                h += 1
            r = x, y, w, h
            free -= boxcells(r)
            name, ref, k = info
            sites.append(
                dict(
                    id="area/" + str(len(sites)),
                    name=name,
                    rect=unit(r),
                    block=idx + 1,
                    kind=k,
                    sourceHint=ref,
                    color=colors[k],
                    members=[],
                )
            )
    for p in sorted(set(nature) - inside - set(adj)):
        f = nature[p]
        kind = "水面" if p in water else "园林"
        sites.append(
            dict(
                id="area/" + str(len(sites)),
                name=f["name"],
                rect=unit([*p, 1, 1]),
                block=None,
                kind=kind,
                sourceHint=f["id"],
                color=colors[kind],
                members=[],
            )
        )
    return zones, sites


def design():
    global axis, direction, W, H, lo, scale, pos, excluded, crossLine, parks
    check_brief(cfg)
    W, H = (v // 5 for v in cfg["grid"])
    axis = {"north-south": 0, "east-west": 1}.get(cfg["structure"])
    allxy = [mid(p) for p in parcels.values()]
    if len(allxy) < 20:
        allxy.extend(v for i in roads for v in ways[i]["xy"])
    bounds = [extent(v[j] for v in allxy) for j in range(2)]
    lo = [a for a, b in bounds]
    require(all(b > a for a, b in bounds), "No two-dimensional extent")
    scale = [(n - 5) / (b - a) for n, (a, b) in zip((W, H), bounds)]
    pos = {i: project(mid(p)) for i, p in parcels.items()}
    direction = 1
    if axis is not None and pos[cfg["story"][-1]][1 - axis] < pos[cfg["story"][0]][1 - axis]:
        direction = -1
    prepare_grid()
    crossLine = None
    if axis is not None:
        j = 1 - axis
        midline = median([pos[i][j] for i in cfg["markets"]] or [(W, H)[j] / 2])
        crossLine = min(rails[j], key=lambda n: abs(n - midline))
    parks = set(nature) - water
    excluded = set(cfg["exclude"])
    anchors()
    gap = fill()
    for i in sorted(set(cfg["forms"]) - chosen):
        warnings.append("指定造型未入选 " + i)
    events = event_sample()
    zones, sites = ground()
    rows, stations, network = graph_rows()
    for s in stations:
        p = (s["x"], s["y"])
        if p in gates:
            s.update(role=gates[p], building=next(b["id"] for b in picked if b["station"] == s["id"]))
    story = [dict(id=p["id"], name=p["name"], node=p["station"]) for p in picked[: len(cfg["story"])]]
    path = list(gates)[: len(story)]
    legs = [route(a, b) for a, b in zip(path, path[1:])]
    misses = []
    for i, p in parcels.items():
        if i not in chosen:
            why = (
                "设计排除"
                if i in excluded
                else "用途证据不足或非独立目的地"
                if not role(p)
                else "同名已选"
                if p["name"] in names
                else "超出配额、邻域或临街空间"
            )
            misses.append([i, why])
    stats = dict(
        tiles=len(adj),
        total=len(picked),
        roles=C.Counter(gates.values()),
        blocks=len(blocks),
        cycles=len(network) - len(adj) + 1,
        junctions=sum(len(r) > 2 for r in adj.values()),
        maxGap=max(gap.values()),
        storySteps=[len(p) - 1 for p in legs],
        events=C.Counter(e["role"] for e in events),
    )
    game = dict(
        policy="city",
        title=cfg["title"],
        grid=cfg["grid"],
        metersPerCell=cfg["metersPerCell"],
        stepCells=5,
        stations=stations,
        story=story,
        legs=legs,
        events=events,
        blocks=zones,
        start=picked[0]["station"],
        stats=stats,
        cityDesign=dict(
            brief=cfg,
            trials=trials,
            repairs=repairs,
            warnings=warnings,
            projection=dict(originM=lo, scale=scale, padding=2),
            rails=rails,
            axis=axisLine,
            permittedBridgeTiles=sorted(key(v) for v in water & set(adj)),
            protectedWater=sorted(key(v) for v in water),
            landscapeCount=len(landscape),
        ),
    )
    settings = dict(
        doc["settings"],
        mode="game",
        network="game",
        metersPerCell=cfg["metersPerCell"],
        origin=[0, 0],
        sourceSettings=doc["settings"],
    )
    handoff = dict(
        schema=src["schema"],
        stage="candidate",
        profileVersion="game-grid/1",
        mapId=src["mapId"] + "-city",
        title=cfg["title"],
        mapMeta=dict(src["mapMeta"], game=cfg["title"]),
        units={"horizontal": "U", "vertical": "U"},
        parcels=picked,
        sites=sites,
        roads=rows,
        source=dict(
            format="game-grid",
            network=network,
            points={},
            issues=[],
            roadSettings=settings,
            attribution=src["source"]["attribution"],
            sha256=src["source"]["sha256"],
            parentRevision=src["revision"],
            parentSha256=doc["inputSha256"],
        ),
        layout=dict(
            method="game-grid/1",
            game=game,
            placements=[dict(id=p["id"], rect=p["rect"]) for p in picked],
            unplaced=[],
        ),
    )
    save("source.json", handoff)
    save(
        "roster.json",
        dict(
            selected=[dict(name=p["name"], **p["gameDecision"]) for p in picked],
            excluded=misses,
            reasons=C.Counter(r for i, r in misses),
        ),
    )
    return stats


if __name__ == "__main__":
    action, input_path, roads_path, brief_path, folder = sys.argv[1:]
    src = load(input_path)
    doc = load(roads_path)
    out = Path(folder)
    binding = dict(revision=src["revision"], inputSha256=digest(input_path), roadsSha256=digest(roads_path))
    require(
        doc["inputSha256"] == binding["inputSha256"] and doc["revision"] == binding["revision"],
        "Changed roads",
    )
    roads = {r["id"]: r for r in doc["lines"]}
    ways = {w["id"]: w for w in src["source"]["network"]}
    parcels = {p["id"]: p for p in src["parcels"] if p.get("rect") and "rawTags" in p}
    require(roads and parcels, "Need building outlines and roads")
    landscape = src["source"]["transform"].get("landscape")
    require(landscape is not None, "Re-import osm with --landscape before city survey")
    radius = max(1, max(b - a for a, b in [extent(mid(p)[k] for p in parcels.values()) for k in (0, 1)]) / 5)
    kinds = ["名片", "商店", "居住", "服务"]
    used = set()
    chosen = set()
    names = set()
    gates = {}
    picked = []
    trials = []
    repairs = []
    warnings = []
    if action == "city-plan":
        cfg = load(brief_path)
        print(json.dumps(design()))
    else:
        print(json.dumps(survey()))
