# Reviewed n8n and native workflow setup

Download the original inactive JSON templates from **Automation → n8n workflow templates** or **Workflows → External n8n nodes and templates**. n8n remains a separately operated
external service; it is not a Javo dependency or bundled MIT component.
The bridge submits a proposal against an exact saved Javo revision. Check the
test evidence for the version you intend to run.

1. Save a supported manual local workflow in Javo. Available templates are caption,
   Hindi voice script, ideas from supplied source-labelled trends, and posting time with owner review.
2. In Integrations, create an `n8n` grant with `read_status`, `read_workflows`,
   `propose_workflow` and `read_own_results`. Use a short expiry.
3. In your separate n8n instance, import
   `integrations/n8n-reviewed-drafting.json`, retaining its inactive state.
4. Create an HTTP Header Auth credential named as you choose. Header name is
   `Authorization`; value is `Bearer ` followed by the new client token. Select
   that credential on all five HTTP Request nodes. Never paste the owner token
   or a credential into a Code node, expression, export or workflow JSON.
5. Set the saved workflow UUID, loopback Javo URL and verified brief in Set brief.
   For **Posting time with owner review**, also enter the asset and account IDs
   copied from **Content → Use these selections in a workflow**, and set the
   preferred hour in IST (default 18). For **Social connection check**, set the saved account ID alone. The run verifies the current official API grant before its review step.
   `127.0.0.1` means the n8n host; a container/remote host cannot reach Javo through
   its own loopback. This template deliberately does not expose Javo on a LAN.
6. Run manually. Open Javo Review inbox, inspect the exact graph/prompts/input and
   approve or reject. Resume Javo separately only when ready to execute.
7. Inspect the actual run and returned result. A timeout retains the existing
   proposal/run receipt; inspect it instead of creating an automatic replacement.

The17 nodes include manual/disabled schedule starts, brief input, validation,
saved revision selection, proposal submission, durable reference, wait/status
polling, completed/eligible branches, actual result fetch, verified report,
stop-without-replay and sanitized failure output. Polling is capped at30×10seconds
plus request time. It uses the per-execution zero-based `$runIndex`, described in
the [official metadata reference](https://github.com/n8n-io/n8n-docs/blob/main/docs/build/code-in-n8n/use-built-in-shortcuts/n8n-metadata.md).
Wait behavior follows the [official Wait node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.wait/).
The scheduled trigger stays disabled pending separate operator review. Reads are
limited to the first20 saved workflow summaries; choose a listed workflow.

The smaller `integrations/n8n-read-status.json` performs a manual read only.
Regenerate and check the reviewed template from the repository root:

```powershell
python scripts/build-n8n-templates.py
node scripts/verify-n8n-templates.cjs
```

Native Javo exposes 17 node definitions with honest execution availability through
`/api/workflows/node-types`. Trigger, AI Prompt, Delay, Condition, Approval,
Suggest posting time, Check social connection, and End execute today. Native conditions choose one safe data-only branch;
approval gates save the actual draft and release the worker until owner review.
Other types can be saved for planning and are rejected before enqueue.
Retries, general automatic graph triggers and voice/media nodes require
independent implementation and acceptance. Live publication timers are armed in Content. The n8n
template's control nodes do not make those native Javo nodes executable.

## Independent engine acceptance

The optional External n8n reviewed workflow acceptance CI job installs pinned
n8n2.48.7 outside the checkout, suppresses all upstream lifecycle scripts and
loads only seven core node types. It uses the official SQLite release binding,
records whether a vendor digest was available, retains dependency-audit reports
and refuses to proceed with critical findings. Remaining findings are not waived
by an engine pass. This independently licensed runtime is never an app payload.

`scripts/verify-n8n-engine.py` imports the original template with a disposable
scoped client credential and isolated Javo profile. It exercises actual approval,
bounded status polling, result verification and rejection without dispatch. It
uses no owner credentials, live social/email action, cloud model or paid service.
A green engine check proves those paths on that runner; it does not certify
every n8n node, production security or readiness on an8GB laptop. Run one heavy
external tool at a time; the laptop's interrupted install remains unverified.

Actual engine acceptance at5aac1c9/run44767817891 passed both paths. It caught
an expression-delimiter collision in the HTTP JSON bodies that generic JavaScript
compilation did not catch. Nested object closings are now spaced and guarded by
the template contract check. Approval never substitutes for the final run receipt.
