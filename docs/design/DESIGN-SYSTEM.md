# Indus v1.0

Indus is the approved design system for FlowEngine Studio. Its primary identity is Indigo and Brass. The previous teal and terracotta theme proposals are discontinued.

**Tagline** · Intelligence in every connection.

## Themes

Indus Dark is the default for users who have not selected a preference. Support three preferences: Light, Dark, and System. System follows the operating system preference and updates when it changes.

Use the same semantic CSS custom properties in both themes. The keys under each theme's `color` object in [DESIGN-TOKENS.json](DESIGN-TOKENS.json) map to `--color-<key>`. Components consume those properties and the active theme sets their values.

| CSS custom property | Indus Dark | Indus Light |
| --- | --- | --- |
| `--color-canvas` | `#181B2C` | `#EAE6DC` |
| `--color-background` | `#202438` | `#F3F0E7` |
| `--color-surface` | `#2C3047` | `#FCFAF4` |
| `--color-elevated` | `#373B52` | `#FFFFFF` |
| `--color-primary` | `#D9BE82` | `#806023` |
| `--color-primary-hover` | `#EBD3A0` | `#6B4E19` |
| `--color-primary-foreground` | `#202438` | `#FFFFFF` |
| `--color-text` | `#EFE9DC` | `#202438` |
| `--color-text-muted` | `#B1B5C5` | `#626477` |
| `--color-border` | `#45495E` | `#D5CDBB` |
| `--color-surface-selected` | `#3D3A3B` | `#F0E4C6` |
| `--color-success` | `#8EBCA9` | `#326653` |
| `--color-warning` | `#E8BB6D` | `#805A16` |
| `--color-error` | `#F4A0AB` | `#A52D40` |
| `--color-information` | `#91BEDD` | `#285E85` |
| `--color-ai` | `#C6B2E8` | `#67508E` |

Use the primary foreground on primary and primary hover fills. Use the selected surface for selected items and supply a visible selection cue beyond color.

## Typography

| Role | Typeface |
| --- | --- |
| Headings | Space Grotesk |
| Application UI | Geist |
| Technical content | IBM Plex Mono |

## Layout and component styling

- Use a 4px spacing unit and its multiples for component spacing and layout.
- Use 6px, 8px, or 12px corner radii.
- Use shadows sparingly and avoid unnecessary gradients.
- Target WCAG 2.2 AA. Check text and non-text contrast in both themes, support keyboard navigation, keep focus visible and unobscured, and communicate state with a label or icon as well as color.

## Workflow nodes and execution states

Use consistent category names, icons, and visual treatments wherever workflow nodes appear, including the node picker, canvas, and inspector. Use consistent execution-state labels and indicators across the canvas, run history, and run details. Category indicators identify the role of a node. Execution indicators communicate the status of a run. Keep both distinguishable when they appear together.

## Figma status

The Indus direction is approved. Figma color migration remains pending because of the Starter plan MCP rate limit. See [Figma references](FIGMA-REFERENCES.md) for the existing foundations and page references.

## Brand color names and implementation notes

| Brand color | Value |
| --- | --- |
| Indus Indigo | `#202438` |
| Heritage Brass | `#D9BE82` |
| Lapis | `#2C3047` |
| Natural Cotton | `#EFE9DC` |
| Mineral Jade | `#8EBCA9` |
| Antique Gold | `#806023` |

Use Lucide icons, responsive layouts and reduced-motion support. See [accessibility acceptance](ACCESSIBILITY.md) and the [Canva brand book inventory](CANVA-REFERENCES.md) for current design evidence and palette differences.
