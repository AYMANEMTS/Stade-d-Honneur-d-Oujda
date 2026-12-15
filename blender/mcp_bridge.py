"""
Minimal Blender MCP bridge.

Start Blender with:   blender.exe --python blender/mcp_bridge.py
It listens on localhost:9876 (BLENDER_MCP_PORT to change) and speaks the same
protocol as the Blender Lab MCP add-on:
  request : {"type": "execute", "code": "...", "strict_json": bool} + "\0"
  response: {"status": "ok"|"error", "result": ..., "message": ..., "stdout": ...} + "\0"
Code runs on Blender's main thread; assign a dict to `result` to return data.
Only binds to 127.0.0.1.
"""
import bpy
import io
import json
import os
import queue
import socket
import threading
import traceback
import contextlib

HOST = "127.0.0.1"
PORT = int(os.environ.get("BLENDER_MCP_PORT", "9876"))

_jobs = queue.Queue()


def _run(code):
    ns = {"bpy": bpy, "__name__": "__mcp__"}
    out = io.StringIO()
    try:
        with contextlib.redirect_stdout(out):
            exec(compile(code, "<mcp>", "exec"), ns)
        res = ns.get("result")
        try:
            json.dumps(res)
        except TypeError:
            res = repr(res)
        return {"status": "ok", "result": res, "stdout": out.getvalue()}
    except Exception:
        return {"status": "error", "message": traceback.format_exc(), "stdout": out.getvalue()}


def _pump():
    while True:
        try:
            code, box, ev = _jobs.get_nowait()
        except queue.Empty:
            break
        box["r"] = _run(code)
        ev.set()
    return 0.05


def _client(conn):
    with conn:
        buf = bytearray()
        while b"\0" not in buf:
            chunk = conn.recv(65536)
            if not chunk:
                return
            buf.extend(chunk)
        line = buf.partition(b"\0")[0]
        try:
            req = json.loads(line.decode("utf-8"))
            box, ev = {}, threading.Event()
            _jobs.put((req.get("code", ""), box, ev))
            ev.wait()
            resp = box["r"]
        except Exception:
            resp = {"status": "error", "message": traceback.format_exc()}
        conn.sendall(json.dumps(resp).encode("utf-8") + b"\0")


def _serve():
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind((HOST, PORT))
    s.listen(4)
    print(f"[mcp_bridge] listening on {HOST}:{PORT}")
    while True:
        conn, _ = s.accept()
        threading.Thread(target=_client, args=(conn,), daemon=True).start()


if bpy.app.background:
    # headless (blender --background): no event loop, so serve on the main
    # thread and run each request directly
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind((HOST, PORT))
    s.listen(4)
    print(f"[mcp_bridge] headless, listening on {HOST}:{PORT}", flush=True)
    while True:
        conn, _ = s.accept()
        with conn:
            buf = bytearray()
            while b"\0" not in buf:
                chunk = conn.recv(65536)
                if not chunk:
                    break
                buf.extend(chunk)
            try:
                req = json.loads(buf.partition(b"\0")[0].decode("utf-8"))
                resp = _run(req.get("code", ""))
            except Exception:
                resp = {"status": "error", "message": traceback.format_exc()}
            try:
                conn.sendall(json.dumps(resp).encode("utf-8") + b"\0")
            except OSError:
                pass
else:
    threading.Thread(target=_serve, daemon=True).start()
    bpy.app.timers.register(_pump, persistent=True)
