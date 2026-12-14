# ADR 0001 — Adopt Indus v1.0

## Status

Accepted

## Context

FlowEngine Studio needs one approved visual direction across the workflow editor, component library, and execution monitoring surfaces. Teal and terracotta were earlier theme proposals.

## Decision

Adopt Indus v1.0 with an Indigo and Brass identity and the tagline “Intelligence in every connection.” Discontinue the teal and terracotta proposals. Default to Indus Dark and support Light, Dark, and System preferences.

Use [the design system](../design/DESIGN-SYSTEM.md) and [design tokens](../design/DESIGN-TOKENS.json) as the implementation specification. Use shared semantic CSS custom properties across themes and target WCAG 2.2 AA.

## Consequences

The existing Figma file and node references are retained. Figma color migration remains pending because of the Starter plan MCP rate limit. Until migration is complete, use the repository token specification for approved Indus color values. Component designs and application screens remain pending. See [Figma references](../design/FIGMA-REFERENCES.md).
