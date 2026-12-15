#!/usr/bin/env python3
"""Create a Radmin VPN network with nothing on screen.

Radmin VPN 2.x exposes no CLI/API for creating a network, so the app's own UI is
driven through Windows UI Automation -- but only through pattern calls
(expand / invoke / set value), never mouse or keyboard. The window is parked on
a coordinate far outside every monitor, so it stays a normal, live window for
Windows and Qt while the user sees nothing.

Usage:
    python radmin_create_network.py
    python radmin_create_network.py --name my-net --password Secret12345
    python radmin_create_network.py --restore     # bring the window back on screen
"""

import argparse
from contextlib import contextmanager
import ctypes
import ctypes.wintypes as wt
import random
import string
import subprocess
import sys
import threading
import time
from pathlib import Path

import frida
from pywinauto import Desktop

EXES = [
    r"C:\Program Files (x86)\Radmin VPN\RvRvpnGui.exe",
    r"C:\Program Files\Radmin VPN\RvRvpnGui.exe",
]
MAIN_CLASS = "CMainWnd"
OFF_X, OFF_Y = 30000, 30000          # far outside any real monitor layout

# Qt clamps a new dialog back onto the screen even when its parent is off-screen,
# so a poll after the fact always loses a frame or two. Hooking ShowWindow in the
# Radmin process moves any window it is about to show to (30000, 30000) *before*
# it becomes visible: no flash, nothing on any monitor.
FRIDA_JS = r"""
const user32 = Process.getModuleByName('user32.dll');
const SetW = new NativeFunction(
  user32.getExportByName('SetWindowPos'), 'int',
  ['pointer', 'pointer', 'int', 'int', 'int', 'int', 'uint']);

function park(h) {
  try { SetW(h, ptr(0), 30000, 30000, 0, 0, 0x0001 | 0x0004 | 0x0010); } catch (e) {}
}

['ShowWindow', 'ShowWindowAsync'].forEach(function (name) {
  Interceptor.attach(user32.getExportByName(name), {
    onEnter(args) {
      if (args[1].toInt32() !== 0) park(args[0]);
    }
  });
});

send({ ready: true });
"""

user32 = ctypes.windll.user32
SWP_NOSIZE = 0x0001
SWP_NOZORDER = 0x0004
SWP_NOACTIVATE = 0x0010


class ProcessEntry(ctypes.Structure):
    _fields_ = [
        ("size", wt.DWORD), ("usage", wt.DWORD), ("pid", wt.DWORD),
        ("heap", ctypes.c_size_t), ("module", wt.DWORD), ("threads", wt.DWORD),
        ("parent", wt.DWORD), ("priority", wt.LONG), ("flags", wt.DWORD),
        ("exe", wt.WCHAR * 260),
    ]


def running_pids():
    # Toolhelp includes tray instances even when UI Automation has no window.
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    snapshot = kernel.CreateToolhelp32Snapshot
    snapshot.restype = wt.HANDLE
    handle = snapshot(2, 0)
    if handle == ctypes.c_void_p(-1).value:
        raise RuntimeError("process_list")
    try:
        entry = ProcessEntry()
        entry.size = ctypes.sizeof(entry)
        result = set()
        next_entry = kernel.Process32FirstW
        while next_entry(wt.HANDLE(handle), ctypes.byref(entry)):
            if entry.exe.casefold() == "rvrvpngui.exe":
                result.add(entry.pid)
            next_entry = kernel.Process32NextW
        if ctypes.get_last_error() != 18:  # ERROR_NO_MORE_FILES
            raise RuntimeError("process_list")
        return result
    finally:
        kernel.CloseHandle(wt.HANDLE(handle))


def find_main(pids=None):
    if pids is None:
        pids = running_pids()
    for pid in pids:
        for w in Desktop(backend="uia").windows(process=pid, visible_only=False):
            try:
                if w.class_name() == MAIN_CLASS and w.process_id() == pid:
                    return w
            except Exception:
                continue
    return None


def ensure_running(timeout_s=15):
    pids = running_pids()
    if not pids:
        exe = next((p for p in EXES if Path(p).exists()), None)
        if not exe:
            raise RuntimeError("missing")
        # A concurrent startup may have completed while resolving the executable.
        pids = running_pids()
        if not pids:
            subprocess.Popen([exe], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL, close_fds=True)
    end = time.monotonic() + (min(timeout_s, 6) if pids else timeout_s)
    while True:
        win = find_main()
        if win:
            if not user32.IsWindowVisible(win.handle) or user32.IsIconic(win.handle):
                user32.ShowWindowAsync(win.handle, 9)
                time.sleep(.25)
            return win
        if time.monotonic() >= end:
            raise RuntimeError("tray" if pids else "startup")
        time.sleep(.35)


def by_aid(win, suffix):
    for el in win.descendants():
        try:
            if (el.element_info.automation_id or "").endswith(suffix):
                return el
        except Exception:
            pass
    return None


def menu_item(win, name):
    for el in win.descendants(control_type="MenuItem"):
        try:
            if el.window_text().strip() == name:
                return el
        except Exception:
            pass
    return None


def park_offscreen(hwnd):
    user32.SetWindowPos(hwnd, 0, OFF_X, OFF_Y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE)


EnumWindowsProc = ctypes.WINFUNCTYPE(ctypes.c_bool, wt.HWND, wt.LPARAM)


