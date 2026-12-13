-- One shared signing identity for all instances of the forum.
CREATE TABLE "ForumPushIdentity" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "public_key" TEXT NOT NULL,
  "encrypted_private_key" TEXT NOT NULL
);
