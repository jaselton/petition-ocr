import json
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from check_batches import check
from integrity_audit.errors import AuditError


class BatchTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def test_repeat_and_gaps_without_values(self):
        a = self.root / "private.csv"
        a.write_text("sheet_id,line,field: Printed name,field: Residence address,review\n"
                     "009,1,Mira Finch,17 Sample Lane,Reviewed\n009,3,,,Blank\n")
        b = self.root / "second.csv"
        b.write_bytes(a.read_bytes())
        report = json.dumps(check([a, b], 4))
        for phrase in ("identical file", "same name and address", "line gaps", "same sheet and line"):
            self.assertIn(phrase, report)
        for phrase in ("Mira", "Finch", "Sample Lane", "private.csv", "009"):
            self.assertNotIn(phrase, report)

    def test_tsv_headers_and_household(self):
        path = self.root / "copy.tsv"
        path.write_text("paper\trow\tprinted_name\taddress_raw\n"
                        "9\t1\tMira Finch\t17 Sample Lane\n9\t2\tEli Finch\t17 Sample Lane\n")
        self.assertEqual(check([path], 2)["flags"], [])

    def test_bad_export(self):
        path = self.root / "summary.csv"
        path.write_text("Total\n2\n")
        with self.assertRaises(AuditError):
            check([path])

    def test_hidden_workbook_formula(self):
        path = self.root / "test.xlsx"
        ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
        with zipfile.ZipFile(path, "w") as f:
            f.writestr("xl/workbook.xml", f'<workbook xmlns="{ns}"><sheets>'
                       '<sheet name="Restricted" state="hidden"/></sheets></workbook>')
            f.writestr("xl/_rels/workbook.xml.rels", "<Relationships/>")
            f.writestr("xl/worksheets/sheet1.xml", f'<worksheet xmlns="{ns}"><sheetData>'
                       '<row r="1"><c r="A1" t="str"><v>paper</v></c>'
                       '<c r="B1" t="str"><v>row</v></c></row>'
                       '<row r="2"><c r="A2"><v>8</v></c><c r="B2"><f>2-1</f><v>1</v></c></row>'
                       '</sheetData></worksheet>')
        report = json.dumps(check([path]))
        self.assertIn("hidden content", report)
        self.assertIn("formulas", report)
        self.assertNotIn("Restricted", report)


if __name__ == "__main__":
    unittest.main()
