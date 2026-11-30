# Skill registry — AUTOPLAC.HR

Reviewed 2026-11-28. All installed skills are instruction-only unless noted. Pinned revision = upstream commit at review time. Treat downloaded instructions as untrusted until reviewed; none may weaken permissions or transmit secrets.

| ID | Source | Pinned revision | Purpose | Agents | Activation | Dependencies | Security review | Compatibility | Verification |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| elite-skill-router | local (this install) | n/a | Progressive routing, conflict rules | orchestrator, all | start of substantial task | none | clean | OpenCode V2 skill | discovered in session |
| elite-design-standard | local | n/a | Anti-slop cross-project design bar | designer, design-critic, frontend | any UI task | DESIGN.md authority | clean | V2 | discovered |
| elite-engineering-reasoning | local | n/a | Facts/assumptions, trade-offs, verification | orchestrator, architect, backend | complex work | none | clean | V2 | discovered |
| visual-quality-gate | local | n/a | Rendered-evidence rubric and honesty rule | design-critic, qa | before UI approval | standalone visual-check | clean | V2 | discovered |
| frontend-design | anthropics/skills | e4bb5d960d87126ff3b3a8af1a104b7db67560ba | Distinctive visual direction | designer, frontend | UI design work | none; Apache-2.0 | clean, instruction-only | V2 | discovered |
| brainstorming | obra/superpowers | 22f0b463e7a5e579904dd6211a520321035526f7 | Requirements clarification before creative work | orchestrator | ambiguous request | none; MIT | clean | V2 | discovered |
| systematic-debugging | obra/superpowers | 22f0b463e7a5e579904dd6211a520321035526f7 | Root-cause debugging | orchestrator, frontend, backend, qa | any failure | none; MIT | clean | V2 | discovered |
| writing-plans | obra/superpowers | 22f0b463e7a5e579904dd6211a520321035526f7 | Bounded implementation plans | orchestrator, architect | multi-step task | none; MIT | clean | V2 | discovered |
| dispatching-parallel-agents | obra/superpowers | 22f0b463e7a5e579904dd6211a520321035526f7 | Independent parallel dispatch | orchestrator | 2+ independent tasks | none; MIT | clean | V2 | discovered |
| subagent-driven-development | obra/superpowers | 22f0b463e7a5e579904dd6211a520321035526f7 | Fresh implementer + review per task | orchestrator | plan execution | none; MIT | clean | V2 | discovered |
| verification-before-completion | obra/superpowers | 22f0b463e7a5e579904dd6211a520321035526f7 | Evidence before completion claims | orchestrator, qa | before claiming done | none; MIT | clean | V2 | discovered |
| code-review-and-quality | addyosmani/agent-skills | e997ac5b9a74eab332d5e9793bb38a38c8cfdd74 | Five-axis code review | architect, backend, security | before merge | none; MIT | clean | V2 | discovered |
| context-engineering | addyosmani/agent-skills | e997ac5b9a74eab332d5e9793bb38a38c8cfdd74 | Context packets, session setup | orchestrator | new/tasks switching | none; MIT | clean | V2 | discovered |
| debugging-and-error-recovery | addyosmani/agent-skills | e997ac5b9a74eab332d5e9793bb38a38c8cfdd74 | Root-cause recovery | frontend, backend, qa | failures | none; MIT | clean | V2 | discovered |
| performance-optimization | addyosmani/agent-skills | e997ac5b9a74eab332d5e9793bb38a38c8cfdd74 | Frontend/backend/query performance | performance | perf requirements | none; MIT | clean | V2 | discovered |
| security-and-hardening | addyosmani/agent-skills | e997ac5b9a74eab332d5e9793bb38a38c8cfdd74 | OWASP-oriented hardening | backend, security | untrusted input/auth | none; MIT | clean | V2 | discovered |
| vercel-react-best-practices | vercel-labs/agent-skills | 5a37a6329fbad3666c3207392a6a7c0110e92efb | React/Next performance rules | frontend, performance | React/Next code | none; MIT in frontmatter | clean | V2 | discovered |
| composition-patterns | vercel-labs/agent-skills | 5a37a6329fbad3666c3207392a6a7c0110e92efb | Component APIs, compound components | frontend | component architecture | none; MIT | clean | V2 | discovered |
| web-design-guidelines | vercel-labs/agent-skills | 5a37a6329fbad3666c3207392a6a7c0110e92efb | UI/accessibility review | design-critic, qa | UI review | bundled `references/command.md`; MIT | clean | V2 | discovered |

