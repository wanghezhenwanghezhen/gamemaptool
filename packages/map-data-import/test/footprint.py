"""Synthetic planar geometry, no external source or service required."""
import copy
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import city_design as planner


class Footprint(unittest.TestCase):
    def setUp(self):
        a, b, c, d = (101, -32), (111, -30), (110, -25), (100, -27)
        self.parcel = dict(
            id="parcel", name="sample", rawTags={"building": "yes"},
            sourceRef="fixture", rect=[100, -32, 11, 7],
            height=8, heightSource="osm.height", use=None,
            geometry=dict(type="Polygon", coordinates=[[a, b, c, d, a]]),
            members=[dict(id=f"parcel/m{i}", role="building", group="parcel", outlineXY=points)
                     for i, points in enumerate(((a, b, c), (a, c, d)), 1)],
        )
        self.plot = (1, 0, 2, 1)
        context = patch.multiple(
            planner, create=True,
            cfg=dict(metersPerCell=2, forms={}, spacing=1, story=[]),
            parcels={"parcel": self.parcel}, names=set(), used=set(), water=set(), chosen=set(),
            gates={}, pos={"parcel": (0, 0)}, picked=[], warnings=[],
            summary=lambda _: {"tags": []}, district=lambda _: "example", inside=planner.boxcells(self.plot),
        )
        context.start()
        self.addCleanup(context.stop)

    def place(self, plot=None):
        planner.place("parcel", "名片", (0, 0), plot or self.plot, "test", "test")
        return planner.picked[0]

    def test_one_outline_two_members_preserve_metric_coordinates(self):
        before = copy.deepcopy(self.parcel)
        p = self.place()
        self.assertEqual(self.parcel, before)
        f = p["gameDecision"]["footprint"]
        self.assertEqual(f["mode"], "source-footprint")
        self.assertEqual(f["geometryM"], before["geometry"])
        self.assertEqual(f["memberIds"], ["parcel/m1", "parcel/m2"])
        self.assertEqual(p["height"] * f["metersPerCell"], 8)
        self.assertEqual(p["heightSource"], "osm.height")
        for src, member in zip(before["members"], p["members"], strict=True):
            self.assertEqual((src["group"], src["id"]), (member["group"], member["id"]))
            for point, placed in zip(src["outlineXY"], member["outlineXY"], strict=True):
                for i in (0, 1):
                    self.assertAlmostEqual(point[i], (placed[i] - f["offsetU"][i]) * f["metersPerCell"])

    def test_explicit_form_is_a_design(self):
        planner.cfg["forms"] = {"parcel": "公共组团"}
        p = self.place()
        self.assertEqual(len(p["members"]), 3)
        self.assertEqual(p["gameDecision"]["footprint"]["mode"], "game-design")
        self.assertEqual(p["gameDecision"]["footprint"]["review"], "block-single-replacement")

    def test_plot_too_small(self):
        p = self.place((1, 0, 1, 1))
        self.assertEqual(p["gameDecision"]["footprint"]["mode"], "reserved")
        self.assertEqual([m["role"] for m in p["members"]], ["site"])
        self.assertTrue(p["members"][0]["protected"])
        self.assertTrue(planner.warnings)

    def test_member_loss_and_multiple_outlines_do_not_become_a_single_building(self):
        self.parcel["members"].pop()
        self.assertEqual(planner.source_recipe(self.parcel, self.plot), (None, "incomplete-members"))
        self.parcel["geometry"] = {
            "type": "MultiPolygon",
            "coordinates": [self.parcel["geometry"]["coordinates"], [[[0, 0], [1, 0], [1, 1], [0, 0]]]],
        }
        self.assertEqual(planner.source_recipe(self.parcel, self.plot), (None, "multiple-footprints"))