def _pid_of(hwnd):
    pid = wt.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return pid.value


def park_new_windows(pid, main_hwnd, stop):
    """Move every other top-level window of the app off-screen the moment it appears.

    The Create Network dialog is its own top-level window, so parking only the main
    window leaves the dialog centred on screen. Polling every few milliseconds keeps
    the popup from ever being visible; the window stays a normal live window for
    Qt/UIA, it just lives outside every monitor.
    """
    def cb(hwnd, lparam):
        try:
            if _pid_of(hwnd) == pid and hwnd != main_hwnd:
                user32.SetWindowPos(hwnd, 0, OFF_X, OFF_Y, 0, 0,
                                    SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE)
        except Exception:
            pass
        return True

    proc = EnumWindowsProc(cb)
    while not stop.is_set():
        user32.EnumWindows(proc, 0)
        time.sleep(0.004)


def restore_onscreen(hwnd):
    """Put the window back on the primary monitor, centred."""
    user32.ShowWindow(hwnd, 9)  # SW_RESTORE (also un-minimises)
    time.sleep(0.15)
    rect = wt.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(rect))
    w = max(200, rect.right - rect.left)
    h = max(200, rect.bottom - rect.top)
    cx = user32.GetSystemMetrics(0)      # primary monitor width
    cy = user32.GetSystemMetrics(1)      # primary monitor height
    x = max(0, (cx - w) // 2)
    y = max(0, (cy - h) // 2)
    user32.SetWindowPos(hwnd, 0, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE)


def open_create_dialog(win):
    if by_aid(win, "DlgCreateNetwork") is not None:
        return True

    menu = menu_item(win, "Network")
    if menu is None:
        return False
    menu.expand()                       # ExpandCollapse pattern -- no mouse
    end = time.time() + 4
    item = None
    while time.time() < end:
        time.sleep(0.2)
        item = menu_item(win, "Create Network")
        if item is not None:
            break
    if item is None:
        return False
    item.invoke()                       # Invoke pattern -- no mouse

    end = time.time() + 8
    while time.time() < end:
        time.sleep(0.25)
        if by_aid(win, "DlgCreateNetwork") is not None:
            return True
    return False


def network_names(win):
    out = []
    for el in win.descendants(control_type="Text"):
        try:
            if (el.element_info.automation_id or "").endswith("NetworkName"):
                out.append(el.window_text().strip())
        except Exception:
            pass
    return out


def random_name():
    return "n" + "".join(random.choice(string.ascii_lowercase + string.digits) for _ in range(9))


def random_password():
    alphabet = string.ascii_letters + string.digits
    return "".join(random.choice(alphabet) for _ in range(14))


@contextmanager
def offscreen_operation(win):
    """Share the creator's window handling with the automatic Join workflow."""
    hwnd = win.handle
    pid = win.process_id()
    stop = threading.Event()
    watcher = threading.Thread(target=park_new_windows, args=(pid, hwnd, stop), daemon=True)
    session = None
    try:
        park_offscreen(hwnd)
        time.sleep(0.3)
        watcher.start()
        session = frida.attach(pid)
        script = session.create_script(FRIDA_JS)
        script.load()
        time.sleep(0.3)
        yield
    finally:
        stop.set()
        if watcher.ident is not None:
            watcher.join(timeout=1)
        if session is not None:
            try:
                session.detach()
            except Exception:
                pass
        restore_onscreen(hwnd)


def main():
    ap = argparse.ArgumentParser(description="Create a Radmin VPN network with nothing on screen")
    ap.add_argument("--name", default=None, help="network name (default: random, unique-looking)")
    ap.add_argument("--password", default=None, help="network password (default: random)")
    ap.add_argument("--timeout", type=int, default=25, help="seconds to wait for the network to appear")
    ap.add_argument("--restore", action="store_true", help="only bring the Radmin window back on screen")
    args = ap.parse_args()

    win = ensure_running()
    hwnd = win.handle

    if args.restore:
        restore_onscreen(hwnd)
        print("Radmin VPN window restored on screen.")
        return 0

    with offscreen_operation(win):
        name = args.name or random_name()
        password = args.password or random_password()

        if not open_create_dialog(win):
            sys.exit("Could not open the Create Network dialog.")

        for aid, value in (("LENetName", name), ("LEPassword", password), ("LEPasswordConfirm", password)):
            el = by_aid(win, aid)
            if el is None:
                sys.exit(f"Dialog field not found: {aid}")
            el.set_edit_text(value)

        button = by_aid(win, "createPushButton")
        if button is None:
            sys.exit("Create button not found.")
        button.invoke()

        end = time.time() + args.timeout
        while time.time() < end:
            time.sleep(0.5)
            if name in network_names(win):
                print(f"OK  network created: {name}")
                print(f"    password: {password}")
                return 0

        still_open = by_aid(win, "DlgCreateNetwork") is not None
        if still_open:
            cancel = by_aid(win, "cancelPushButton")
            if cancel is not None:
                cancel.invoke()
            sys.exit(f"Radmin refused the values (dialog stayed open). Name '{name}' may already be taken.")
        sys.exit(f"The dialog closed but '{name}' did not appear in the network list within {args.timeout}s.")



if __name__ == "__main__":
    raise SystemExit(main())
