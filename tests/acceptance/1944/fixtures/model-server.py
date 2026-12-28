import hashlib
import json
import os
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CONFIG = json.load(open(sys.argv[1]))
LOCK = threading.Lock()
CANNED = "Sorry, the model timed out before it could answer. Please try again later."


def note(entry):
    entry["at"] = int(time.time() * 1000)
    with LOCK:
        with open(CONFIG["log"], "a") as log:
            log.write(json.dumps(entry) + "\n")


def resolved(schema, root):
    seen = 0
    while isinstance(schema, dict) and isinstance(schema.get("$ref"), str) and schema["$ref"].startswith("#/") and seen < 16:
        target = root
        for part in schema["$ref"][2:].split("/"):
            target = target.get(part.replace("~1", "/").replace("~0", "~"), {}) if isinstance(target, dict) else {}
        schema = target
        seen += 1
    return schema


def instance(schema, root):
    schema = resolved(schema, root)
    if not isinstance(schema, dict):
        return CONFIG["nonce"]
    if "const" in schema:
        return schema["const"]
    if isinstance(schema.get("enum"), list) and schema["enum"]:
        return schema["enum"][0]
    for word in ("anyOf", "oneOf"):
        if isinstance(schema.get(word), list) and schema[word]:
            return instance(schema[word][0], root)
    if isinstance(schema.get("allOf"), list) and schema["allOf"]:
        merged = {key: value for key, value in schema.items() if key != "allOf"}
        for part in schema["allOf"]:
            part = resolved(part, root)
            if isinstance(part, dict):
                for key, value in part.items():
                    if key == "properties":
                        merged["properties"] = {**merged.get("properties", {}), **value}
                    elif key == "required":
                        merged["required"] = list(merged.get("required", [])) + list(value)
                    else:
                        merged[key] = value
        return instance(merged, root)
    kind = schema.get("type")
    if isinstance(kind, list):
        kind = next((k for k in kind if k != "null"), "null")
    if kind is None:
        kind = "object" if "properties" in schema else "array" if "items" in schema else "string"
    if kind == "object":
        properties = schema.get("properties", {}) if isinstance(schema.get("properties"), dict) else {}
        names = schema.get("required") if isinstance(schema.get("required"), list) else list(properties)
        return {name: instance(properties.get(name, {}), root) for name in names}
    if kind == "array":
        return [instance(schema.get("items", {}), root) for _ in range(int(schema.get("minItems", 0)))]
    if kind in ("integer", "number"):
        low = schema.get("minimum", schema.get("exclusiveMinimum"))
        value = 0 if low is None else low + (1 if "exclusiveMinimum" in schema and "minimum" not in schema else 0)
        if schema.get("maximum") is not None and value > schema["maximum"]:
            value = schema["maximum"]
        return int(value) if kind == "integer" else value
    if kind == "boolean":
        return True
    if kind == "null":
        return None
    text = CONFIG["nonce"]
    if isinstance(schema.get("minLength"), int) and len(text) < schema["minLength"]:
        text = text + "x" * (schema["minLength"] - len(text))
    if isinstance(schema.get("maxLength"), int):
        text = text[: schema["maxLength"]]
    return text


def schema_of(body):
    fmt = body.get("response_format")
    if isinstance(fmt, dict) and isinstance(fmt.get("json_schema"), dict) and isinstance(fmt["json_schema"].get("schema"), dict):
        return fmt["json_schema"]["schema"]
    if isinstance(body.get("guided_json"), dict):
        return body["guided_json"]
    outputs = body.get("structured_outputs")
    if isinstance(outputs, dict) and isinstance(outputs.get("json"), dict):
        return outputs["json"]
    return None


def text_of(body):
    parts = []
    for message in body.get("messages", []) if isinstance(body.get("messages"), list) else []:
        content = message.get("content") if isinstance(message, dict) else None
        if isinstance(content, str):
            parts.append(content)
        elif isinstance(content, list):
            parts.extend(str(piece.get("text", "")) for piece in content if isinstance(piece, dict))
    if isinstance(body.get("prompt"), str):
        parts.append(body["prompt"])
    return "\n".join(parts)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        return

    def authorized(self):
        wanted = CONFIG.get("key_sha256")
        if not wanted:
            return True
        given = self.headers.get("Authorization", "")
        return given.startswith("Bearer ") and hashlib.sha256(given[7:].encode()).hexdigest() == wanted

    def reply(self, status, body, entry):
        data = json.dumps(body).encode()
        entry["status"] = status
        note(entry)
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except OSError:
            note({"path": self.path, "dropped": True})

    def do_GET(self):
        entry = {"method": "GET", "path": self.path, "authorized": self.authorized(), "completion": False}
        if not entry["authorized"]:
            return self.reply(401, {"error": {"message": "Unauthorized", "type": "invalid_request_error"}}, entry)
        if self.path.split("?")[0].rstrip("/").endswith("/models"):
            return self.reply(200, {"object": "list", "data": [{"id": CONFIG["served"], "object": "model", "owned_by": "dh1944"}]}, entry)
        if self.path.split("?")[0].rstrip("/").endswith("/health"):
            return self.reply(200, {}, entry)
        return self.reply(404, {"error": {"message": "Not Found"}}, entry)

    def do_POST(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length", "0") or 0))
        path = self.path.split("?")[0].rstrip("/")
        chat = path.endswith("/chat/completions")
        entry = {"method": "POST", "path": self.path, "authorized": self.authorized(), "completion": chat or path.endswith("/completions")}
        if not entry["authorized"]:
            return self.reply(401, {"error": {"message": "Unauthorized", "type": "invalid_request_error"}}, entry)
        if not entry["completion"]:
            return self.reply(404, {"error": {"message": "Not Found"}}, entry)
        try:
            body = json.loads(raw.decode() or "{}")
        except ValueError:
            return self.reply(400, {"error": {"message": "the body is not JSON"}}, entry)
        text = text_of(body)
        schema = schema_of(body)
        entry.update({"text": text[:6000], "had_schema": schema is not None, "asked_model": body.get("model"), "stream": bool(body.get("stream"))})
        held = sum(int(ms) for ms in re.findall(r"dh1944-hold-(\d+)", text))
        if CONFIG.get("fault") == "canned":
            time.sleep(CONFIG.get("limit_ms", 300) / 1000)
            content = CANNED
        else:
            time.sleep(held / 1000)
            content = json.dumps(instance(schema, schema) if schema is not None else {"value": CONFIG["nonce"], "cites": []})
        entry["held_ms"] = held
        usage = CONFIG["usage"]
        choice = {"index": 0, "finish_reason": "stop"}
        if chat:
            choice["message"] = {"role": "assistant", "content": content}
        else:
            choice["text"] = content
        self.reply(200, {
            "id": "cmpl-dh1944-%d" % int(time.time() * 1000),
            "object": "chat.completion" if chat else "text_completion",
            "created": int(time.time()),
            "model": CONFIG["served"],
            "choices": [choice],
            "usage": {"prompt_tokens": usage["prompt_tokens"], "completion_tokens": usage["completion_tokens"], "total_tokens": usage["prompt_tokens"] + usage["completion_tokens"]},
        }, entry)


server = ThreadingHTTPServer((CONFIG["bind"], int(CONFIG["port"])), Handler)
server.daemon_threads = True
with open(CONFIG["ready"] + ".part", "w") as ready:
    json.dump({"port": server.server_address[1], "pid": os.getpid()}, ready)
os.replace(CONFIG["ready"] + ".part", CONFIG["ready"])
print(json.dumps({"port": server.server_address[1], "pid": os.getpid()}), flush=True)
server.serve_forever()
