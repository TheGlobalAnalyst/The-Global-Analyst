-- Feed cards for X and Bluesky (PNG) go through the same private bucket as the carousel PDF.
update storage.buckets set allowed_mime_types = array['application/pdf','image/png'] where id = 'social-assets';
