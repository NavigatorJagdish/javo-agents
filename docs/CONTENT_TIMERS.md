# Content planning and scheduled dispatch

1. In **Content**, choose an imported asset and a destination. Pick a preferred hour in India Standard Time and click **Suggest posting time**. It checks the next 14 days and suggests a slot at least 15 minutes away and at least an hour from saved work for that destination. You can edit the suggested time before saving.
2. To reuse planning in a graph, choose **Workflows → Use posting time and review**. Copy the trigger data from **Content → Use these selections in a workflow**. The node returns a calendar suggestion to its review step. It has no write access to the calendar or publishing APIs.
3. Save a schedule in Content. Open **Review preview**, select simulation or real official API publication, then approve the exact snapshot. Check destination, media, caption, visibility and planned time.
4. Explicitly arm that mode's timer. Approval alone does not arm it. **Publish reviewed content now** is a separate immediate action.
5. Keep Javo running and automation resumed at the intended time. Inspect the saved timer and receipt. Cancel an armed timer before its due time to prevent dispatch.

Live schedules use the same official Facebook Pages, Instagram Professional and YouTube authorization and media checks as manual publishing. At due time the runtime rechecks identity, exact approval and dispatch mode. A durable claim and receipt protect against duplicate dispatch. A provider submission receipt can precede the platform's final processing result.

Missed, paused, revoked, changed or ambiguous work is held for review. There is no automatic catch-up or resend. If the outcome is unknown, check the platform and receipt before creating a replacement schedule. Old timer records migrate with simulation mode.

API clients send the approved mode and fingerprint to `POST /api/content/schedule/{id}/timer`. The default mode is simulation. Use `GET /api/content/timers` and the schedule's `/receipt` for status. `DELETE` cancels an unclaimed timer.
