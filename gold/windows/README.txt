TREASURY CONNECT - Windows 64-bit
1. Extract ALL files from this ZIP into a folder. Open Install-Treasury-Connect.cmd.
2. Accept installation of Python 3.12 (if missing) and dependencies. No administrator rights should normally be required.
3. Open your existing broker's MetaTrader 5 terminal, sign in there if needed. Connect tries to launch the installed terminal automatically; choose terminal64.exe manually if needed.
4. In Treasury, click Pair device and copy its code into the application. The pairing code expires after 10 minutes. Never send it to another person.
5. Keep Treasury Connect and MetaTrader running; minimize the window if desired. A desktop shortcut is provided. Automatic startup is optional.
6. To disconnect, revoke the device on Treasury and use Pair another Suez Identity in the local app. Remove the Startup shortcut to disable auto-start.

This companion is read-only. It does not place orders, transmit broker passwords or install a broker terminal. It uses your existing MT5 terminal and keeps the device credential in Windows Credential Manager. Windows may display an unknown-publisher warning because this is an unsigned script package. Review the source and use only the official Treasury download.

Optional browser launch: accept the installer question to let Treasury open the companion through Windows. Your browser may ask for confirmation. The registered command only opens the local companion, without passing URL parameters or broker credentials. An offline selected account may require signing in to that account in MT5. To remove browser launch, use Windows Registry Editor to remove the per-user treasury-connect protocol under HKEY_CURRENT_USER\Software\Classes, or disable the browser permission.
