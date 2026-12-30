-- Pieces of a large file on their way in. Some hosts limit the size of one request,
-- so the browser sends such files in parts. They are removed once the file is put together.
create table upload_part (
  org_id uuid not null references organization (id) on delete cascade,
  user_id text not null references "user" (id) on delete cascade,
  upload_id uuid not null,
  part int not null check (part between 0 and 9),
  bytes bytea not null,
  created_at timestamptz not null default now(),
  primary key (org_id, user_id, upload_id, part)
);
alter table upload_part enable row level security;
alter table upload_part force row level security;
create policy own on upload_part using (org_id = ctx_org() and user_id = ctx_user());
