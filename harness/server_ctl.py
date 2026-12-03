#!/usr/bin/env python3
"""Start and stop OUR Still Signed In test server only (default 127.0.0.1:8789).

Never touches a process on port 8788, never sends signals to a PID we did not write
to this checkout's pid file, and never talks to the live Horizons server.
"""
import os, signal, socket, subprocess, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEST = ROOT / "horizons-test"
LOGS = ROOT / "logs"
PID_FILE = LOGS / "server.pid"
EVENT_LOG = LOGS / "server-events.jsonl"
CONTROL_FILE = LOGS / "control-token.txt"
REFRESH_STORE = LOGS / "refresh-store.json"
OUT_LOG = LOGS / "server.out"

def port() -> int:
    return int(os.environ.get("SSI_PORT", "8789"))

def _pid_listening(pid: int, p: int) -> bool:
    try:
        out = subprocess.check_output(["lsof", "-nP", f"-p{pid}", "-a", f"-iTCP:{p}", "-sTCP:LISTEN"], text=True, stderr=subprocess.DEVNULL)
        return str(p) in out
    except subprocess.CalledProcessError:
        return False

def _port_pids(p: int):
    try:
        out = subprocess.check_output(["lsof", "-nP", f"-iTCP:{p}", "-sTCP:LISTEN", "-t"], text=True, stderr=subprocess.DEVNULL)
        return [int(x) for x in out.split() if x.strip().isdigit()]
    except subprocess.CalledProcessError:
        return []

def stop():
    """Stop only the process recorded in this checkout's pid file, and only if it owns SSI_PORT."""
    p = port()
    if p == 8788:
        raise RuntimeError("refusing to manage port 8788")
    if not PID_FILE.exists():
        return False
    try:
        pid = int(PID_FILE.read_text().strip())
    except ValueError:
        return False
    if pid <= 1:
        return False
    if not _pid_listening(pid, p):
        # stale pid file; do not signal a recycled PID
        try:
            PID_FILE.unlink()
        except FileNotFoundError:
            pass
        return False
    os.kill(pid, signal.SIGTERM)
    for _ in range(40):
        try:
            os.kill(pid, 0)
            time.sleep(0.1)
        except OSError:
            break
    else:
        os.kill(pid, signal.SIGKILL)
        time.sleep(0.2)
    try:
        PID_FILE.unlink()
    except FileNotFoundError:
        pass
    return True

def start(extra_env=None, clear_events=False, clear_refresh=True):
    """Start the test server in this checkout. Fails if the port is taken by some other process."""
    p = port()
    if p == 8788:
        raise RuntimeError("refusing to start on port 8788")
    LOGS.mkdir(parents=True, exist_ok=True)
    # If we already own it, restart cleanly.
    stop()
    taken = _port_pids(p)
    if taken:
        raise RuntimeError(f"port {p} is already in use by PIDs {taken}; will not steal it")
    if clear_events and EVENT_LOG.exists():
        EVENT_LOG.write_text("")
    if clear_refresh:
        for f in (REFRESH_STORE, CONTROL_FILE):
            try:
                f.unlink()
            except FileNotFoundError:
                pass
    env = os.environ.copy()
    env.setdefault("SSI_PORT", str(p))
    env["SSI_EVENT_LOG"] = str(EVENT_LOG)
    env["SSI_CONTROL_FILE"] = str(CONTROL_FILE)
    env["SSI_REFRESH_STORE"] = str(REFRESH_STORE)
    env["SSI_PID_FILE"] = str(PID_FILE)
    if extra_env:
        env.update({k: str(v) for k, v in extra_env.items() if v is not None})
    out = open(OUT_LOG, "a")
    proc = subprocess.Popen(
        ["node", "--disable-warning=ExperimentalWarning", "--import", "./register-ts.mjs", "server.mjs"],
        cwd=str(TEST), env=env, stdout=out, stderr=subprocess.STDOUT, start_new_session=True,
    )
    # wait until it listens and has written a pid + control token
    deadline = time.time() + 15
    while time.time() < deadline:
        if _pid_listening(proc.pid, p) and CONTROL_FILE.exists() and PID_FILE.exists():
            recorded = int(PID_FILE.read_text().strip() or "0")
            if recorded != proc.pid:
                # still starting
                time.sleep(0.1)
                continue
            return proc.pid
        if proc.poll() is not None:
            tail = OUT_LOG.read_text()[-500:] if OUT_LOG.exists() else ""
            raise RuntimeError(f"test server exited {proc.returncode}: {tail}")
        time.sleep(0.1)
    proc.terminate()
    raise RuntimeError("test server did not start listening in time")

def restart(extra_env=None):
    """Restart, keeping the refresh-hash store so a client can refresh without a new sign-in."""
    return start(extra_env=extra_env, clear_events=False, clear_refresh=False)

if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["start", "stop", "restart"])
    args = ap.parse_args()
    if args.cmd == "stop":
        print("stopped" if stop() else "not running")
    elif args.cmd == "start":
        print("started pid", start())
    else:
        print("restarted pid", restart())
