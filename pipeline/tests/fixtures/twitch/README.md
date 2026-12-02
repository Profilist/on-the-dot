Hand-built Helix responses in the documented shapes (no credentials were
available to record real ones). Re-record with real credentials:

    python -m pipeline build twitch-followers --dry-run --record cassette.json

Cassettes never store request headers or POST bodies, so tokens stay out.
