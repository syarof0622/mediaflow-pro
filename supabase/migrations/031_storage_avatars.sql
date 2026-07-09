-- Enable storage if not already enabled
-- Note: 'storage' schema is typically managed by Supabase natively, 
-- but we ensure the bucket exists and set up RLS.

INSERT INTO storage.buckets (id, name, public) 
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- Policy to allow public access to avatars
CREATE POLICY "Avatar images are publicly accessible." 
ON storage.objects FOR SELECT 
USING ( bucket_id = 'avatars' );

-- Policy to allow authenticated users to upload their own avatar
CREATE POLICY "Users can upload their own avatar." 
ON storage.objects FOR INSERT 
WITH CHECK ( 
  bucket_id = 'avatars' AND 
  auth.role() = 'authenticated'
);

-- Policy to allow authenticated users to update their own avatar
CREATE POLICY "Users can update their own avatar." 
ON storage.objects FOR UPDATE 
USING ( 
  auth.role() = 'authenticated' AND 
  bucket_id = 'avatars' AND 
  auth.uid() = owner
)
WITH CHECK ( 
  bucket_id = 'avatars' AND 
  auth.role() = 'authenticated'
);

-- Policy to allow authenticated users to delete their own avatar
CREATE POLICY "Users can delete their own avatar." 
ON storage.objects FOR DELETE 
USING ( 
  auth.role() = 'authenticated' AND 
  bucket_id = 'avatars' AND 
  auth.uid() = owner
);
