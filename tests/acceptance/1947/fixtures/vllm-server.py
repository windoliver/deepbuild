import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CONFIG = json.load(open(sys.argv[1]))
LOCK = threading.Lock()


def append(path, entry):
    entry["at"] = int(time.time() * 1000)
    with LOCK:
        with open(path, "a") as out:
            out.write(json.dumps(entry) + "\n")


def usage():
    prompt = int(CONFIG["prompt_tokens"])
    completion = int(CONFIG["completion_tokens"])
    return {"prompt_tokens": prompt, "completion_tokens": completion, "total_tokens": prompt + completion}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        return

    def send(self, status, body, entry, kind="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        entry["status"] = status
        append(CONFIG["log"], entry)
        try:
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except OSError:
            append(CONFIG["log"], {"path": self.path, "dropped": True})

    def do_GET(self):
        path = self.path.split("?")[0].rstrip("/")
        entry = {"method": "GET", "path": self.path, "completion": False}
        if path.endswith("/models"):
            return self.send(200, {"object": "list", "data": [{"id": CONFIG["served"], "object": "model", "owned_by": "dh1947", "max_model_len": 4096}]}, entry)
        if path.endswith("/health") or path.endswith("/version") or path.endswith("/ping"):
            return self.send(200, {"version": "dh1947-stand-in"} if path.endswith("/version") else {}, entry)
        return self.send(404, {"error": {"message": "Not Found"}}, entry)

    def do_POST(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length", "0") or 0))
        path = self.path.split("?")[0].rstrip("/")
        chat = path.endswith("/chat/completions")
        entry = {"method": "POST", "path": self.path, "completion": chat or path.endswith("/completions")}
        if not entry["completion"]:
            return self.send(404, {"error": {"message": "Not Found"}}, entry)
        try:
            body = json.loads(raw.decode() or "{}")
        except ValueError:
            return self.send(400, {"error": {"message": "the body is not JSON"}}, entry)
        stream = bool(body.get("stream"))
        entry["stream"] = stream
        time.sleep(int(CONFIG["hold_ms"]) / 1000)
        words = " ".join(["dh1947"] * int(CONFIG["completion_tokens"]))
        made = {"id": "cmpl-dh1947-%d" % int(time.time() * 1000), "created": int(time.time()), "model": CONFIG["served"]}
        if not stream:
            choice = {"index": 0, "finish_reason": "length"}
            if chat:
                choice["message"] = {"role": "assistant", "content": words}
            else:
                choice["text"] = words
            return self.send(200, {**made, "object": "chat.completion" if chat else "text_completion", "choices": [choice], "usage": usage()}, entry)
        kind = "chat.completion.chunk" if chat else "text_completion"
        piece = {"index": 0, "finish_reason": "length"}
        if chat:
            piece["delta"] = {"role": "assistant", "content": words}
        else:
            piece["text"] = words
        chunks = [{**made, "object": kind, "choices": [piece]}]
        options = body.get("stream_options") if isinstance(body.get("stream_options"), dict) else {}
        if options.get("include_usage"):
            chunks.append({**made, "object": kind, "choices": [], "usage": usage()})
        data = "".join("data: %s\n\n" % json.dumps(c) for c in chunks) + "data: [DONE]\n\n"
        return self.send(200, data.encode(), entry, "text/event-stream")


server = ThreadingHTTPServer((CONFIG["bind"], int(CONFIG["port"])), Handler)
server.daemon_threads = True
append(CONFIG["starts"], {"pid": os.getpid()})
server.serve_forever()
