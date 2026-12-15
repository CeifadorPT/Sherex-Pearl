"""Connect Pearl to its Radmin network through the existing UIA helpers."""
import getpass
import json
from pathlib import Path
import sys
import time
import win32crypt
import win32serviceutil

from radmin_create_network import (
    ensure_running, find_main, network_names, menu_item, by_aid, restore_onscreen, offscreen_operation,
)

TARGET = "PearlSociety"
SERVICE = "RvControlSvc"
SECRET = Path(__file__).resolve().with_name(".pearl.dpapi")


def stage(label):
    if sys.argv[1:2] == ["auto"]:
        print(json.dumps({"stage": label}), flush=True)


def password():
    if sys.argv[1:2] != ["configure"]:
        if getattr(sys, "frozen", False) and not sys.stdin.isatty():
            value = sys.stdin.readline(1024).strip()
            if value:
                return value
        elif not getattr(sys, "frozen", False):
            shared = Path(__file__).resolve().parents[1] / "join.txt"
            if shared.is_file() and (value := shared.read_text(encoding="utf-8").strip()):
                return value
    if SECRET.is_file():
        try:
            return win32crypt.CryptUnprotectData(SECRET.read_bytes(), None, None, None, 1)[1].decode()
        except Exception:
            pass
    raise RuntimeError("credential")


def wait_for(check, seconds):
    end = time.monotonic() + seconds
    while True:
        value = check()
        if value or time.monotonic() >= end:
            return value
        time.sleep(.3)


def status(win):
    line = by_aid(win, "LStatus")
    return line.window_text().strip().casefold() if line else ""


def ready(win):
    stage("service")
    if status(win) == "service not started":
        try:
            if win32serviceutil.QueryServiceStatus(SERVICE)[1] == 1:
                win32serviceutil.StartService(SERVICE)
        except Exception:
            pass
        if not wait_for(lambda: status(win) != "service not started", 8):
            raise RuntimeError("service")
    stage("online")
    power = by_aid(win, "BPower")
    if power and power.is_enabled() and power.get_toggle_state() == 0:
        power.toggle()
    def connected():
        menu = menu_item(win, "Network")
        address = by_aid(win, "LIP")
        return (menu and menu.is_enabled() and address and "26." in address.window_text()
                and status(win) not in {"offline", "connecting", "connecting...", "service not started"})
    if not wait_for(connected, 22):
        raise RuntimeError("offline")


def join_dialog(win):
    for el in win.descendants(control_type="Window"):
        aid = (el.element_info.automation_id or "").casefold()
        if "join" in aid or el.window_text().strip().casefold().startswith("join network"):
            return el
    return None


def open_join(win):
    dlg = join_dialog(win)
    if dlg:
        return dlg
    menu = menu_item(win, "Network")
    if not menu or not menu.is_enabled():
        raise RuntimeError("offline")
    menu.expand()
    item = wait_for(lambda: by_aid(win, "actionJoin_Existant") or menu_item(win, "Join Network"), 4)
    if not item or not item.is_enabled():
        raise RuntimeError("menu")
    item.invoke()
    dlg = wait_for(lambda: join_dialog(win), 6)
    if not dlg:
        raise RuntimeError("dialog")
    return dlg


def member(win):
    return next((n for n in network_names(win) if n.casefold() == TARGET.casefold()), None)


def auto_join(win):
    ready(win)
    stage("membership")
    existing = wait_for(lambda: member(win), 2)
    if existing:
        return existing
    stage("form")
    secret = password()
    dlg = open_join(win)
    edits = dlg.descendants(control_type="Edit")
    name = by_aid(dlg, "LENetName") or by_aid(dlg, "LENetworkName")
    pwd = by_aid(dlg, "LEPassword")
    if len(edits) == 2:
        pwd = pwd or next((e for e in edits if e.element_info.element.CurrentIsPassword), None)
        if pwd and not name:
            name = next((e for e in edits if not e.element_info.element.CurrentIsPassword), None)
    button = by_aid(dlg, "joinPushButton") or next(
        (b for b in dlg.descendants(control_type="Button")
         if b.window_text().strip().replace("&", "").casefold() in {"join", "join network"}), None)
    if not (name and pwd and button):
        raise RuntimeError("dialog")
    name.set_edit_text(TARGET)
    pwd.set_edit_text(secret)
    if not wait_for(button.is_enabled, 3):
        raise RuntimeError("dialog")
    stage("confirm")
    button.invoke()
    result = wait_for(lambda: member(win), 25)
    if not result:
        raise RuntimeError("refused")
    return result


def main(mode):
    if mode == "configure":
        secret = getpass.getpass("Palavra-passe da PearlSociety: ")
        if not secret:
            raise SystemExit(1)
        SECRET.write_bytes(win32crypt.CryptProtectData(secret.encode(), TARGET, None, None, None, 1))
        assert password() == secret
        return
    if mode == "recover":
        win = find_main()
        if win:
            restore_onscreen(win.handle)
            dlg = join_dialog(win)
            if dlg and dlg.handle and dlg.handle != win.handle:
                restore_onscreen(dlg.handle)
        return
    stage("window")
    win = find_main() if mode == "status" else ensure_running()
    if mode == "auto":
        # No window manipulation or Frida session for an already active membership.
        existing = member(win)
        if existing and status(win) in {"online", "connected"}:
            print(json.dumps({"name": existing}), flush=True)
            return
        stage("prepare")
        try:
            with offscreen_operation(win):
                name = auto_join(win)
                stage("restore")
        finally:
            # If the form remains open, make it available for manual correction.
            try:
                dlg = join_dialog(win)
                if dlg and dlg.handle and dlg.handle != win.handle:
                    restore_onscreen(dlg.handle)
            except Exception:
                pass
        print(json.dumps({"name": name}), flush=True)
        return
    if mode == "join":
        restore_onscreen(win.handle)
        open_join(win)
    print(json.dumps(network_names(win) if win else []))


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except RuntimeError as err:
        if sys.argv[1] != "auto":
            raise
        print(json.dumps({"error": str(err)}), flush=True)

