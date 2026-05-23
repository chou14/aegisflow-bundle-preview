import asyncio
import json
import logging
import os
import re
import tempfile
import time
import urllib.parse
import urllib.request
import uuid
from typing import Any, Dict, List

try:
    from astrbot.api import logger as astrbot_logger
    from astrbot.api.event import MessageChain
    from astrbot.api.event import filter
    from astrbot.api.event.filter import EventMessageType
    from astrbot.api.message_components import Image, Plain
    from astrbot.api.platform import MessageType
    from astrbot.api.star import Context, Star, register
    from astrbot.core.platform.astr_message_event import MessageSesion
except Exception:  # Allows static checks outside AstrBot.
    astrbot_logger = None

    class EventMessageType:
        GROUP_MESSAGE = 1
        PRIVATE_MESSAGE = 2
        OTHER_MESSAGE = 4
        ALL = 7

    class MessageType:
        FRIEND_MESSAGE = "friend"
        GROUP_MESSAGE = "group"

    class _Filter:
        def command_group(self, *_args, **_kwargs):
            def deco(fn):
                return fn
            return deco

        def event_message_type(self, *_args, **_kwargs):
            def deco(fn):
                return fn
            return deco

        def on_astrbot_loaded(self, *_args, **_kwargs):
            def deco(fn):
                return fn
            return deco

    filter = _Filter()

    class Context:
        pass

    class Star:
        def __init__(self, context: Context = None):
            self.context = context

    class MessageChain:
        pass

    class Plain:
        pass

    class Image:
        pass

    class MessageSesion:
        pass

    def register(*_args, **_kwargs):
        def deco(cls):
            return cls
        return deco


URL_RE = re.compile(r"https?://[^\s<>\"')\]]+")
GITHUB_RE = re.compile(r"^https?://github\.com/[^/\s#?]+/[^/\s#?.]+", re.I)
COMMAND_RE = re.compile(r"^/([a-zA-Z][a-zA-Z0-9_-]*)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$")
LOG = logging.getLogger("personal-os-bridge")


def _env(value: str) -> str:
    if not isinstance(value, str):
        return value
    match = re.match(r"^\$\{([A-Z0-9_]+)\}$", value.strip())
    return os.environ.get(match.group(1), "") if match else value


def _links(text: str) -> List[str]:
    return [item.rstrip("，。！？；、,.!?:;") for item in URL_RE.findall(text or "")]


def _slash_command(text: str) -> str:
    match = COMMAND_RE.match((text or "").strip())
    if not match:
        return ""
    command = str(match.group(1) or "").lower()
    args = str(match.group(2) or "").strip()
    return f"/{command} {args}".strip()


def _platform(event: Any) -> str:
    raw_platform = getattr(event, "platform", "")
    name = str(getattr(event, "platform_name", "") or getattr(raw_platform, "name", "") or getattr(raw_platform, "id", "") or raw_platform or "").lower()
    meta_match = re.search(r"name=['\"]([a-zA-Z0-9_-]+)['\"]", name)
    if meta_match:
        name = meta_match.group(1).lower()
    if "telegram" in name or name == "tg":
        return "telegram"
    if "lark" in name or "feishu" in name:
        return "feishu"
    if "wechat" in name or "weixin" in name or "gewechat" in name or "weixin_oc" in name:
        return "wechat"
    return name or "manual"


def _outbox_platforms(value: Any) -> str:
    if isinstance(value, list):
        items = value
    else:
        items = str(value or "wechat").split(",")
    platforms = []
    for item in items:
        platform = str(item or "").strip().lower()
        if platform and platform not in platforms:
            platforms.append(platform)
    return platforms or ["wechat"]


