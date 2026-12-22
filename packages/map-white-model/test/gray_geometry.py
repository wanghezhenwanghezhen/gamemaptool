"""Run with python test/gray_geometry.py. No Blender imports or external assets."""
from collections import Counter
from pathlib import Path
import itertools
import runpy
import unittest

api = runpy.run_path(str(Path(__file__).resolve().parents[1]/'scripts'/'gray-style.py'))


class GrayGeometry(unittest.TestCase):
    def test_auto(self):
        match = api['profile_for']
        self.assertEqual(match('massing','auto',(6,8,8)), 'lowpoly-cut')
        self.assertEqual(match('massing','auto',(3,8,8)), 'architectural-edge')
        self.assertEqual(match('massing','auto',(7,7,7)), 'soft-miniature')
        self.assertEqual(match('wood','door',(1,1,2)), 'architectural-edge')
        self.assertEqual(match('wood','post',(1,1,2)), 'soft-miniature')

    def test_winding_bounds_and_budget(self):
        # Vary the physical width, height ratio, distance, strength and module pitch.
        for params, size, distance, strength in itertools.product(
                api['SHAPES'].values(),[(6,8,8),(1,.2,.1),(4,4,40),(40,8,7),(8,8,2)],
                [.001,6,30,200], [2,4]):
            recipe = {'strength':strength,'viewDistance':distance*size[2]}
            budget = api['view_budget'](size, recipe)
            plan = api['mass_plan'](size,params,recipe,budget)
            verts,faces,zones = api['mass_geometry'](size,plan,budget['level'])
            self.assertEqual(len(zones),len(faces))
            self.assertLessEqual(sum(len(f)-2 for f in faces),budget['maxTriangles'])
            edges=Counter((a,b) for f in faces for a,b in zip(f,f[1:]+f[:1]))
            self.assertTrue(all(v==1 and edges[b,a]==1 for (a,b),v in edges.items()))
            self.assertEqual(len(verts)-len(edges)//2+len(faces),2)
            for i,length in enumerate(size):
                coords=[pt[i] for pt in verts]
                self.assertAlmostEqual(max(coords)-min(coords),length)
            self.assertAlmostEqual(plan['cornerRadius'],
                                   min(.18,params['bevelFraction']*strength)*min(size))

    def test_reject(self):
        target=dict(assetId='a', instanceId='i', partId='p')
        ok=dict(profile='auto',targets=[target])
        api['validate'](ok)
        for patch in [dict(targets=[]),dict(targets=[target,target]),dict(version=1),
                      dict(strength=1),dict(strength=5),dict(viewDistance=float('nan')),
                      dict(parameters={'bayPitch':0}),dict(parameters={'cornerSteps':2.5}),
                      dict(parameters={'unknown':1}),dict(profile='unknown')]:
            with self.assertRaises(ValueError):
                api['validate']({**ok, **patch})


if __name__ == '__main__':
    unittest.main()
