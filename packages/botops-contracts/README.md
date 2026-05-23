# BotOps Contracts

These JSON Schemas define the stable boundary between AstrBot, Feishu/WeChat adapters, trend jobs, and AegisFlow Personal OS.

Hard rules:

- Automatic content is always `publish:false`.
- Raw inbound events are preserved before extraction.
- WeChat events default to pending review.
- Missing model credentials or failed model calls must be surfaced as errors, not converted into fallback content.
