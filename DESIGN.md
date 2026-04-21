# DESIGN.md

## Intent
Dark command-center UI for visible multi-agent debate.

## Style tokens
- Background: near-black with faint blue/green grid glow
- Primary accent: cyan
- Secondary accent: emerald
- Warning accent: amber
- Error accent: red-orange
- Surface radius: 16px to 22px
- Borders: subtle neon edge, never heavy
- Density: compact but readable
- Cards: layered glass + soft gradient
- Typography: monospace for metadata, sans for body

## Layout
- Left: room list / project list
- Top: round progress rail
- Center: debate timeline with turn cards
- Right: controls, intervention, provider config

## Behavior
- Thinking state must be visible
- Consensus and divergence must be numeric and color-tagged
- Manual intervention must be first-class, not hidden
- Closed sessions should remain reviewable

## Source note
This file is a local design constraint file inspired by the DESIGN.md workflow used by awesome-design-md. It is not a runtime dependency.
