# Incident playbook

The deployment owner triages data loss, compromise or a full outage as SEV1, a broken core feature as SEV2, limited degradation as SEV3 and small defects as SEV4. Record UTC time, version and scope. Stop accepting new sessions on an affected endpoint and revoke active grants if exposed. Preserve only redacted evidence. Isolate that service, restore its last known-good version or disable the affected module, and verify a fresh local session, read-only denial and readiness.

Record impact, confirmed cause or remaining uncertainty, corrective commit and a regression check. Notify affected users through an approved private channel where required. Do not rotate unrelated credentials or restart unrelated services. No production incident or live response system is claimed here.
