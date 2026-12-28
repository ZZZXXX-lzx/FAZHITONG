"""Local supervisor for the eight Java modules and optional Vite servers."""
import argparse
import os
import shutil
import signal
import socket
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

from config import ROOT, environment
from database import Database
from research_sync import enabled as library_sync_enabled

BACKEND = ROOT / "backend"
RUNTIME = ROOT / ".runtime"
STOP = RUNTIME / "stop"
SERVICES = ("gateway", "auth-service", "user-service", "document-service",
            "consultation-service", "contract-service", "case-service", "payment-service")


def build():
    wrapper = BACKEND / ("mvnw.cmd" if os.name == "nt" else "mvnw")
    subprocess.run([str(wrapper), "-ntp", "clean", "verify"], cwd=BACKEND, check=True)


def commands(env, web, preview=False):
    version = ET.parse(BACKEND / "pom.xml").findtext("{*}version")
    java = shutil.which("java")
    if not java:
        raise SystemExit("请将 Java 17 或更高版本的 java 加入 PATH")
    for index, name in enumerate(SERVICES):
        port = int(env.get(name.split("-")[0].upper() + "_PORT", 8080 + index))
        jar = BACKEND / name / "target" / f"{name}-{version}.jar"
        if not jar.is_file():
            raise SystemExit(f"缺少 {jar.name}，请先执行 python3 scripts/dev.py build")
        yield name, port, [java, "-Xms32m", "-Xmx256m", "-jar", str(jar)], BACKEND
    if web:
        node = shutil.which("node")
        for name, var, default in (("pc-portal", "PC_PORTAL_PORT", 3000), ("admin", "ADMIN_PORT", 3001)):
            directory = ROOT / "frontend" / name
            vite = directory / "node_modules/vite/bin/vite.js"
            if not node or not vite.is_file():
                raise SystemExit(f"请先安装 Node.js 并在 frontend/{name} 执行 npm ci")
            port = int(env.get(var, default))
            if preview and not (directory / "dist/index.html").is_file():
                raise SystemExit(f"缺少前端产物，请先执行 npm --prefix frontend/{name} run build")
            mode = ["preview"] if preview else []
            yield name, port, [node, str(vite), *mode, "--port", str(port), "--strictPort"], directory


def listening(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.3):
            return True
    except OSError:
        return False


def cleanup(processes):
    for process in processes.values():
        if process.poll() is None:
            process.terminate()
    for process in processes.values():
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def start_library_worker(env):
    worker_env = {key: value for key, value in env.items()
                  if key.startswith(("DB_", "LIBRARY_SYNC_"))
                  or key in ("PATH", "HOME", "SYSTEMROOT", "SystemRoot", "TMPDIR", "MYSQL_BIN",
                             "SSL_CERT_FILE", "SSL_CERT_DIR", "LANG", "TZ", "PYTHONUTF8")}
    with (RUNTIME / "library-sync.log").open("a", encoding="utf-8") as log:
        return subprocess.Popen(
            [sys.executable, "-Bu", str(ROOT / "scripts/research_sync.py"), "worker"],
            cwd=ROOT, env=worker_env, stdout=log, stderr=subprocess.STDOUT)


def run(web, preview=False):
    env = environment()
    if len(env.get("JWT_SECRET", "").strip().encode()) < 32 or not env.get("DB_PASSWORD"):
        raise SystemExit("请先在 .env 设置 JWT_SECRET（至少 32 字节）与 DB_PASSWORD")
    Database(env).check()
    apps = list(commands(env, web, preview))
    ports = [app[1] for app in apps]
    if len(ports) != len(set(ports)) or not all(0 < p < 65536 for p in ports):
        raise SystemExit("请检查端口是否重复及是否在 1 到 65535 之间")
    for port in ports:
        if listening(port):
            raise SystemExit(f"端口 {port} 已被占用。请更换端口或停止对应应用。")
    RUNTIME.mkdir(mode=0o700, exist_ok=True)
    STOP.unlink(missing_ok=True)
    processes = {}
    worker, retry_at = None, 0.0
    indexer, next_index = None, 0.0
    index_python = env.get("CASE_INDEX_PYTHON")
    index_path = Path(env.get("CASE_INDEX") or RUNTIME / "case-lsa.bin").resolve()
    env["CASE_INDEX"] = str(index_path)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    try:
        for name, port, cmd, cwd in apps:
            local = dict(env)
            if name != "auth-service":
                local.pop("ADMIN_INITIAL_PASSWORD", None)
            if name in ("pc-portal", "admin"):
                local = {key: value for key, value in local.items()
                         if not key.startswith(("DB_", "JWT_", "AI_", "MEMBER_"))}
            with (RUNTIME / (name + ".log")).open("w", encoding="utf-8") as log:
                processes[name] = subprocess.Popen(cmd, cwd=cwd, env=local,
                                                   stdout=log, stderr=subprocess.STDOUT)
        deadline = time.monotonic() + 120
        waiting = set(ports)
        while not STOP.exists():
            for name, process in processes.items():
                if process.poll() is not None:
                    raise SystemExit(f"{name} 已退出，详见 .runtime/{name}.log")
            if waiting:
                waiting = {port for port in waiting if not listening(port)}
                if not waiting:
                    for name, port, _, _ in apps:
                        print(f"{name:24} http://127.0.0.1:{port}", flush=True)
                    print("按 Ctrl+C 停止本次启动的进程", flush=True)
                elif time.monotonic() > deadline:
                    raise SystemExit(f"等待端口 {sorted(waiting)} 超时，请查看 .runtime 下的日志")
            if not waiting and library_sync_enabled(env):
                # A transient publisher/worker failure must never take down the user-facing services.
                if worker is not None and worker.poll() is not None:
                    worker, retry_at = None, time.monotonic() + 60
                if worker is None and time.monotonic() >= retry_at:
                    try:
                        worker = start_library_worker(env)
                    except OSError:
                        print("资料更新进程启动失败，一分钟后重试", flush=True)
                        retry_at = time.monotonic() + 60
            if index_python and not waiting and time.monotonic() >= next_index:
                next_index = time.monotonic() + 60
                if indexer is None or indexer.poll() is not None:
                    try:
                        if not index_path.exists() or time.time() - index_path.stat().st_mtime >= 43200:
                            with (RUNTIME / "case-index.log").open("a", encoding="utf8") as log:
                                indexer = subprocess.Popen(
                                    [index_python, str(ROOT / "scripts/build_case_index.py")],
                                    cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT)
                            next_index = time.monotonic() + 3600
                    except OSError:
                        print("语义索引更新启动失败，请检查 CASE_INDEX_PYTHON 与目录权限", flush=True)
                        next_index = time.monotonic() + 3600
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        if worker is not None:
            processes["library-sync"] = worker
        if indexer is not None:
            processes["case-index"] = indexer
        cleanup(processes)
        STOP.unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="法智通本地开发工具")
    parser.add_argument("action", choices=["start", "build", "stop", "run"], nargs="?", default="start")
    frontend = parser.add_mutually_exclusive_group()
    frontend.add_argument("--web", action="store_true", help="同时运行用户端和管理端")
    frontend.add_argument("--preview", action="store_true", help="同时预览已构建的两端 Web 产物")
    args = parser.parse_args()
    if args.action == "stop":
        if RUNTIME.exists():
            STOP.touch()
    else:
        if args.action in {"run", "build"}:
            build()
        if args.action != "build":
            run(args.web or args.preview, args.preview)
