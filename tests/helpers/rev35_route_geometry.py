"""Independent route audit for R35 synthetic clipping/access cases.
GEOS geometry and PROJ geodesic lengths; no JS engine functions are imported.
"""
from pathlib import Path
import json, math, sys
from shapely.geometry import shape, Point, LineString, Polygon
from shapely.ops import transform, unary_union
from pyproj import Geod

cases = {c['id']: c for c in json.loads(Path(sys.argv[1]).read_text())}
routes = json.loads(Path(sys.argv[2]).read_text())
earth = Geod(a=6371000, b=6371000)
rows = []
for route in routes:
    c = cases[route['id']]
    row = {'id': route['id'], 'building': route['index'], 'passed': False}
    try:
        o = c['options']; projection = c['projection']
        def metric(x, y, z=None):
            return ((x-projection['lon'])*projection['m']*math.cos(math.radians(projection['lat'])),
                    (y-projection['lat'])*projection['m'])
        def parts(g):
            return [g] if g.geom_type == 'Polygon' else list(g.geoms)
        aois = [shape(f['geometry']) for f in c['data']['aoi']['features']]
        aoi = unary_union(aois)
        wet = unary_union([shape(f['geometry']) for f in c['data']['flood']['features']])
        blocks = [shape(f['geometry']) for f in c['data']['blocks']['features']]
        mblocks = [transform(metric, g) for g in blocks]
        def inside(p, geoms):
            q = Point(p)
            return any(Polygon(poly.exterior).covers(q) and
                       not any(Polygon(h).covers(q) for h in poly.interiors)
                       for geom in geoms for poly in parts(geom))
        path = route['path']
        origin = shape(c['data']['buildings']['features'][route['index']]['geometry'])
        assert origin.intersects(wet), 'Assigned origin footprint does not intersect flood'
        assert inside(path[0], aois) and inside(path[-1], aois), 'Access endpoint outside AOI/hole'
        assert not wet.intersects(Point(path[-1])), 'Destination intersects wet geometry'
        if 'eligible' in c['data']:
            assert inside(path[-1], [shape(f['geometry']) for f in c['data']['eligible']['features']]), 'Destination not eligible'
        total_length = wet_length = 0.0
        seen_wet = wet.covers(Point(path[0])); left_wet = False; reentry = False; touched = False
        for a, b in zip(path, path[1:]):
            if a == b:
                touched |= wet.intersects(Point(a))
                continue
            segment = LineString([a, b])
            local = transform(metric, segment)
            assert aoi.buffer(1e-11).covers(segment), 'Route leaves AOI or crosses hole'
            assert not any(local.distance(q) <= 15-1e-7 if q.geom_type == 'Point'
                           else segment.intersects(original)
                           for original, q in zip(blocks, mblocks)), 'Route intersects a declared obstruction'
            intersection = segment.intersection(wet)
            intersects = not intersection.is_empty
            if o['excludeFlood']:
                assert not intersects, 'Excluded flood remains in route'
            touched |= intersects
            distance = earth.inv(*a, *b)[2]
            total_length += distance
            if not intersection.is_empty:
                wet_length += distance * intersection.length / segment.length
            cuts = {0.0, 1.0}
            intersection_boundary = segment.intersection(wet.boundary)
            def endpoints(g):
                if g.is_empty:
                    return []
                if g.geom_type == 'Point':
                    return [g]
                if g.geom_type == 'LineString':
                    return [Point(g.coords[0]), Point(g.coords[-1])]
                return [p for member in g.geoms for p in endpoints(member)]
            for p in endpoints(intersection_boundary):
                cuts.add(segment.project(p, normalized=True))
            cuts = sorted(cuts)
            for low, high in zip(cuts, cuts[1:]):
                if high-low < 1e-11:
                    continue
                is_wet = wet.covers(segment.interpolate((low+high)/2, normalized=True))
                if is_wet:
                    reentry |= left_wet
                    seen_wet = True
                elif seen_wet:
                    left_wet = True
        assert abs(total_length/o['speed'] - route['seconds']) < .002, 'Duration disagrees with full geometry'
        assert bool(touched) == route['intersects'], 'Flood-intersection flag disagrees'
        assert bool(reentry) == route['reenters'], 'Flood-reentry flag disagrees'
        assert abs(wet_length-route['wetMeters']) < .002, 'Wet-length metric disagrees'
        row.update(passed=True, seconds_error=abs(total_length/o['speed']-route['seconds']),
                   wet_length_error=abs(wet_length-route['wetMeters']),
                   reenters=reentry, intersects=touched)
    except Exception as error:
        row['error'] = str(error)
        row['route'] = route
    rows.append(row)
report = {'method': 'GEOS full line/area intersections and PROJ spherical lengths; no JS helpers',
          'routes': len(rows), 'passed': sum(r['passed'] for r in rows),
          'failed': sum(not r['passed'] for r in rows),
          'reenteringRoutes': sum(r.get('reenters', False) for r in rows), 'rows': rows}
print(json.dumps(report, allow_nan=False))