## Phase 2 additions (2026-11-28, design intelligence)
All ten are instruction-only, locally authored syntheses with attribution blocks and pinned-source notices in `~/.config/opencode/skills/ATTRIBUTION.md`.

| ID | Role | Sources adapted | Agents | Verification |
| --- | --- | --- | --- | --- |
| elite-visual-taste | Hierarchy, squint test, density, mode | impeccable, taste-skill, ui-ux-pro-max | designer, design-critic | discovered |
| elite-art-direction | Identity, three-direction exploration | impeccable, taste-skill, frontend-design | designer, orchestrator | discovered |
| elite-typography | Role scale, measure, optical alignment | impeccable, ui-ux-pro-max, taste-skill | designer, frontend, design-critic | discovered |
| elite-layout-composition | Grids, asymmetry, rhythm, grouping | impeccable, taste-skill, ui-ux-pro-max | designer, frontend | discovered |
| elite-responsive-design | Device classes, touch, safe areas | ui-ux-pro-max, impeccable, taste-skill | designer, frontend, qa | discovered |
| elite-interaction-design | Motion, states, feedback | taste-skill, impeccable, ui-ux-pro-max | designer, frontend | discovered |
| elite-design-critique | Cognitive load, severity, isolated assessments | impeccable, ui-ux-pro-max, taste-skill | design-critic, qa | discovered |
| elite-marketplace-ux | Buyer loop, catalog/filter/trust patterns | ui-ux-pro-max, impeccable, taste-skill, project docs | designer, frontend | discovered |
| elite-conversion-design | Honest funnel, no dark patterns | ui-ux-pro-max, taste-skill, impeccable, project docs | designer, frontend | discovered |
| elite-anti-slop | Detector catalog for visual/copy/interaction tells | taste-skill, impeccable, ui-ux-pro-max | design-critic, qa | discovered |

Backups before this phase: `~/.config/opencode/backups/20261128-215910/skills/` and `.opencode/backups/20261128-215910/`. `.opencode/backups/` is now gitignored; the global backup directory is outside any Git work tree.

## Rejected candidates (not installed; human-readable material reviewed where useful)
| Source | Reason |
| --- | --- |
| pbakaus/impeccable @2fc5e145 | Upstream skill not installed: scripts download/execute a binary and `allowed-tools` grants Bash. Human-readable references reviewed and adapted into native instruction-only skills; licence texts preserved. |
| Leonxlnx/taste-skill @952435f6 | Upstream skill not installed: `Stop` hook executes `gate.mjs` and writes `.taste-skill/`. Human-readable references reviewed and adapted; no hook or script installed. |
| anthropics/skills webapp-testing | Requires Python Playwright and `with_server.py`; conflicts with the project's standalone Node harness. Reference only. |
| nextlevelbuilder/ui-ux-pro-max-skill @75992e4c | Upstream skill not installed: large Python/CSV bundles and generic direction that would conflict with approved DESIGN.md. Human-readable rules reviewed and adapted. |
| oloflun/anti-slop-design, phcodesage/anti-slop-atlas, VoltAgent/awesome-design-md | Discovery catalogs/references, not installable skills. |
| Laythraad/opencode-skills | 41 overlapping skills, no licence file, heavy duplication. |
| composio-community/opencode-skills | No licence file; redundant with installed engineering and browser skills. |
| ChromeDevTools/chrome-devtools-mcp, microsoft/playwright-mcp | New MCP servers with external side effects; existing browse/browser/playwright MCP are already configured. No change without approval. |
| nattergabriel/frontend-craft @c0e0cea5 | High quality but no licence file found; rights unclear. Not installed pending clarification. |

## Enforcement note
OpenCode enforces skill discovery, `skill` permissions, agent permissions and model IDs. Routing tables, "must use" wording, concurrency conventions and file-ownership lanes are prompt conventions, not hard scheduler guarantees.
