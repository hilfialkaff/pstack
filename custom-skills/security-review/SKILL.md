---
name: security-review
description: Review code diffs for concrete security vulnerabilities. Use before opening a PR when changes touch authentication, authorization, tenant isolation, payments, external APIs, webhooks, database queries, user input, secrets, PII, deserialization, or dependencies.
disable-model-invocation: true
---

# Security review

Review the supplied diff for exploitable security defects. Do not modify code.

## Review the diff

1. Read the full diff and the code needed to trace changed data from source to guard to sink. Do not expand into a general application audit.
2. Identify trust boundaries, attacker-controlled values, principals, tenant identifiers, and side effects changed by the diff.
3. Run a focused test or local reproduction for each suspected issue when practical. Never send exploit input to production or a third-party service.
4. Report only findings you can prove from code or a safe local run. Mark unresolved questions as coverage gaps, not vulnerabilities.

## Check relevant boundaries

- Authentication and authorization. Verify each externally reachable route has the required authentication and server-side permission checks. Check object-level access, not only role or route access.
- Tenant and data isolation. Verify the tenant comes from the authenticated context and constrains every read, write, background job, and cache key that crosses tenant boundaries.
- Payments. Verify the server derives price, amount, recipient, and ownership from trusted state. Check payment state transitions, replay, duplicate requests, and webhook signatures when changed.
- Input validation and injection. Validate type, size, range, and allowed format at each boundary. Trace user-controlled values into SQL, HTML, URLs, shell commands, templates, file paths, and parsers. Check SQL injection, XSS, SSRF, and command injection paths. Verify SQL parameterization, context-appropriate HTML encoding, outbound URL restrictions, argument separation, and allowlists for dynamic identifiers.
- External APIs and webhooks. Check endpoint validation, authentication, signature verification, replay windows, SSRF paths, timeouts, and exposure of credentials or response data.
- Secrets and PII. Check source, logs, traces, errors, prompts, and fixtures. Do not repeat secret values in findings. Identify the value type and its location, then redact the value.
- Deserialization. Check untrusted serialized input for unsafe object construction, polymorphic type selection, custom hooks, unbounded sizes, and missing schema validation.
- Dependencies. For each newly introduced dependency, inspect its exact package and version, lockfile entry, source registry, install scripts, and relevant existing audit output. Do not call a dependency vulnerable only because it is new. Do not claim an advisory without checking its source.

Skip categories the diff does not touch. Do not claim a category is safe when the required code or test is unavailable.

## Report findings

Order confirmed findings by impact. Include these fields for each finding:

- Severity. Use Critical, High, Medium, or Low and tie it to the demonstrated impact.
- Location. Give the exact repository-relative file path and line number of the vulnerable code.
- Exploit path. State the attacker precondition, request or input, path through the code, and affected data or action.
- Evidence. Cite the guard or sink that proves the issue. Include the exact safe test or reproduction command and its result when run.
- Fix. Name the concrete code change that closes the path. Avoid generic advice such as "sanitize input".

Do not report style issues, hypothetical risks without a reachable path, or generic security filler. If no verified finding remains, say so and list the changed boundaries reviewed and any coverage gaps. Do not claim the application is secure or that this is a full audit.
