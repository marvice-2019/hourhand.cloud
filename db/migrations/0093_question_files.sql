-- B32: files with a question (like Topmate's Priority DM attachments). The guest can attach up to 3 files to their question
-- and the host up to 3 to their answer, plus one https link (a Loom video or a voice note). Files are kept in the database,
-- like product files. Additive only; numbered after 0091 (#104) and 0092 (cohorts, #106).
alter table questions add column answer_link text check (answer_link is null or (answer_link ~ '^https://' and length(answer_link) <= 500));

create table question_files (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references questions(id) on delete cascade,
  host_id uuid not null references users(id) on delete cascade,
  side text not null check (side in ('guest', 'host')),
  filename text not null check (length(filename) between 1 and 200),
  mime text not null,
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5242880),
  data bytea not null,
  sha256 text not null,
  created_at timestamptz not null default now()
);
create index question_files_question_idx on question_files (question_id, side, created_at);
create index question_files_host_idx on question_files (host_id);
