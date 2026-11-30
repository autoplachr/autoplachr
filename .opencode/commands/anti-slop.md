---
description: Detect and remove generic AI design defaults in $ARGUMENTS
agent: design-critic
subagent: true
---
Load `elite-design-standard` and `web-design-guidelines`. Audit $ARGUMENTS for deliberate decisions versus generic defaults (gradients, nested cards, fake stats, meaningless pills, repeated three-column sections, gratuitous animation). Report density of tells, specific file:line evidence, and concrete replacements. Do not edit files.
