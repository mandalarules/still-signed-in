#!/usr/bin/env python3
"""Run the Still Signed In failure-case pack against Claude Code and Codex.

Starts our test server on 127.0.0.1:8789 only. Never touches port 8788 or the live Horizons server.
Backs up ~/.codex/config.toml and checksums of ~/.claude settings, restores the Codex config
byte-for-byte at the end, and verifies the restore. Client token stores are never read.
"""
import hashlib, json, os, shutil, subprocess, sys, time
from datetime import datetime
from pathlib import Path

# Force the trial port before any harness import binds it.
os.environ.setdefault("SSI_PORT", "8789")
os.environ.setdefault("SSI_CLAUDE", "/Users/mandalarules/fsociety/bin/claude-tok")
os.environ.setdefault("SSI_CLAUDE_HOME", "/Users/mandalarules/fsociety/ssi-trial-failure-cases/claude-home")
os.environ.setdefault("SSI_CLAUDE_TEMPLATE", "/Users/mandalarules/fsociety/ssi-trial-failure-cases/claude-template")

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import server_ctl
import pack_cases
import failure_cases_run as f

ROOT = Path(f.ROOT)
BACKUP_ROOT = Path(os.environ.get("SSI_PACK_BACKUP") or "/Users/mandalarules/ssi-transfer/ssi-pack-backups")
CLAUDE_WATCH = [
    Path.home() / ".claude" / "settings.json",
    Path.home() / ".claude" / "mcp-needs-auth-cache.json",
]

def sha256(path: Path):
    if not path.exists():
        return None
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()

def snapshot_claude():
    out = {}
    for p in CLAUDE_WATCH:
        out[str(p)] = {"exists": p.exists(), "sha256": sha256(p), "size": p.stat().st_size if p.exists() else 0,
                       "mtime": int(p.stat().st_mtime) if p.exists() else None}
    return out

def backup_now():
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    dest = BACKUP_ROOT / f"failure-pack-{stamp}"
    dest.mkdir(parents=True, exist_ok=True)
    os.chmod(dest, 0o700)
    cfg = Path.home() / ".codex" / "config.toml"
    bak = dest / "codex-config.toml"
    shutil.copy2(cfg, bak)
    os.chmod(bak, 0o600)
    manifest = {
        "started": datetime.now().astimezone().isoformat(timespec="seconds"),
        "codex_config": {"path": str(cfg), "backup": str(bak), "sha256": sha256(cfg), "size": cfg.stat().st_size},
        "claude": snapshot_claude(),
        "note": "Codex credentials and ~/.codex/auth.json were not copied. Claude watched files are checksums only; no token files were copied.",
    }
    (dest / "manifest.json").write_text(json.dumps(manifest, indent=2))
    # Point the Codex harness at this backup so cleanup always restores this exact file.
    os.environ["SSI_CODEX_BACKUP"] = str(bak)
    # failure_cases_run already bound X_BAK at import; override it.
    f.X_BAK = str(bak)
    if not Path(f.X_BAK).exists():
        raise SystemExit("backup missing")
    return dest, manifest

def restore_and_verify(dest: Path, manifest: dict):
    cfg = Path.home() / ".codex" / "config.toml"
    bak = Path(manifest["codex_config"]["backup"])
    # Remove the temporary connector first, then copy the backup over the live file.
    try:
        f.Codex().cleanup()
    except Exception as e:
        print("cleanup warning:", e)
    shutil.copy2(bak, cfg)
    same = subprocess.run(["cmp", "-s", str(bak), str(cfg)]).returncode == 0
    now_sha = sha256(cfg)
    claude_now = snapshot_claude()
    claude_ok = claude_now == manifest["claude"]
    report = {
        "codex_restore_byte_identical": same,
        "codex_sha256_before": manifest["codex_config"]["sha256"],
        "codex_sha256_after": now_sha,
        "claude_watched_files_unchanged": claude_ok,
        "claude_before": manifest["claude"],
        "claude_after": claude_now,
        "finished": datetime.now().astimezone().isoformat(timespec="seconds"),
    }
    (dest / "restore-verify.json").write_text(json.dumps(report, indent=2))
    print("RESTORE", "OK" if same and claude_ok else "MISMATCH", json.dumps({k: report[k] for k in ("codex_restore_byte_identical", "claude_watched_files_unchanged")}))
    return report

