# Upstream refresh: 28 November 2026

Source: yemrealtanay/iceberg-x-os main at 9798c9f5cf62deab6c439b509f3f65bc347a6801.
Integration target: umrtkyrk/iceberg-x-os forum-mvp.

Imports the new Iceberg X brand assets, mentor nudge drafts, mission room team header and phone layout, group/browser back navigation, dark-mode message layout, the admin operation to create rooms for active missions, and the scoring wall-clock/test correction.

Upstream now contains this fork's forum through 4460a42. This merge retains that history and all private-room, poll, visibility, likes, file and mission-room features. Upstream's removal of fork-only process files is intentionally not applied here: AGENTS.md, the fork README, workflows, design archive, task/demo/reference documents, and the local room demo script/command are preserved. New brand assets replace the old application assets as upstream intended. No dependencies or SQL migrations are added by this refresh.

Validation: backend/frontend production builds, general backend tests, forum backend/frontend tests, nudge draft tests, frontend forum typecheck and forum-disabled checks. Real PostgreSQL integration and guarded empty/legacy migration suites use disposable localhost schemas. No production database operation or deployment is part of this work.

This is a synchronization change, not a resolution of the previously noted GROUP-post membership freshness concern or the documented mission-room archival/deletion lifecycle limitations.
