import sys, pathlib, unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"lab"))
from edge_discovery import label,evaluate,eligible,run
class Tests(unittest.TestCase):
    def test_bid_ask_and_stress(self):
        p=(0,100,100.2);q=(300000,101,101.2)
        self.assertAlmostEqual(label(p,q,1,(.1,.05)),.5)
        self.assertLess(label(p,q,1,(.25,.1)),.5)
        self.assertLess(label(p,q,-1,(.1,.05)),0)
    def test_nonoverlap_and_censor(self):
        rows=[(0,"asia",{"x":2},{15:((1,.5),(-1,-1.5))}),(5,"asia",{"x":2},{15:((1,.5),(-1,-1.5))}),(15,"asia",{"x":2},{}),(20,"asia",{"x":2},{15:((1,.5),(-1,-1.5))})]
        s=evaluate(rows,("x",1,1,1,15,"all"))
        self.assertEqual((s["n"],s["signals"],s["censored"]),(1,2,1))
        self.assertFalse(eligible(s))
    def test_later_does_not_choose_rule(self):
        train=[(0,"asia",{"x":2},{5:((1,.5),(-1,-1.5))})]
        self.assertEqual(run(train,train)["candidates"],[])
if __name__=="__main__":unittest.main()