def run_one(case, client_name, run):
    env = dict(pack_cases.CASE_ENV[case])
    env["SSI_PORT"] = os.environ["SSI_PORT"]
    # Publish case env so case_e restart can reuse it.
    for k, v in env.items():
        os.environ[k] = str(v)
    # Clear leftover case flags from a previous case so they cannot leak into the server.
    for k in ("SSI_NO_REFRESH", "SSI_REUSE_REVOKES_FAMILY", "SSI_ROTATE_REFRESH",
              "SSI_REFRESH_ERROR", "SSI_REFRESH_FAIL_TIMES", "SSI_EXPIRED_STATUS", "SSI_REFRESH_DELAY_MS"):
        if k not in env and k in os.environ and k != "SSI_PORT":
            # Don't delete ACCESS/ADVERTISED here; they are always in env.
            if k not in pack_cases.CASE_ENV[case]:
                os.environ.pop(k, None)
    # Hard reset optional flags not in this case
    optional = ["SSI_NO_REFRESH", "SSI_REUSE_REVOKES_FAMILY", "SSI_ROTATE_REFRESH",
                "SSI_REFRESH_ERROR", "SSI_REFRESH_FAIL_TIMES", "SSI_EXPIRED_STATUS", "SSI_REFRESH_DELAY_MS"]
    for k in optional:
        if k not in env:
            os.environ.pop(k, None)
    pid = server_ctl.start(env, clear_events=True, clear_refresh=True)
    print(f"server pid {pid} case {case} {client_name} run {run} env {env}")
    client = f.Claude() if client_name == "claude" else f.Codex()
    try:
        if case in ("A", "B"):
            fn = f.case_a if case == "A" else f.case_b
        else:
            fn = pack_cases.CASES[case]
        rec = fn(client, run)
        return rec
    finally:
        try:
            client.cleanup()
        except Exception as e:
            print("client cleanup warning:", e)
        try:
            server_ctl.stop()
        except Exception as e:
            print("server stop warning:", e)
        # drop case env
        for k in optional:
            os.environ.pop(k, None)

def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--cases", default="E,F,G,H,I,J", help="comma-separated case letters")
    ap.add_argument("--clients", default="claude,codex")
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--skip-backup", action="store_true")
    ap.add_argument("--no-restore", action="store_true", help="leave restore to a later call (still backs up)")
    args = ap.parse_args()
    cases = [c.strip().upper() for c in args.cases.split(",") if c.strip()]
    clients = [c.strip().lower() for c in args.clients.split(",") if c.strip()]
    dest = manifest = None
    if not args.skip_backup:
        dest, manifest = backup_now()
        print("backup", dest)
    else:
        # still need a backup path for Codex cleanup if one was already set
        print("skip-backup: using", os.environ.get("SSI_CODEX_BACKUP") or f.X_BAK)
    results = []
    try:
        for case in cases:
            for client in clients:
                for run in range(1, args.runs + 1):
                    print(f"\n======== case {case} {client} run {run} ========")
                    rec = run_one(case, client, run)
                    results.append({"case": case, "client": client, "run": run,
                                    "passed": rec.get("passed"), "outcome": rec.get("outcome"),
                                    "evidence": rec.get("evidence")})
                    if rec.get("outcome") == "SETUP_FAILED":
                        print("SETUP_FAILED; stopping this client/case early")
                        break
    finally:
        if dest and manifest and not args.no_restore:
            restore_and_verify(dest, manifest)
        elif dest and manifest:
            (dest / "NEED_RESTORE").write_text("restore was deferred\n")
    print(json.dumps(results, indent=2))
    fails = [r for r in results if r.get("passed") is False and r.get("outcome") != "SETUP_FAILED"]
    print(f"done: {len(results)} runs, {sum(1 for r in results if r.get('passed'))} passed, {len(fails)} failed")

if __name__ == "__main__":
    main()
