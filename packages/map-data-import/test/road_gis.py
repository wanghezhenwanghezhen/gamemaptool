"""Run in the GIS environment with python test/road_gis.py."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
from road_crossings import crossing_audit

class RoadGIS(unittest.TestCase):
    def test_projected_crossings_do_not_connect(self):
        def way(name, nodes, xy, layer=0):
            return dict(id=name, nodes=nodes, xy=xy,
                        road=dict(included=True, layer=layer, level='surface' if not layer else 'bridge'))
        rows = [way('a', [1, 2], [[0, 1], [4, 1]]), way('b', [2, 3], [[4, 1], [4, 0]]),
                way('c', [4, 5], [[1, 0], [1, 2]]), way('d', [6, 7], [[2, 0], [2, 2]], 1)]
        self.assertEqual(crossing_audit(rows)['counts'],
                         {'surface-unlinked': 1, 'different-levels': 1, 'sharedNodePairs': 1})
        self.assertEqual(rows[0]['nodes'], [1, 2])

    def test_explicit_legend(self):
        with tempfile.TemporaryDirectory() as d:
            folder = Path(d)
            img = Image.new('RGB', (30, 30), 'black')
            img.paste('white', (10, 0, 20, 30))
            png = folder/'plan.png'
            img.save(png)
            cfg = dict(frame=[0, 0, 30, 30], grid=[3, 3], unitsPerCell=5,
                       palette={'single':[0,0,0], 'main':[255,255,255], 'blank':[60,60,60]},
                       annotations=[], roadLegend={'main':dict(rank=4, widthU=5, evidence='signed plan', reviewer='fixture')})
            cal = folder/'cfg.json'
            out = folder/'out.json'
            def run():
                cal.write_text(json.dumps(cfg))
                return subprocess.run([sys.executable, str(ROOT/'scripts/map_data_import.py'), 'plan-image',
                                       '--input', str(png), '--out', str(out), '--map-id', 'example',
                                       '--calibration', str(cal), '--draft-height','2'], capture_output=True)
            p = run()
            self.assertEqual(p.returncode, 0, p.stderr)
            roads = json.loads(out.read_text('utf8'))['roads']
            self.assertTrue(roads)
            self.assertTrue(all(r['road']['rank']==4 and r['road']['widthU']==5 for r in roads))
            out.unlink()
            del cfg['roadLegend']['main']['evidence']
            self.assertNotEqual(run().returncode, 0)

if __name__=='__main__':
    unittest.main()
