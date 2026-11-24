"""Treasury Connect desktop UI. All MT5 calls run on a single background thread."""
import ctypes
from ctypes import wintypes
from pathlib import Path
import queue
import threading
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
from urllib.error import HTTPError
import webbrowser
import MetaTrader5 as mt5
import keyring
from keyring.backends.Windows import WinVaultKeyring
from mt5_wallet_companion import post, SERVICE, USER


def run():
    kernel=ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.CreateMutexW.argtypes=[wintypes.LPVOID,wintypes.BOOL,wintypes.LPCWSTR]
    kernel.CreateMutexW.restype=wintypes.HANDLE
    kernel.CloseHandle.argtypes=[wintypes.HANDLE]
    mutex = kernel.CreateMutexW(None, False, 'Local\\SuezTreasuryConnect')
    if not mutex or ctypes.get_last_error() == 183:
        return
    keyring.set_keyring(WinVaultKeyring())
    root = tk.Tk()
    root.title('Treasury Connect')
    root.geometry('470x330')
    root.minsize(420, 300)
    root.configure(padx=18, pady=14)
    events, commands = queue.Queue(), queue.Queue()
    stop = threading.Event()
    status = tk.StringVar(value='Starting companion…')
    account_text = tk.StringVar(value='Waiting for MetaTrader 5')
    code = tk.StringVar()
    ttk.Label(root, text='Treasury Connect', font=('Segoe UI', 19, 'bold')).pack(anchor='w')
    ttk.Label(root, text='Read-only wallet connection · Demo / Live').pack(anchor='w', pady=(0, 14))
    ttk.Label(root, textvariable=account_text, wraplength=420).pack(anchor='w')
    ttk.Label(root, textvariable=status, wraplength=420).pack(anchor='w', pady=8)
    entry = ttk.Entry(root, textvariable=code, show='•', width=48)
    entry.pack(fill='x')
    def pair():
        value = code.get().strip()
        if len(value) != 43:
            status.set('Paste the complete pairing code from Treasury.')
            return
        code.set('')
        pair_button.state(['disabled'])
        commands.put(('pair', value))
    pair_button = ttk.Button(root, text='Connect wallet', command=pair)
    pair_button.pack(fill='x', pady=5)
    ttk.Button(root, text='Open Treasury website', command=lambda:webbrowser.open('https://treasury.suezcanal.xyz/')).pack(fill='x')
    def select_terminal():
        path = filedialog.askopenfilename(title='Choose your MT5 terminal', filetypes=[('MetaTrader 5 terminal','terminal64.exe'),('Executable','*.exe')])
        if path:
            commands.put(('terminal', path))
    ttk.Button(root, text='Choose MT5 installation…', command=select_terminal).pack(fill='x', pady=5)
    def reset():
        if messagebox.askyesno('Disconnect device','Remove the saved credential from this PC? Revoke the old device in Treasury as well.'):
            commands.put(('reset', None))
    ttk.Button(root, text='Pair another Suez Identity', command=reset).pack(fill='x')
    def worker():
        credential = None
        settings=Path(__file__).with_name('terminal-path.txt')
        try:
            terminal_path=settings.read_text(encoding='utf-8').strip() or None
        except OSError:
            terminal_path=None
        try:
            credential = keyring.get_password(SERVICE, USER)
        except Exception:
            events.put(('status','Windows Credential Manager unavailable.'))
        events.put(('paired', bool(credential)))
        while not stop.is_set():
            try:
                while True:
                    action, value = commands.get_nowait()
                    if action == 'terminal':
                        mt5.shutdown()
                        terminal_path = value
                        try:
                            settings.write_text(value,encoding='utf-8')
                        except OSError:
                            pass
                    elif action == 'reset':
                        try:
                            keyring.delete_password(SERVICE, USER)
                        except keyring.errors.PasswordDeleteError:
                            pass
                        credential = None
                        events.put(('paired', False))
                    elif action == 'pair':
                        try:
                            credential = post({'action':'redeem','code':value})['credential']
                            keyring.set_password(SERVICE, USER, credential)
                            events.put(('paired', True))
                        except Exception:
                            credential = None
                            events.put(('paired', False))
                            events.put(('status','Pairing failed. Generate a new code on Treasury and retry.'))
            except queue.Empty:
                pass
            try:
                ready = mt5.initialize(terminal_path, timeout=5000) if terminal_path else mt5.initialize(timeout=5000)
                terminal = mt5.terminal_info() if ready else None
                account = mt5.account_info() if ready else None
                if not terminal or not terminal.connected or not account:
                    events.put(('account','MT5 not connected. Open your broker terminal and sign in.'))
                elif int(account.trade_mode) not in (0,2):
                    events.put(('account','Unsupported MT5 contest account.'))
                else:
                    mode = int(account.trade_mode)
                    events.put(('account',f'{account.server} · {"Demo" if mode==0 else "Live"} · account ending {str(account.login)[-4:]}'))
                    if credential:
                        positions = mt5.positions_get()
                        wallet = dict(balance=float(account.balance),equity=float(account.equity),margin=float(account.margin),freeMargin=float(account.margin_free),profit=float(account.profit),currency=str(account.currency),tradeMode=mode,positions=len(positions) if positions is not None else None)
                        post({'action':'wallet','account':{'login':str(account.login),'server':str(account.server),'tradeMode':mode},'wallet':wallet},credential)
                        events.put(('status','Connected · wallet synchronized. Keep this app and MT5 running.'))
                    else:
                        events.put(('status','Pair this device once using your Treasury code.'))
            except HTTPError as exc:
                if exc.code in (401,403):
                    events.put(('status','Device no longer authorized. Re-pair using the button below.'))
                else:
                    events.put(('status','Treasury unavailable. Retrying automatically.'))
            except Exception:
                events.put(('status','Connection interrupted. Retrying automatically.'))
            stop.wait(5)
        mt5.shutdown()
    def poll():
        try:
            while True:
                kind, value = events.get_nowait()
                if kind=='status': status.set(value)
                elif kind=='account': account_text.set(value)
                elif kind=='paired':
                    pair_button.state(['disabled'] if value else ['!disabled'])
                    entry.state(['disabled'] if value else ['!disabled'])
        except queue.Empty:
            pass
        root.after(200,poll)
    def close():
        if messagebox.askyesno('Stop Treasury Connect','Closing stops wallet synchronization. Minimize instead to keep it connected. Close now?'):
            stop.set(); root.destroy()
    root.protocol('WM_DELETE_WINDOW', close)
    threading.Thread(target=worker,daemon=True).start()
    root.after(200,poll)
    root.mainloop()
    kernel.CloseHandle(mutex)

if __name__=='__main__':
    run()
