"""Read-only wallet companion. Credentials stored in Windows Credential Manager."""
import getpass
import json
import time
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
import MetaTrader5 as mt5
import keyring

BASE = 'https://treasury.suezcanal.xyz/api/gold/device'
SERVICE = 'Suez Treasury MT5'
USER = 'paired-device'

def post(payload, credential=None):
    headers = {'Content-Type': 'application/json'}
    if credential:
        headers['Authorization'] = 'Bearer ' + credential
    with urlopen(Request(BASE, data=json.dumps(payload).encode(), headers=headers, method='POST'), timeout=10) as response:
        return json.load(response)

def main():
    credential = keyring.get_password(SERVICE, USER)
    if not credential:
        code = getpass.getpass('Paste one-time Treasury pairing code: ').strip()
        credential = post({'action':'redeem','code':code})['credential']
        keyring.set_password(SERVICE, USER, credential)
        print('Device paired. Credential saved in Windows Credential Manager.')
    while True:
        try:
            if not mt5.initialize():
                raise RuntimeError('Open and sign in to MT5')
            account = mt5.account_info()
            terminal = mt5.terminal_info()
            if not account or not terminal or not terminal.connected:
                raise RuntimeError('MT5 offline')
            if int(account.trade_mode) not in (0,2):
                raise RuntimeError('Unsupported contest account')
            positions = mt5.positions_get()
            identity = {'login':str(account.login),'server':str(account.server),'tradeMode':int(account.trade_mode)}
            wallet = dict(balance=float(account.balance),equity=float(account.equity),margin=float(account.margin),freeMargin=float(account.margin_free),profit=float(account.profit),currency=str(account.currency),tradeMode=int(account.trade_mode),positions=len(positions) if positions is not None else None)
            post({'action':'wallet','account':identity,'wallet':wallet}, credential)
            print('Wallet synchronized:', account.server, 'account ending', str(account.login)[-4:], flush=True)
        except HTTPError as e:
            if e.code in (401,403):
                print('Device authorization rejected. Revoke/re-pair from Treasury if needed.')
                return
            print('Treasury temporarily unavailable:', e.code)
        except (URLError,TimeoutError,RuntimeError) as e:
            print('Waiting for connection:', type(e).__name__)
        time.sleep(5)

if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
    finally:
        mt5.shutdown()
