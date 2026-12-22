"""Planar crossings are evidence, not new routing nodes."""
from shapely.geometry import LineString
from shapely.strtree import STRtree


def crossing_audit(network):
    ways = [w for w in network if w['road']['included']]
    shapes = [LineString(w['xy']) for w in ways]
    index = STRtree(shapes)
    rows = []
    counts = {}
    for i, first in enumerate(shapes):
        a = ways[i]
        for j in sorted(index.query(first, predicate='intersects')):
            if j <= i:
                continue
            b = ways[j]
            shared = set(a['nodes']).intersection(b['nodes'])
            if shared:
                counts['sharedNodePairs'] = counts.get('sharedNodePairs', 0) + 1
            geom = first.intersection(shapes[j])
            points = [geom] if geom.geom_type == 'Point' else list(geom.geoms) if geom.geom_type == 'MultiPoint' else []
            shared_xy = {tuple(xy) for k, xy in zip(a['nodes'], a['xy']) if k in shared}
            for p in points:
                if (p.x, p.y) in shared_xy:
                    continue
                r, s = a['road'], b['road']
                if 'unknown' in (r['level'], s['level']):
                    kind = 'uncertain'
                elif r['layer'] != s['layer']:
                    kind = 'different-levels'
                elif r['level'] == s['level'] == 'surface':
                    kind = 'surface-unlinked'
                else:
                    kind = 'uncertain'
                rows.append(dict(a=a['id'], b=b['id'], xy=[p.x, p.y], kind=kind))
                counts[kind] = counts.get(kind, 0) + 1
    return dict(counts=counts, crossings=rows)
