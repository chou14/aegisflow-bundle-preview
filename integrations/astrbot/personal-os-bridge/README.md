# personal-os-bridge

This AstrBot plugin forwards Feishu/WeChat group messages into AegisFlow:

- GitHub links and mentions go to `POST /api/bot/inbox`.
- Slash commands go to `POST /api/bot/command`.
- WeChat events are sent as `pending`.
- The plugin does not write Markdown or keep business state.

Install by copying this folder into AstrBot plugins, then create a runtime config from `config.example.yaml`.

Use Feishu first. Enable WeChat only after allowlist groups are configured and `auto_reply` remains false.
