-- Applications reached through their own MCP server, see lib/apps.ts.
alter table connection drop constraint connection_provider_check;
alter table connection add constraint connection_provider_check
  check (provider in ('google-drive', 'clickup', 'monday', 'asana', 'notion', 'linear'));

-- How each application knows MAESTRO itself. It belongs to no company and opens nothing alone.
create table app_client (
  provider text not null,
  return_url text not null,
  secret text not null, -- encrypted, see lib/secrets.ts
  created_at timestamptz not null default now(),
  primary key (provider, return_url)
);
