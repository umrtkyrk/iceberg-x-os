ALTER TABLE "ForumChatMember" ADD COLUMN "push_muted" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ForumPushSubscription" (
    "endpoint" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ForumPushSubscription_user_id_idx" ON "ForumPushSubscription"("user_id");

CREATE TABLE "ForumChatPushJob" (
    "message_id" TEXT NOT NULL PRIMARY KEY REFERENCES "ForumChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "available_at" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "ForumChatPushJob_available_at_idx" ON "ForumChatPushJob"("available_at");
CREATE INDEX "ForumChatPushJob_created_at_idx" ON "ForumChatPushJob"("created_at");
