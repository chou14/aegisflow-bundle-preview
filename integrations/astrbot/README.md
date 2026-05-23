# AstrBot Integration

AstrBot is treated as a platform bridge only. It receives Feishu/WeChat messages, extracts commands and links, then forwards normalized events to AegisFlow.

Boundary:

- AstrBot does not write the knowledge base.
- AstrBot does not store business state.
- WeChat defaults to read-only pending.
- AegisFlow owns inbox, decomposition, consensus, quality gates, Markdown output, and dashboard state.
