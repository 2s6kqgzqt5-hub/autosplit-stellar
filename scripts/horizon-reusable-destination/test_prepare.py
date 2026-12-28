import unittest
from prepare import validate
TX="dce6d2e0f6e597aa3a8b463fe367b294063f891786c6c04ed51d927a97bcc010"
DEST="GABH66QBSLY3TC6F57PNVFMRXOHD3XZB2XJ6HTZS36JAPWIB4H4LOMC4"
class InputPolicy(unittest.TestCase):
    def test_r4(self):
        self.assertEqual(validate(TX, DEST),(TX,DEST))
    def test_tx_injections(self):
        for v in (TX.upper(),TX[:-1],TX+"\n",TX+"/operations", "https://evil.invalid", "$()", TX+";uname"):
            with self.subTest(v=v), self.assertRaises(ValueError): validate(v,DEST)
    def test_address_injections(self):
        for v in (DEST[:-1]+"A", DEST.lower(), "C"+DEST[1:], DEST+"\n", DEST+";whoami", "G"+"A"*55):
            with self.subTest(v=v), self.assertRaises(ValueError): validate(TX,v)
if __name__=="__main__":unittest.main()