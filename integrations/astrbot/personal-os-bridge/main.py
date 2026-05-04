import json
import os
import re
import time
import urllib.request
from typing import Any, Dict, List

try:
    from astrbot.api.event import filter
    from astrbot.api.star import Context, Star, register
except Exception:  # Allows static checks outside AstrBot.
    class _Filter:
        def command_group(self, *_args, **_kwargs):
            def deco(fn):
                return fn
            return deco

        def event_message_type(self, *_args, **_kwargs):
            def deco(fn):
                return fn
            return deco

    filter = _Filter()

    class Context:
        pass

    class Star:
        def __init__(self, context: Context = None):
            self.context = context

    def register(*_args, **_kwargs):
        def deco(cls):
            return cls
        return deco


URL_RE = re.compile(r"https?://[^\s<>\"')\]]+")
GITHUB_RE = re.compile(r"^https?://github\.com/[^/\s#?]+/[^/\s#?.]+", re.I)
COMMAND_RE = re.compile(r"^/([a-zA-Z][a-zA-Z0-9_-]*)(?:\s+([\s\S]*))?$")


def _env(value: str) -> str:
    if not isinstance(value, str):
        return value
    match = re.match(r"^\$\{([A-Z0-9_]+)\}$", value.strip())
    return os.environ.get(match.group(1), "") if match else value


def _links(text: str) -> List[str]:
    return [item.rstrip("，。！？；、,.!?:;") for item in URL_RE.findall(text or "")]


def _slash_command(text: str) -> str:
    match = COMMAND_RE.match((text or "").strip())
    return match.group(0) if match else ""


def _platform(event: Any) -> str:
    name = str(getattr(event, "platform_name", "") or getattr(event, "platform", "") or "").lower()
    if "lark" in name or "feishu" in name:
        return "feishu"
    if "wechat" in name or "gewechat" in name:
        return "wechat"
    return name or "manual"


def _event_text(event: Any) -> str:
    for attr in ("message_str", "text", "message"):
        value = getattr(event, attr, None)
        if callable(value):
            value = value()
        if value:
            return str(value)
    return ""


def _event_id(event: Any) -> str:
    for attr in ("message_id", "event_id", "id"):
        value = getattr(event, attr, None)
        if value:
            return str(value)
    return f"astrbot_{int(time.time() * 1000)}"


@register("personal-os-bridge", "AegisFlow", "Forward messages to AegisFlow Bot Inbox", "0.1.0")
class PersonalOSBridge(Star):
    def __init__(self, context: Context):
        super().__init__(context)
        self.config = getattr(context, "config", {}) if context else {}

    def _personal_os(self) -> Dict[str, Any]:
        personal_os = dict(self.config.get("personal_os", {}))
        return {
            "base_url": personal_os.get("base_url", "http://127.0.0.1:4338").rstrip("/"),
            "inbox_endpoint": personal_os.get("inbox_endpoint", "/api/bot/inbox"),
            "command_endpoint": personal_os.get("command_endpoint", "/api/bot/command"),
            "api_token": _env(personal_os.get("api_token", "")),
            "dry_run": personal_os.get("dry_run", True),
        }

    def _post(self, endpoint: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        cfg = self._personal_os()
        body = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            cfg["base_url"] + endpoint,
            data=body,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {cfg['api_token']}" if cfg["api_token"] else "",
            },
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def _payload(self, event: Any) -> Dict[str, Any]:
        text = _event_text(event)
        platform = _platform(event)
        commands = [_slash_command(text)] if _slash_command(text) else []
        return {
            "platform": platform,
            "channelId": str(getattr(event, "group_id", "") or getattr(event, "session_id", "") or "unknown"),
            "messageId": _event_id(event),
            "sender": {
                "id": str(getattr(event, "sender_id", "") or getattr(event, "user_id", "") or "unknown"),
                "name": str(getattr(event, "sender_name", "") or getattr(event, "nickname", "") or "unknown"),
            },
            "raw": {
                "text": text[:6000],
                "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            },
            "extracted": {
                "links": _links(text),
                "commands": commands,
                "mentionsBot": bool(getattr(event, "is_at_or_wake_command", False)),
            },
            "pending": platform == "wechat",
        }

    def should_process(self, event: Any) -> bool:
        text = _event_text(event)
        links = _links(text)
        return bool(_slash_command(text) or any(GITHUB_RE.match(link) for link in links) or getattr(event, "is_at_or_wake_command", False))

    @filter.event_message_type("all")
    async def on_message(self, event: Any):
        if not self.should_process(event):
            return
        payload = self._payload(event)
        cfg = self._personal_os()
        endpoint = cfg["command_endpoint"] if payload["extracted"]["commands"] else cfg["inbox_endpoint"]
        if payload["extracted"]["commands"]:
            command = payload["extracted"]["commands"][0]
            payload = {
                "raw": command,
                "text": command,
                "platform": payload["platform"],
                "channelId": payload["channelId"],
                "sender": payload["sender"],
                "dryRun": cfg["dry_run"],
            }
        result = self._post(endpoint, payload)
        if hasattr(event, "plain_result"):
            return event.plain_result(json.dumps(result, ensure_ascii=False)[:1000])
        return result
