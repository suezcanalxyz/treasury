import os
import sys
import tempfile
import unittest
from types import SimpleNamespace as N

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
from mt5_execution import ExecutionAdapter

NOW = 1800000000000

class FakeMT5:
    TRADE_ACTION_DEAL=1
    ORDER_TYPE_BUY=0
    ORDER_TYPE_SELL=1
    POSITION_TYPE_BUY=0
    ORDER_TIME_GTC=0
    ORDER_FILLING_FOK=0
    ORDER_FILLING_IOC=1
    TRADE_RETCODE_DONE=10009

    def __init__(self):
        self.account=N(trade_mode=0,login=123456,server="Demo-Broker",currency="USD",trade_allowed=True,trade_expert=True,margin_free=10000)
        self.positions=[]
        self.sends=[]
        self.result=N(retcode=10009,order=10,deal=11,volume=.01,price=3600.1)
    def account_info(self): return self.account
    def terminal_info(self): return N(connected=True,trade_allowed=True)
    def symbol_select(self,*args): return True
    def symbol_info(self,*args): return N(point=.01,digits=2,filling_mode=1,trade_stops_level=5,trade_freeze_level=0,volume_min=.01,volume_max=10,volume_step=.01)
    def symbol_info_tick(self,*args): return N(time_msc=NOW,time=NOW//1000,bid=3600,ask=3600.1)
    def positions_get(self,**kwargs): return self.positions
    def history_deals_get(self,*args): return []
    def order_calc_profit(self,direction,symbol,volume,entry,stop): return (stop-entry if direction==0 else entry-stop)*100*volume
    def order_calc_margin(self,*args): return 3600
    def order_check(self,request): return N(retcode=0)
    def order_send(self,request): self.sends.append(request);return self.result

class ExecutionTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.mt=FakeMT5()
        self.adapter=ExecutionAdapter(self.mt,os.path.join(self.tmp.name,"orders.sqlite3"))
        self.session=dict(id="session",environment="demo",account={"login":"123456","server":"Demo-Broker","tradeMode":0},capital=2000,magic=44,startedAt=NOW-10000)
        self.lease=dict(sessionId="session",environment="demo",expiresAt=NOW+10000)
        self.command=dict(id="command1",sessionId="session",expiresAt=NOW+5000,action="open",payload=dict(side="long",signalPrice=3600.1,riskBudget=10,marginBudget=2000,maxLots=.1,maxSpreadUsd=.5,maxSlippageUsd=.1,stopDistance=5,targetDistance=10))
    def tearDown(self):
        self.adapter.close()
        self.tmp.cleanup()
    def test_requires_consent_and_matching_mode(self):
        self.assertEqual(self.adapter.execute(self.session,self.command,None,NOW)["status"],"rejected")
        self.assertEqual(len(self.mt.sends),0)
        self.command["id"]="command2"
        self.mt.account.trade_mode=2
        self.assertEqual(self.adapter.execute(self.session,self.command,self.lease,NOW)["status"],"rejected")
        self.assertEqual(len(self.mt.sends),0)
    def test_risk_and_margin_minimum_lot(self):
        self.command["payload"]["riskBudget"]=1
        self.assertEqual(self.adapter.execute(self.session,self.command,self.lease,NOW)["status"],"rejected")
        self.assertEqual(len(self.mt.sends),0)
    def test_broker_confirmed_and_idempotent(self):
        result=self.adapter.execute(self.session,self.command,self.lease,NOW)
        self.assertEqual(result["status"],"succeeded")
        self.assertEqual(self.adapter.execute(self.session,self.command,self.lease,NOW),result)
        self.assertEqual(len(self.mt.sends),1)
        self.assertEqual(self.mt.sends[0]["volume"],.01)
        self.assertEqual(self.mt.sends[0]["sl"],3595.1)
        self.assertEqual(self.mt.sends[0]["tp"],3610.1)
    def test_no_retry_on_uncertain_fill(self):
        self.mt.result=None
        self.assertEqual(self.adapter.execute(self.session,self.command,self.lease,NOW)["status"],"uncertain")
        self.assertEqual(self.adapter.execute(self.session,self.command,self.lease,NOW)["status"],"uncertain")
        self.assertEqual(len(self.mt.sends),1)
    def test_only_owned_position_can_close(self):
        self.command.update(action="close",payload={"ticket":"100","maxSlippageUsd":.1})
        self.mt.positions=[N(ticket=100,magic=99,type=0,volume=.01)]
        self.assertEqual(self.adapter.execute(self.session,self.command,self.lease,NOW)["status"],"rejected")
        self.assertEqual(len(self.mt.sends),0)
        self.command["id"]="command2"
        self.mt.positions[0].magic=44
        self.assertEqual(self.adapter.execute(self.session,self.command,self.lease,NOW)["status"],"succeeded")
        self.assertEqual(self.mt.sends[0]["position"],100)
    def test_live_uses_same_adapter_with_distinct_lease(self):
        self.session["environment"]="live"
        self.session["account"]["tradeMode"]=2
        self.lease["environment"]="live"
        self.mt.account.trade_mode=2
        self.assertEqual(self.adapter.execute(self.session,self.command,self.lease,NOW)["status"],"succeeded")
        self.assertEqual(len(self.mt.sends),1)

if __name__=="__main__":
    unittest.main()