def _platform_matches(message_platform: str, adapter_name: str) -> bool:
    msg = str(message_platform or "").lower()
    adapter = str(adapter_name or "").lower()
    if msg in ("wechat", "weixin") and ("wechat" in adapter or "weixin" in adapter):
        return True
    if msg in ("feishu", "lark") and ("feishu" in adapter or "lark" in adapter):
        return True
    if msg in ("tg", "telegram") and ("tg" in adapter or "telegram" in adapter):
        return True
    return bool(msg and (msg in adapter or adapter in msg))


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
        self._last_outbox_poll: str = ""  # ISO 时间戳，用于 since 参数
        self._outbox_task = None

    def _personal_os(self) -> Dict[str, Any]:
        raw = dict(self.config if self.config else {})
        # AstrBot 不同版本传入 plugin config 的结构可能不同：
        # 有的版本带 personal_os 顶层 key，有的版本直接扁平传入。
        personal_os = raw if "base_url" in raw else raw.get("personal_os", {})
        # 兜底：如果 context.config 为空，直接从 YAML 文件读取
        if not personal_os:
            try:
                import yaml
                cfg_path = os.path.join(os.path.dirname(__file__), "config.yaml")
                if os.path.isfile(cfg_path):
                    with open(cfg_path, "r", encoding="utf-8") as f:
                        file_cfg = yaml.safe_load(f) or {}
                    personal_os = file_cfg if "base_url" in file_cfg else file_cfg.get("personal_os", {})
            except Exception:
                pass
        if not isinstance(personal_os, dict):
            personal_os = {}
        outbox_platforms = _outbox_platforms(personal_os.get("outbox_platforms", "wechat"))
        return {
            "base_url": personal_os.get("base_url", "http://127.0.0.1:4338").rstrip("/"),
            "inbox_endpoint": personal_os.get("inbox_endpoint", "/api/bot/inbox"),
            "command_endpoint": personal_os.get("command_endpoint", "/api/bot/command"),
            "chat_endpoint": personal_os.get("chat_endpoint", "/api/bot/chat"),
            "outbox_endpoint": personal_os.get("outbox_endpoint", "/api/bot/outbox"),
            "delivered_endpoint": personal_os.get("delivered_endpoint", "/api/bot/outbox/delivered"),
            "outbox_platforms": outbox_platforms,
            "api_token": _env(personal_os.get("api_token", "")),
            "dry_run": personal_os.get("dry_run", False),
            "http_timeout": float(personal_os.get("http_timeout", 8)),
        }

    def _trace(self, event: str, **details):
        safe = {
            key: value for key, value in details.items()
            if key not in ("api_token", "text", "raw")
        }
        try:
            message = f"[personal-os-bridge] {event} {json.dumps(safe, ensure_ascii=False)[:1200]}"
            if astrbot_logger:
                astrbot_logger.info(message)
            else:
                LOG.info(message)
        except Exception:
            pass

    def _get(self, endpoint: str, params: Dict[str, str] = None) -> Dict[str, Any]:
        """GET 请求到 Personal OS。"""
        cfg = self._personal_os()
        url = cfg["base_url"] + endpoint
        if params:
            qs = urllib.parse.urlencode(params)
            url = f"{url}?{qs}"
        req = urllib.request.Request(
            url,
            method="GET",
            headers={
                "Accept": "application/json",
                "Authorization": f"Bearer {cfg['api_token']}" if cfg["api_token"] else "",
            },
        )
        with urllib.request.urlopen(req, timeout=cfg["http_timeout"]) as resp:
            return json.loads(resp.read().decode("utf-8"))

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
        with urllib.request.urlopen(req, timeout=cfg["http_timeout"]) as resp:
            return json.loads(resp.read().decode("utf-8"))

    async def _aget(self, endpoint: str, params: Dict[str, str] = None) -> Dict[str, Any]:
        return await asyncio.to_thread(self._get, endpoint, params)

    async def _apost(self, endpoint: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        return await asyncio.to_thread(self._post, endpoint, payload)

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

    def _is_group_event(self, event: Any) -> bool:
        try:
            if hasattr(event, "get_message_type"):
                return "group" in str(event.get_message_type()).lower()
            msg_type = getattr(getattr(event, "message_obj", None), "type", None)
            if msg_type:
                return "group" in str(msg_type).lower()
            return bool(getattr(event, "group_id", "") or (hasattr(event, "get_group_id") and event.get_group_id()))
        except Exception:
            return False

    def _github_links(self, text: str) -> List[str]:
        return [link for link in _links(text) if GITHUB_RE.match(link)]

    def should_process(self, event: Any) -> bool:
        text = _event_text(event)
        if not text or not text.strip():
            self._trace("message.ignored", reason="empty")
            return False
        is_at_or_wake = bool(getattr(event, "is_at_or_wake_command", False))
        is_group = self._is_group_event(event)
        github_links = self._github_links(text)
        if is_group and not is_at_or_wake and not github_links:
            self._trace("message.ignored", reason="group_no_github_or_wake", channelId=str(getattr(event, "session_id", "") or ""))
            return False
        return True

    def _spool_path(self) -> str:
        day = time.strftime("%Y-%m-%d")
        return os.path.join(os.path.dirname(__file__), "runtime", "offline-inbox", f"{day}.jsonl")

    def _append_spool(self, endpoint: str, payload: Dict[str, Any], trace_id: str, route: str, error: Exception):
        entry = {
            "id": f"spool_{uuid.uuid4()}",
            "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            "endpoint": endpoint,
            "payload": payload,
            "traceId": trace_id,
            "route": route,
            "retryCount": 0,
            "lastError": str(error)[:300],
        }
        spool_path = self._spool_path()
        os.makedirs(os.path.dirname(spool_path), exist_ok=True)
        with open(spool_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        self._trace("spool.saved", traceId=trace_id, route=route, endpoint=endpoint, error=type(error).__name__)

    async def _drain_spool(self, limit: int = 5):
        spool_dir = os.path.join(os.path.dirname(__file__), "runtime", "offline-inbox")
        if not os.path.isdir(spool_dir):
            return
        files = sorted([name for name in os.listdir(spool_dir) if name.endswith(".jsonl")])
        for name in files:
            path = os.path.join(spool_dir, name)
            kept = []
            drained = 0
            with open(path, "r", encoding="utf-8") as f:
                rows = [line.strip() for line in f if line.strip()]
            for line in rows:
                if drained >= limit:
                    kept.append(line)
                    continue
                entry = None
                try:
                    entry = json.loads(line)
                    await self._apost(entry["endpoint"], entry["payload"])
                    drained += 1
                    self._trace("spool.drained", traceId=entry.get("traceId", ""), route=entry.get("route", ""))
                except Exception as exc:
                    if entry is None:
                        self._trace("spool.drain.error", error="invalid_json")
                        continue
                    entry["retryCount"] = int(entry.get("retryCount", 0)) + 1
                    entry["lastError"] = str(exc)[:300]
                    kept.append(json.dumps(entry, ensure_ascii=False))
                    self._trace("spool.drain.error", traceId=entry.get("traceId", ""), error=type(exc).__name__, retryCount=entry["retryCount"])
            if kept:
                with open(path, "w", encoding="utf-8") as f:
                    f.write("\n".join(kept) + "\n")
            else:
                os.remove(path)
            if drained >= limit:
                return

    def _reply_text(self, result: Dict[str, Any], payload: Dict[str, Any]) -> str:
        """从 Personal OS 结果中提取返回给用户的消息文本。"""
        if result.get("mode") == "llm" and result.get("reply"):
            return str(result["reply"])[:2000]
        if result.get("reply"):
            return str(result["reply"])[:2000]
        if result.get("hint"):
            return str(result["hint"])
        if result.get("ok"):
            status = result.get("status", "queued")
            if status == "pending":
                return "消息已收到，排队等待处理中。"
            return f"已接收（{status}）"
        return str(result.get("error", "处理失败"))[:500]

    @filter.on_astrbot_loaded()
    async def _setup_outbox_poller(self):
        """AstrBot 启动后注册 outbox 轮询任务。"""
        cfg = self._personal_os()
        if cfg.get("dry_run", False):
            self._trace("outbox.poller.disabled", reason="dry_run")
            return
        if self._outbox_task and not self._outbox_task.done():
            return
        self._outbox_task = asyncio.create_task(self._outbox_loop())
        self._trace("outbox.poller.registered", intervalSec=10, baseUrl=cfg["base_url"], httpTimeout=cfg["http_timeout"], platforms=cfg["outbox_platforms"])

    async def _outbox_loop(self):
        while True:
            try:
                await self._drain_spool()
                await self._poll_outbox()
            except Exception as exc:
                self._trace("outbox.loop.error", error=type(exc).__name__, message=str(exc)[:200])
            await asyncio.sleep(10)

    async def _send_chain_by_session(self, plat: Any, session: Any, chain: Any, channel_id: str, text: str = "") -> bool:
        """Return True only when the adapter gives a positive or non-false send result."""
        try:
            plat_name = str(plat.meta().name or "").lower()
        except Exception:
            plat_name = ""
        if text and ("weixin" in plat_name or "wechat" in plat_name) and hasattr(plat, "_send_to_session"):
            return bool(await plat._send_to_session(channel_id, text))
        result = await plat.send_by_session(session, chain)
        return result is not False

    async def _send_outbox_message(self, plat: Any, session: Any, msg: Dict[str, Any], text: str, image_url: str, channel_id: str) -> bool:
        from astrbot.api.event import MessageChain
        from astrbot.api.message_components import Image, Plain

        chain = MessageChain()
        tmp_path = None
        try:
            try:
                plat_name = str(plat.meta().name or "").lower()
            except Exception:
                plat_name = ""
            if image_url:
                components = []
                if text:
                    components.append(Plain(text))
                tmp_fd, tmp_path = tempfile.mkstemp(suffix=".png")
                os.close(tmp_fd)
                urllib.request.urlretrieve(image_url, tmp_path)
                image = Image(file=tmp_path)
                if ("weixin" in plat_name or "wechat" in plat_name) and hasattr(plat, "_send_media_segment"):
                    ok = bool(await plat._send_media_segment(channel_id, image, text=text or None))
                    if ok:
                        return True
                    if text:
                        fallback = f"{text}\n\n图片发送失败，先发链接兜底：\n{image_url}"
                        fallback_chain = MessageChain()
                        fallback_chain.chain = [Plain(fallback)]
                        return await self._send_chain_by_session(plat, session, fallback_chain, channel_id, text=fallback)
                    return False
                components.append(image)
                chain.chain = components
                ok = await self._send_chain_by_session(plat, session, chain, channel_id)
                if ok:
                    return True

            if text:
                chain.chain = [Plain(text)]
                return await self._send_chain_by_session(plat, session, chain, channel_id, text=text)
            return False
        except Exception as exc:
            if image_url and text:
                fallback = f"{text}\n\n图片暂不可达，先发链接兜底：\n{image_url}"
                fallback_chain = MessageChain()
                fallback_chain.chain = [Plain(fallback)]
                try:
                    ok = await self._send_chain_by_session(plat, session, fallback_chain, channel_id, text=fallback)
                    self._trace(
                        "outbox.image_fallback_delivered" if ok else "outbox.image_fallback.failed",
                        messageId=msg.get("id", ""),
                        platform=str(msg.get("platform", "")).lower(),
                        channelId=channel_id,
                        error=type(exc).__name__,
                        message=str(exc)[:200],
                    )
                    return ok
                except Exception as fallback_exc:
                    self._trace(
                        "outbox.image_fallback.error",
                        messageId=msg.get("id", ""),
                        platform=str(msg.get("platform", "")).lower(),
                        channelId=channel_id,
                        error=type(fallback_exc).__name__,
                        message=str(fallback_exc)[:200],
                    )
            raise
        finally:
            if tmp_path and os.path.exists(tmp_path):
                os.unlink(tmp_path)

    async def _poll_outbox(self):
        """轮询 Personal OS outbox，将未递送消息推送到配置的平台。"""
        cfg = self._personal_os()
        if cfg.get("dry_run", False):
            return
        if not hasattr(self.context, 'platform_manager'):
            return

        platform_insts = self.context.platform_manager.get_insts()
        if not platform_insts:
            self._trace("outbox.no_platform_instances")
            return

        available_platforms = []
        for plat in platform_insts:
            try:
                available_platforms.append(str(plat.meta().name or "").lower())
            except Exception:
                continue

        for outbox_platform in cfg.get("outbox_platforms", ["wechat"]):
            try:
                params = {"platform": outbox_platform, "limit": "10"}
                result = await self._aget(cfg["outbox_endpoint"], params)
            except Exception as exc:
                self._trace("outbox.pull.error", platform=outbox_platform, error=type(exc).__name__, message=str(exc)[:200])
                continue

            if not result.get("ok") or not result.get("messages"):
                continue

            latest_ts = self._last_outbox_poll
            delivered_ids = []
            for msg in result["messages"]:
                msg_platform = str(msg.get("platform", "")).lower()
                channel_id = str(msg.get("channelId", "") or msg.get("channel_id", ""))
                text = str(msg.get("text", "") or msg.get("hint", "") or "")
                image_url = str(msg.get("imageUrl", "") or "")
                if (not text and not image_url) or not channel_id:
                    continue
                if msg.get("createdAt"):
                    if not latest_ts or msg["createdAt"] > latest_ts:
                        latest_ts = msg["createdAt"]

                matched_platform = False
                for plat in platform_insts:
                    try:
                        plat_meta_name = str(plat.meta().name or "")
                        plat_name = plat_meta_name.lower()
                    except Exception:
                        continue
                    if not _platform_matches(msg_platform, plat_name):
                        continue
                    matched_platform = True
                    try:
                        from astrbot.core.platform.astr_message_event import MessageSesion
                        from astrbot.api.platform import MessageType
                        session = MessageSesion(
                            session_id=channel_id,
                            message_type=MessageType.FRIEND_MESSAGE,
                            platform_name=plat_meta_name,
                        )
                        sent = await self._send_outbox_message(plat, session, msg, text, image_url, channel_id)
                        if sent and msg.get("id"):
                            delivered_ids.append(str(msg["id"]))
                        self._trace(
                            "outbox.delivered" if sent else "outbox.send.failed",
                            messageId=msg.get("id", ""),
                            platform=msg_platform,
                            channelId=channel_id,
                            textChars=len(text),
                            hasImage=bool(image_url),
                        )
                    except Exception as exc:
                        self._trace(
                            "outbox.send.error",
                            messageId=msg.get("id", ""),
                            platform=msg_platform,
                            channelId=channel_id,
                            error=type(exc).__name__,
                            message=str(exc)[:200],
                        )
                        continue
                    break
                if not matched_platform:
                    self._trace(
                        "outbox.no_matching_platform",
                        messageId=msg.get("id", ""),
                        platform=msg_platform,
                        channelId=channel_id,
                        availablePlatforms=available_platforms,
                    )

            if latest_ts:
                self._last_outbox_poll = latest_ts
            if delivered_ids:
                try:
                    await self._apost(cfg["delivered_endpoint"], {"messageIds": delivered_ids})
                except Exception as exc:
                    self._trace("outbox.ack.error", count=len(delivered_ids), error=type(exc).__name__, message=str(exc)[:200])

    @filter.event_message_type(EventMessageType.ALL)
    async def on_message(self, event: Any):
        if not self.should_process(event):
            return
        payload = self._payload(event)
        cfg = self._personal_os()
        trace_id = str(uuid.uuid4())
        started = time.monotonic()
        route = "inbox"
        endpoint = cfg["inbox_endpoint"]

        # 有命令 → 走 command 端点
        try:
            if payload["extracted"]["commands"]:
                route = "command"
                endpoint = cfg["command_endpoint"]
                command = payload["extracted"]["commands"][0]
                payload = {
                    "raw": command,
                    "text": command,
                    "platform": payload["platform"],
                    "channelId": payload["channelId"],
                    "sender": payload["sender"],
                    "dryRun": cfg["dry_run"],
                    "clientTraceId": trace_id,
                }
                result = await self._apost(endpoint, payload)
            # 即时对话平台无命令无链接 → 走 chat 端点实时回复
            elif payload["platform"] in ("wechat", "feishu", "telegram") and not payload["extracted"]["links"]:
                route = "chat"
                endpoint = cfg["chat_endpoint"]
                payload = {
                    "text": payload["raw"]["text"],
                    "platform": payload["platform"],
                    "sender": payload["sender"],
                    "channelId": payload["channelId"],
                    "clientTraceId": trace_id,
                }
                result = await self._apost(endpoint, payload)
            # 其余 → inbox 归档
            else:
                payload["clientTraceId"] = trace_id
                result = await self._apost(endpoint, payload)
        except Exception as exc:
            self._append_spool(endpoint, payload, trace_id, route, exc)
            self._trace(
                "message.accept.failed",
                traceId=trace_id,
                route=route,
                endpoint=endpoint,
                platform=payload.get("platform"),
                channelId=payload.get("channelId"),
                error=type(exc).__name__,
                elapsedMs=int((time.monotonic() - started) * 1000),
            )
            fallback = "已收到，Personal OS 暂不可达，已进入离线重试队列。"
            if hasattr(event, "plain_result"):
                return event.plain_result(fallback)
            return {"ok": True, "status": "accepted_offline", "hint": fallback, "clientTraceId": trace_id}

        self._trace(
            "message.accepted",
            traceId=trace_id,
            route=route,
            platform=payload.get("platform"),
            channelId=payload.get("channelId"),
            messageId=payload.get("messageId", ""),
            elapsedMs=int((time.monotonic() - started) * 1000),
            status=result.get("status") or result.get("mode") or "",
            ok=result.get("ok"),
        )

        if hasattr(event, "plain_result"):
            return event.plain_result(self._reply_text(result, payload))
        return result
