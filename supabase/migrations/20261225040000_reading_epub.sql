begin;
-- Preserve the owner/id path rule for both file types, including all existing PDFs.
do $$ declare constraint_name text; begin
 for constraint_name in select conname from pg_constraint
 where conrelid='public.lambert_books'::regclass and contype='c'
 and pg_get_constraintdef(oid) like '%object_path%'
 loop execute format('alter table public.lambert_books drop constraint %I',constraint_name); end loop;
end $$;
alter table public.lambert_books add constraint lambert_books_object_path_format
 check(object_path in (user_id::text || '/' || id::text || '.pdf',user_id::text || '/' || id::text || '.epub'));
update storage.buckets set allowed_mime_types=array['application/pdf','application/epub+zip'] where id='lambert-books';
commit;
