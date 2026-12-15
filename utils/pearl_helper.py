"""Console helper. Electron launches this with hidden console and private pipes."""
import json
import sys
import network
import radmin_create_network as creator


def start():
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    mode = sys.argv[1]
    if mode == "create":
        sys.argv.pop(1)
        return creator.main()
    if mode == "check":
        import frida, pywinauto, win32crypt
        print(json.dumps({"python": sys.version.split()[0], "frida": frida.__version__,
                          "pywinauto": pywinauto.__version__, "pids": len(creator.running_pids())}))
        return
    try:
        network.main(mode)
    except RuntimeError as err:
        if mode != "auto":
            raise
        print(json.dumps({"error": str(err)}))


if __name__ == "__main__":
    sys.exit(start())
