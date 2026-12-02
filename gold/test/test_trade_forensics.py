import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"lab"))
from trade_forensics import classify,paired,analyze
class Tests(unittest.TestCase):
    def test_reconciled_loss_and_reverse_cost(self):
        t=dict(id="TR-01",side=1,openedAt=0,closedAt=60000,entryBid=100,entryAsk=100.2,exitBid=99,exitAsk=99.2,feePerSide=.05,slippagePerSide=.1,pnl=-1.5,ounces=1,mfe=1,mae=-1.4,stopUsdPerOz=1,targetUsdPerOz=2,reason="stop")
        self.assertEqual(classify(t),"meaningful_gain_given_back")
        x=paired(t,{},120000)["original_duration"]
        self.assertAlmostEqual(x["same"],-1.5)
        self.assertAlmostEqual(x["reverse"],.5)
        self.assertEqual(analyze([t],{},120000)[0]["actual"]["n"],1)
if __name__=="__main__":unittest.main()
