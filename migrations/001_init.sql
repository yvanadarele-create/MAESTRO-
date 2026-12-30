-- Sign-in tables, in the shape Better Auth expects.
create table "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" boolean not null, "image" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);
create table "session" ("id" text not null primary key, "expiresAt" timestamptz not null, "token" text not null unique, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);
create table "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null);
create table "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);
create index "session_userId_idx" on "session" ("userId");
create index "account_userId_idx" on "account" ("userId");
create index "verification_identifier_idx" on "verification" ("identifier");

-- Tables that belong to no company.
create table early_access (
  email text primary key,
  name text not null,
  company text not null,
  need text not null default '',
  created_at timestamptz not null default now()
);
create table rate_limit (
  key text primary key,
  window_start timestamptz not null,
  count int not null
);

-- Who is asking. Every company query runs in a transaction that sets these.
create function ctx_org() returns uuid language sql stable as
  $$ select nullif(current_setting('app.org_id', true), '')::uuid $$;
create function ctx_user() returns text language sql stable as
  $$ select nullif(current_setting('app.user_id', true), '') $$;
create function ctx_is_admin() returns boolean language sql stable as
  $$ select coalesce(current_setting('app.role', true), '') in ('owner', 'admin') $$;

create table organization (
  id uuid primary key,
  name text not null,
  industry text not null default '',
  about text not null default '',
  created_at timestamptz not null default now()
);

-- One company per account keeps the product simple; the unique key can be relaxed later.
create table membership (
  org_id uuid not null references organization on delete cascade,
  user_id text not null unique references "user"("id") on delete cascade,
  role text not null check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

create table invitation (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organization on delete cascade,
  email text not null,
  role text not null check (role in ('admin', 'member')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (org_id, email)
);

create table document (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organization on delete cascade,
  name text not null,
  mime text not null,
  size int not null,
  status text not null default 'processing' check (status in ('processing', 'ready', 'failed')),
  error text,
  visibility text not null check (visibility in ('company', 'admins', 'private')),
  origin text not null default 'upload' check (origin in ('upload', 'maestro')),
  uploaded_by text references "user"("id") on delete set null,
  created_at timestamptz not null default now(),
  unique (org_id, id)
);
create index on document (org_id, created_at desc);

create table document_file (
  document_id uuid primary key,
  org_id uuid not null,
  bytes bytea not null,
  foreign key (org_id, document_id) references document (org_id, id) on delete cascade
);

create table chunk (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  document_id uuid not null,
  ordinal int not null,
  title text not null,
  label text not null,
  content text not null,
  search tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, title), 'B') ||
    setweight(to_tsvector('english'::regconfig, content), 'A')
  ) stored,
  foreign key (org_id, document_id) references document (org_id, id) on delete cascade,
  unique (document_id, ordinal)
);
create index on chunk using gin (search);
create index on chunk (org_id);

create table conversation (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organization on delete cascade,
  user_id text not null references "user"("id") on delete cascade,
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, id)
);
create index on conversation (org_id, user_id, updated_at desc);

create table message (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  conversation_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  sources jsonb not null default '[]',
  files jsonb not null default '[]',
  steps jsonb not null default '[]',
  created_at timestamptz not null default now(),
  foreign key (org_id, conversation_id) references conversation (org_id, id) on delete cascade
);
create index on message (conversation_id, id);

create table activity (
  id bigint generated always as identity primary key,
  org_id uuid not null references organization on delete cascade,
  user_id text references "user"("id") on delete set null,
  by_maestro boolean not null default false,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index on activity (org_id, id desc);

create table usage_day (
  org_id uuid not null references organization on delete cascade,
  day date not null,
  messages int not null,
  primary key (org_id, day)
);

-- Row-level security. "force" applies it to the table owner too, which is the
-- role the application connects as. A superuser would still bypass it, so the
-- application refuses to start as one (lib/db.ts).
do $$
declare t text;
begin
  foreach t in array array['organization','membership','invitation','document','document_file',
    'chunk','conversation','message','activity','usage_day'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
  end loop;
end $$;

create policy org on organization using (id = ctx_org());
create policy org on membership using (org_id = ctx_org());
-- Finding your own membership happens before the company is known.
create policy self on membership for select using (user_id = ctx_user());
create policy org on invitation using (org_id = ctx_org() and ctx_is_admin());
-- Holding the secret link is what lets someone read or use an invitation.
create policy by_token on invitation using
  (token_hash = nullif(current_setting('app.invite_hash', true), ''));
create policy usage on usage_day using (org_id = ctx_org());

create policy visible on document using (
  org_id = ctx_org() and (
    visibility = 'company'
    or (visibility = 'admins' and ctx_is_admin())
    or (visibility = 'private' and uploaded_by = ctx_user())
  )
);
-- These subqueries are themselves filtered by the policy on document.
create policy visible on document_file using
  (org_id = ctx_org() and exists (select 1 from document d where d.id = document_id));
create policy visible on chunk using
  (org_id = ctx_org() and exists (select 1 from document d where d.id = document_id));

create policy own on conversation using (org_id = ctx_org() and user_id = ctx_user());
create policy own on message using
  (org_id = ctx_org() and exists (select 1 from conversation c where c.id = conversation_id));

-- The log can be added to and read, never edited: there is no update or delete policy.
create policy read on activity for select using
  (org_id = ctx_org() and (ctx_is_admin() or user_id = ctx_user()));
create policy write on activity for insert with check
  (org_id = ctx_org() and user_id = ctx_user());
