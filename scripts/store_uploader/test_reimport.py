"""python3 test_reimport.py — what a second run does to a product that already exists."""
import unittest
from firestore_writer import UploadRefused, plan_update

FIELDS = {"title": "Folder title", "actualPrice": 20.0, "availableSizes": ["M"], "tags": []}


class ReimportTest(unittest.TestCase):
    def test_edits_made_in_kortex_survive(self):
        old = {"title": "Edited", "actualPrice": 25.0, "availableSizes": ["M"], "isAvailable": False, "soldOut": True, "imgSrc": ["a"]}
        write, kept, images = plan_update(old, FIELDS)
        self.assertEqual(write, {"tags": []})
        self.assertEqual(kept, ["title", "actualPrice", "photos"])
        self.assertFalse(images)

    def test_named_fields_only_and_never_visibility(self):
        old = {"title": "Edited", "actualPrice": 25.0, "availableSizes": ["M"], "tags": [], "isAvailable": False, "imgSrc": ["a"]}
        write, kept, _ = plan_update(old, {**FIELDS}, ["price"])
        self.assertEqual(write, {"actualPrice": 20.0})
        self.assertNotIn("isAvailable", write)

    def test_photos_set_in_kortex_are_refused(self):
        for extra in ({"colorOptions": [{}]}, {"imgSrc": ["x/_admin%2Fa.webp"]}):
            with self.assertRaises(UploadRefused):
                plan_update({"imgSrc": ["a"], **extra}, FIELDS, ["images"])

    def test_seller_listing_is_refused(self):
        with self.assertRaises(UploadRefused):
            plan_update({"kreatorId": "k1"}, FIELDS)


if __name__ == "__main__":
    unittest.main()
