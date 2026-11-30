---
description: Application security review of $ARGUMENTS
agent: security
subagent: true
---
Load `security-and-hardening` and `code-review-and-quality`. Review $ARGUMENTS for authn/authz, input validation, injection, secret handling, RLS/policies, rate limiting, SSRF and privacy risks. No destructive tests, no production credentials, no edits. Report severity, file:line and concrete fixes.
