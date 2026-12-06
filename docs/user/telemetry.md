# Product usage data and diagnostics

> **Catgirl Code** is a fork of T3 Code and sends none of what this page describes unless you turn
> it on. Product usage events have no built-in destination and never go to `ingest.t3.codes`: they
> go only to an address you enter, see
> [Usage analytics in Catgirl Code](#usage-analytics-in-catgirl-code). The one thing that can reach
> `ingest.t3.codes` is an [agent feedback](#agent-feedback) report you choose to send to the T3 Code
> team. Relay connection traces stay
> off until you set `T3CODE_TELEMETRY_ENABLED=true` in the server's environment. The mobile app's
> crash reports and connection traces stay off until you turn them on in
> **Settings > About > Diagnostics**. The rest of this page describes what each one sends once it
> is on.

T3 Code sends lightweight product usage events and relay connection traces to keep the app reliable and fast. Prompts, responses, file contents, and credentials are never included (unless you explicitly approve an [agent feedback](#agent-feedback) card with conversation text attached).

## Product usage events

The server sends usage events to `ingest.t3.codes` under a hashed random install ID (plus a hashed T3 Connect account ID when signed in, and random client device IDs). Events contain provider, catalog model name (non-catalog models report as custom), reasoning effort, permission mode, turn/request outcome, duration, release channel, and token counts.

## Disable telemetry

- **Server / CLI**: Set `T3CODE_TELEMETRY_ENABLED=false` or `DO_NOT_TRACK=1` before starting (`DO_NOT_TRACK=1` takes precedence). CI environments (`CI`, `GITHUB_ACTIONS`, `GITLAB_CI`, `JENKINS_URL`) disable telemetry by default unless `T3CODE_TELEMETRY_ENABLED=true`.
- **Desktop app**: Export `T3CODE_TELEMETRY_ENABLED=false` or `DO_NOT_TRACK=1` in your shell profile (macOS/Linux) or user environment variables (Windows) and restart.
- **Managed policy**: Administrators can set `"telemetry": false` in [managed policy](./managed-policy.md#other-capabilities) for servers and desktop apps.
- **Mobile app**: Toggle **Send crash reports** and **Send connection traces** separately in **Settings → About T3 Code → Diagnostics**.

## Relay connection diagnostics

T3 Connect sends connection timings, request paths, environment/thread IDs, and error types (no addresses, logs, or stack frames) to Axiom. Disabled by the server telemetry opt-outs above or by `T3CODE_OTEL_SDK_DISABLED` / `OTEL_SDK_DISABLED`.

## Agent feedback

> **Catgirl Code:** in **Settings > Labs > Agent feedback** you choose who gets reports: **Off**
> (the default), the **T3 Code team**, or **Catgirl Code**. Reports for the T3 Code team are sent
> exactly as this section describes, to `ingest.t3.codes`. T3 Code's makers did not make Catgirl
> Code, so keep those reports to T3 Code itself. This server never sends a report for Catgirl Code:
> when you approve one, the card opens a new issue on
> [Catgirl Code's GitHub](https://github.com/cutesuscat/catgirl-code/issues) with the report filled
> in, and nothing leaves your machine until you submit it there. Such issues are public and show
> your GitHub name. Catgirl Code takes only reports you ask for, so **Automatic** and
> `t3 feedback` work only with the T3 Code team. An open card always names who would get the
> report, and **Send** goes only there.

Optional tool for agents to report T3 Code bugs or missing capabilities. Configure in **Settings → Labs → Agent feedback**:

- **Off** (default): Feedback tools and `t3 feedback` are disabled.
- **When I ask**: Agents submit a report only when you ask, shown as an interactive approval card before anything leaves your machine.
- **Automatic**: Also sends minimal automated reports (problem kind + tool/command name only—no text or conversation) when an agent hits a T3 tool failure; enables `t3 feedback` CLI reporting (up to 10/hour).

Approval cards show exact payloads (expected/actual/workaround, turn outline with no text, and optional **Include the conversation** up to 16 KB). File paths, usernames, hostnames, git remotes, and secret-like strings are scrubbed before saving, and reports use one-off random IDs. Inspect local reports with `t3 feedback list [--json]`.

## Agent activity for mobile notifications

**Settings → Sharing & access → Publish agent activity** sends project/thread titles, model names, and turn status to the T3 Connect relay for [mobile notifications and live activities](./mobile-notifications.md). This is independent of telemetry—turn it off directly on the host if you don't want it.

## Export diagnostics to your own OpenTelemetry receiver

Open **Settings → Maintenance → Diagnostics** (per environment) and enter OTLP HTTP endpoints (e.g. `http://localhost:4318/v1/traces`), save, and restart the server. Use **Test** to verify connectivity.

`T3CODE_OTLP_*_URL` and standard `OTEL_EXPORTER_OTLP_*` env vars override saved settings (use `T3CODE_OTLP_HEADERS` / `T3CODE_OTLP_PROTOCOL=http/protobuf` or the standard `OTEL_EXPORTER_OTLP_*` equivalents for auth and protobuf). Saved endpoints are sent without headers (neither `T3CODE_OTLP_HEADERS` nor `OTEL_EXPORTER_OTLP_*HEADERS`). For a collector that needs auth headers, set its endpoint with `T3CODE_OTLP_*_URL` plus `T3CODE_OTLP_HEADERS`, or with `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT` plus the matching `OTEL_EXPORTER_OTLP_[<SIGNAL>_]HEADERS`.

## Usage analytics in Catgirl Code

A Catgirl Code server has nowhere to send product usage events until you give it an address. Open
**Settings > Maintenance > Diagnostics**, select an environment, and under **Usage analytics** enter
the address of a PostHog-compatible service (PostHog's own, such as `https://eu.i.posthog.com`, or
one you host) and its project key. Save, then restart that environment's server. Events are posted
to `<address>/batch/`.

Entering both is the opt-in; there is no second switch. With either field empty, nothing is sent or
queued, whatever `T3CODE_TELEMETRY_ENABLED` says. Everything above that turns product events off
still does: `T3CODE_TELEMETRY_ENABLED=false`, `DO_NOT_TRACK=1`, a managed policy, and a CI runner
that did not ask.

`T3CODE_TELEMETRY_HOST` and `T3CODE_TELEMETRY_KEY` (or the older `T3CODE_POSTHOG_HOST` and
`T3CODE_POSTHOG_KEY`) override the saved address and key. A field they set
shows **Set by environment**, and the section shows **Sending to** with the host name while events
go out. The Welcome page and **Settings > About** then name that host rather than T3 Code.

A machine that runs an official T3 Code server does not have this setting. The section says so, and
that server follows the rules in the rest of this page.
