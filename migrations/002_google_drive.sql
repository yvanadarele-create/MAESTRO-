-- Documents can now come from an outside application. "source_version" tells whether the original
-- has changed, and "source_error" why the copy here could not be brought up to date.
alter table document drop constraint document_origin_check;
alter table document
  add constraint document_origin_check check (origin in ('upload', 'maestro', 'drive')),
  add source_id text,
  add source_version text,
  add source_error text,
  add checked_at timestamptz;
create unique index on document (org_id, uploaded_by, source_id) where source_id is not null;

-- One person's link to one outside application. It ends when they leave the company.
create table connection (
  org_id uuid not null,
  user_id text not null,
  provider text not null check (provider in ('google-drive')),
  account text not null,
  secret text not null, -- encrypted, see lib/secrets.ts
  broken boolean not null default false,
  connected_at timestamptz not null default now(),
  checked_at timestamptz not null default now(),
  primary key (org_id, user_id, provider),
  foreign key (org_id, user_id) references membership (org_id, user_id) on delete cascade
);
alter table connection enable row level security;
alter table connection force row level security;
-- Not even the company's owner can see or use a colleague's connection.
create policy own on connection using (org_id = ctx_org() and user_id = ctx_user());
