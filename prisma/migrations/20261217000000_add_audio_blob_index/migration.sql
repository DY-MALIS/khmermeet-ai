CREATE TABLE IF NOT EXISTS "AudioBlobIndex" (
    "hash" TEXT NOT NULL,
    "audioUrl" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AudioBlobIndex_pkey" PRIMARY KEY ("hash")
);
