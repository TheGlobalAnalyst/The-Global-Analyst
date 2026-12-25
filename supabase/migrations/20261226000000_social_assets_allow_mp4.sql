-- The morning video (MP4) for LinkedIn, X and Bluesky goes through the same private bucket.
update storage.buckets set allowed_mime_types = array['application/pdf','image/png','video/mp4'] where id = 'social-assets';
