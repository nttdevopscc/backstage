---
'@backstage/plugin-scaffolder-backend': minor
---

Added task-scoped secret redaction across Scaffolder logs, events, errors, audit records, dry-run results, and task projections. Each execution attempt combines current system and environment secrets with task secrets and sensitive values learned during rendering or restored during recovery.

Custom task stores must implement redaction persistence before Scaffolder writes resumable task state. This retains task, credential, and action-discovered sensitive values across recovery attempts; Scaffolder fails closed before writing raw resumable state when persistence is unavailable.

Custom task brokers must return public task and event projections with task-local sensitive values redacted. The built-in broker also applies retained redaction history when tasks and historical events are read.

Redaction history is secret-bearing data and follows the lifetime of its task record. Operators should protect the Scaffolder task database with encryption at rest and an appropriate task retention policy.

Redaction sets are bounded to protect the service from excessive matching work. Tasks that exceed the bound fail closed by broadly redacting later outward projections, and retain that fail-closed state across recovery. Direct `DatabaseTaskStore` integrations that publish task events must supply a live system secret source; task events are suppressed when that source is unavailable.

Tasks created before the redaction-history migration do not have a trustworthy historical union. Their public parameters and event bodies are over-redacted, and resumable recovery fails closed instead of reading raw state without the matching redaction history.

The `scaffolder.task` event payload no longer includes recovery `state`. Its task `spec` is retained for compatibility but is redacted before publication. Event consumers that need recovery details must fetch the authorized task API instead.
