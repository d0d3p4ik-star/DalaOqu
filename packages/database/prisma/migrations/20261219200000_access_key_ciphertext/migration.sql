-- Encrypted copy of the raw access key (viewable by the Super Admin).
ALTER TABLE "AccessKey" ADD COLUMN "keyCiphertext" TEXT;
