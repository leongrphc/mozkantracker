-- Profil resmi: tarayıcıda kare kırpılıp küçültülmüş resmin data URL'i.
create table "user_avatar" (
  "user_id" text not null primary key references "user" ("id") on delete cascade,
  "image" text not null,
  "updated_at" integer not null
);
