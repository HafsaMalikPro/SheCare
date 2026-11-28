-- Education topics a member chooses to hide (fertility, pregnancy, postpartum). Existing members hide nothing.
ALTER TABLE "user_preferences" ADD COLUMN "hiddenContentTopics" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
