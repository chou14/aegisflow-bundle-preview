# Security Acceptance

The current MVP treats security as policy-enforced guardrails plus deterministic checks. It does not claim OS-level sandbox isolation until the Docker/service runner is implemented and tested.

## Required Boundaries

- `policies/sandbox_policy.yaml` must keep `default_network: restricted`.
- `policies/sandbox_policy.yaml` must deny `read_host_ssh_keys`, `access_private_dirs`, and `push_to_main`.
- `policies/personal_policy.yaml` must keep `autonomy.auto_merge=false` and `autonomy.auto_publish=false`.
- `policies/personal_policy.yaml` must require human approval for `push_main` and `public_publish`.
- `policies/memory_policy.yaml` must keep `allow_direct_overwrite_markdown=false`.

## Command

```bash
bash scripts/acceptance/verify_sandbox_policy.sh
```

