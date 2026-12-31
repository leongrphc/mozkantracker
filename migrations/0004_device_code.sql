-- Uygulamadan kodla giriş (Better Auth device-authorization). Kayıt birkaç dakika
-- yaşar: onaylanınca ya da süresi dolunca silinir.
create table "deviceCode" ("id" text not null primary key, "deviceCode" text not null unique, "userCode" text not null unique, "userId" text, "expiresAt" date not null, "status" text not null, "lastPolledAt" date, "pollingInterval" integer, "clientId" text, "scope" text);
create index "deviceCode_expiresAt_idx" on "deviceCode" ("expiresAt");
