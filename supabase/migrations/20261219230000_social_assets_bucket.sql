-- Private bucket for the daily LinkedIn carousel PDF. The run PUTs the file to a one-time
-- signed upload URL from tga_carousel_upload_url; tga-publish (service role) reads it and
-- uploads it to Buffer. No public access and no policies: only the service role can read.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social-assets', 'social-assets', false, 104857600, array['application/pdf'])
on conflict (id) do nothing;
