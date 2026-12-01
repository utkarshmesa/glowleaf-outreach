-- Glowleaf outreach schema. Idempotent: safe to run again.
create table if not exists runs (
  id text primary key,
  created_at timestamptz not null default now(),
  status text not null default 'running',     -- running | complete
  fast boolean not null default false,
  summary_text text
);

create table if not exists invites (
  run_id text not null references runs(id),
  invite_id text not null,
  position int not null,
  reply_token text not null unique,
  invitation jsonb not null,
  creator jsonb not null,
  state jsonb not null,
  seq int not null default 0,
  status text not null default 'OPEN',
  final_fee int,
  primary key (run_id, invite_id)
);

create table if not exists messages (
  id bigserial primary key,
  run_id text not null,
  invite_id text,
  direction text not null,                    -- out | in
  kind text not null,                         -- offer, reminder, escalation, summary, reply, label, error ...
  to_addr text,
  from_addr text,
  subject text,
  body text,
  meta jsonb,
  delivered boolean,
  external_id text unique,                    -- Resend email_id for inbound; dedupes webhook retries
  created_at timestamptz not null default now()
);

create index if not exists messages_run on messages(run_id, created_at);
create index if not exists invites_subject_lookup on invites(invite_id, lower(creator->>'email'));
