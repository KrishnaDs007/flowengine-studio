# Non-functional requirements

These are initial test targets for review, not measured production SLOs.

- Isolation. Cross-tenant object access and event subscription must fail consistently. Release tests include two tenants and revoked membership.
- Reliability. After API, worker or Redis restart, persisted accepted work reaches a terminal state or remains visibly retryable. Production recovery objectives and backup cadence need approval.
- Performance. Start with load-test targets of p95 under 500 ms for authenticated reads and under 2 seconds from event commit to connected UI at 20 active runs and 50 SSE clients. Record hardware, payload and provider stubs with results.
- Limits. Propose 100 nodes per graph, 256 KiB input/event payloads, 30-second node timeout by default and 10 concurrently executing steps per workspace. Confirm with load testing and allow separately bounded run duration for Delay.
- Accessibility. Meet WCAG 2.2 AA across themes and provide a keyboard path for editing and connecting nodes.
- Privacy. Establish log and payload retention, deletion and redaction before external beta. Keep telemetry free of credentials and unredacted provider payloads.
