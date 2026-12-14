# MVP user flows

1. Author. Pick a workspace, create a workflow, add a trigger, connect typed nodes and validate the graph. Save drafts with optimistic revision checks and surface conflicts with a reload path.
2. Test and publish. Start a draft test, inspect step outputs and retry evidence, fix issues, publish the validated revision and enable a webhook or schedule.
3. Monitor. Select a run, inspect its version and timeline, reconnect from the event cursor, and cancel when appropriate. Resolve unknown external outcomes before starting another run.
4. Manage access. Admin adds or revokes membership, creates a scoped credential, then checks the audit trail. The credential value is entered once.

On smaller screens provide a navigable node list and inspector beside or in place of canvas controls depending on available width. Both routes support all required editing actions.
