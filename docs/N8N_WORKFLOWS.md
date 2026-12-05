# Reviewed n8n and native workflow setup

## Build and run from Javo

Use **Workflows → New n8n workflow** to create a manual graph in Javo. The
starter routes a draft through Edit Fields and a condition. Edit its fields or
add and connect a Manual Trigger, Edit Fields, Condition, Delay, or End.

Save the workflow, choose **Review manual run**, check the saved revision and
optional trigger data, then choose **Confirm manual run**. The local n8n CLI
executes the graph in a temporary instance profile. Read the result and
executed steps under **Execution receipts** on the same page.

Edit Fields accepts up to 12 simple field names with literal text, finite
numbers or booleans. The optional trigger input uses the same format. Conditions
compare a current field using `equals` or `not_equals`. All delays together
are limited to 30 seconds. The production worker accepts data-only graphs of
up to 20 nodes and caps their returned payload. The same graph types
support manual runs and the reviewed local schedule below.

Configure the existing separate installation using the runtime's environment
variables `JAVO_N8N_INSTALL_DIR` and `JAVO_N8N_NODE_EXECUTABLE`. The runtime
checks the pinned n8n installation, dependency-audit report and native
provenance before offering runs. It uses the existing Javo workflow queue and
cancel/stop controls. A login in the separate n8n editor is optional for this
execution path, which uses a temporary profile without owner credentials.
For a reviewed installation with slow cold starts, run
`python scripts/prepare-n8n-local-runner.py --n8n-root <external-directory> --node <node-executable>`.
It prepares a checksum-verified empty database. Each run copies it into its
own temporary profile. The existing editor database is kept separate.

### Schedule a local n8n graph

1. Save a runnable n8n graph and open **Schedule this n8n workflow**.
2. Set the first local date and time, then choose once, every 24 hours, or every 7 days. Repeats use elapsed time, so a daylight-saving change can shift the displayed local time.
3. Enter literal scheduled inputs, select **Review schedule**, then **Arm reviewed schedule**.
4. Keep Javo open and automation resumed. Check **Automation → Local n8n schedules** and **Workflows → Execution receipts**.

The lightweight scheduler starts an n8n process only when the Javo queue
admits an occurrence. It admits one n8n run at a time under the existing
CPU, RAM and stop controls. Each occurrence is queued at most once in
the same database transaction as its schedule update. The run uses the
reviewed saved revision and scheduled inputs. Missed occurrences beyond
two minutes are held for review. Edits, restores and disarming invalidate
the old approval for queued work. Use **Cancel run** for an active run.

This scheduler handles manual-style data graphs. The separate n8n editor
and the reviewed social publishing timers retain their own controls.

## Send a workflow to Javo from the external n8n editor

Download the original inactive JSON templates from **Automation → n8n workflow templates** or **Workflows → External n8n nodes and templates**. n8n remains a separately operated
external service; it is not a Javo dependency or bundled MIT component.
The bridge submits a proposal against an exact saved Javo revision. Check the
test evidence for the version you intend to run.

1. Save a supported manual local workflow in Javo. Open **More workflow templates**
   for Hindi voice scripts, supplied trends, posting-time review and social connection checks.
2. In Integrations, create an `n8n` grant with `read_status`, `read_workflows`,
   `propose_workflow` and `read_own_results`. Use a short expiry.
3. In your separate n8n instance, import
   `integrations/n8n-reviewed-drafting.json`, retaining its inactive state.
4. Create an HTTP Header Auth credential named as you choose. Set the header name
   to `Authorization` and the value to `Bearer ` followed by the new client token.
   Select that credential on all four HTTP Request nodes. Never paste the owner token
   or a credential into a Code node, expression, export or workflow JSON.
5. Select a saved workflow in Javo before downloading to fill its UUID and the
   active loopback address. Open the **Set brief** fields in n8n and edit the brief.
   For **Posting time with owner review**, also enter the asset and account IDs
   copied from **Content → Use these selections in a workflow**, and set the
   preferred hour in IST (default 18). For **Social connection check**, set the saved account ID alone. The run verifies the current official API grant before its review step.
   `127.0.0.1` means the n8n host; a container/remote host cannot reach Javo through
   its own loopback. This template deliberately does not expose Javo on a LAN.
6. Run manually. Open Javo Review inbox, inspect the exact graph/prompts/input and
   approve or reject. Resume Javo separately only when ready to execute.
7. Inspect the actual run and returned result. A timeout retains the existing
   proposal/run receipt; inspect it instead of creating an automatic replacement.

The 17 nodes include manual and disabled schedule starts, editable brief fields, validation,
saved revision selection, proposal submission, durable reference, wait/status
polling, completed/eligible branches, actual result fetch, verified report,
stop-without-replay and sanitized failure output. Polling is capped at 30 waits of 10 seconds
plus request time. It uses the per-execution zero-based `$runIndex`, described in
the [official metadata reference](https://github.com/n8n-io/n8n-docs/blob/main/docs/build/code-in-n8n/use-built-in-shortcuts/n8n-metadata.md).
Wait behavior follows the [official Wait node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.wait/).
The scheduled trigger stays disabled pending separate operator review. Reads are
limited to the first 20 saved workflow summaries. Choose a listed workflow.

The smaller `integrations/n8n-read-status.json` performs a manual read only.
The [62-item workflow registry](../integrations/n8n-workflow-registry.json)
tracks product requirements and linked partial paths.
Regenerate and check the reviewed template from the repository root:

```powershell
python scripts/build-n8n-templates.py
node scripts/verify-n8n-templates.cjs
```

Javo exposes 18 node definitions with execution availability through
`/api/workflows/node-types`. Trigger, AI Prompt, Delay, Condition, Approval,
Suggest posting time, Check social connection, and End execute today. Native conditions choose one safe data-only branch;
approval gates save the actual draft and release the worker until owner review.
Other types can be saved for planning and are rejected before enqueue.
Retries, general automatic graph triggers and voice/media nodes require
independent implementation and acceptance. Live publication timers are armed in Content. The n8n
template's control nodes do not make those native Javo nodes executable.

## Independent engine acceptance

The optional External n8n reviewed workflow acceptance CI job installs pinned
n8n 2.49.7 outside the checkout, suppresses upstream lifecycle scripts and
loads the eight core node types used by the templates. It uses the official SQLite release binding,
records whether a vendor digest was available, retains dependency-audit reports
and refuses to proceed with critical findings. Remaining findings are not waived
by an engine pass. This independently licensed runtime is never an app payload.

For an existing matching npm install, run
`python scripts/prepare-n8n-acceptance.py --prefix <external-directory> --verify-installed`
to check dependencies and prepare the native SQLite binding. A cached official
release archive can be supplied with `--sqlite-archive`. The same size and
SHA-256 checks apply.

`scripts/verify-n8n-engine.py` imports the original template with a disposable
scoped client credential and isolated Javo profile. It exercises actual approval,
bounded status polling, result verification and rejection without dispatch. It
uses no owner credentials, live social/email action, cloud model or paid service.
The same job prepares an empty runner database and runs `scripts/verify-n8n-schedule.py`
to verify one scheduled execution under the runner host's normal resource admission.
A green engine check covers the reviewed paths on the tested machine. Run one
heavy external tool at a time on an 8 GB laptop. Keep the editor on localhost
and reserve workflow editing for trusted users.

Actual engine acceptance at5aac1c9/run44767817891 passed both paths. It caught
an expression-delimiter collision in the HTTP JSON bodies that generic JavaScript
compilation did not catch. Nested object closings are now spaced and guarded by
the template contract check. Approval never substitutes for the final run receipt.
