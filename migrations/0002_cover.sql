-- Profil kapağı: küçültülmüş resmin data URL'i ya da listeden seçilen sahnenin adresi.
create table "user_cover" (
  "user_id" text not null primary key references "user" ("id") on delete cascade,
  "image" text not null,
  "updated_at" integer not null
);
