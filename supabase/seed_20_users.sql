-- ====================================================================
-- MEDIAFLOW PRO: SEED 20 REAL TEAM MEMBERS
-- ====================================================================
-- Run this in your Supabase SQL Editor.
-- This script will:
-- 1. Locate your active workspace.
-- 2. Create 20 realistic team users with passwords set to 'MediaFlow2026!'
-- 3. Populate their profiles with professional job titles & departments.
-- 4. Associate them with your workspace.
-- ====================================================================

DO $$
DECLARE
  v_workspace_id uuid;
  v_uid uuid;
BEGIN
  -- 1. Identify target workspace (using the first available workspace)
  SELECT id INTO v_workspace_id FROM public.workspaces LIMIT 1;
  IF v_workspace_id IS NULL THEN
    -- Fallback to creating a workspace if none exists yet
    INSERT INTO public.workspaces (name, slug)
    VALUES ('MediaFlow Pro Studio', 'mediaflow-pro-studio-' || extract(epoch from now())::int)
    RETURNING id INTO v_workspace_id;
  END IF;

  -- 2. Seed Team Members

  -- Aditya Pratama (Creative Director)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'aditya.pratama@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'aditya.pratama@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Aditya Pratama", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Aditya"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'admin', job_title = 'Creative Director', department = 'Creative' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'admin', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Sarah Wijaya (Lead Editor)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'sarah.wijaya@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'sarah.wijaya@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Sarah Wijaya", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Sarah"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'editor', job_title = 'Lead Editor', department = 'Editorial' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'editor', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Budi Santoso (Senior UI/UX Designer)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'budi.santoso@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'budi.santoso@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Budi Santoso", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Budi"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'designer', job_title = 'Senior UI/UX Designer', department = 'Creative' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'designer', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Dewi Lestari (Senior Copywriter)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'dewi.lestari@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'dewi.lestari@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Dewi Lestari", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Dewi"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'writer', job_title = 'Senior Copywriter', department = 'Editorial' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'writer', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Rian Hidayat (Motion Graphic Designer)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'rian.hidayat@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'rian.hidayat@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Rian Hidayat", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Rian"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'designer', job_title = 'Motion Graphic Designer', department = 'Video Production' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'designer', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Siti Aminah (Content Quality Analyst)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'siti.aminah@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'siti.aminah@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Siti Aminah", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Siti"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'reviewer', job_title = 'Content Quality Analyst', department = 'Quality Assurance' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'reviewer', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Ferry Setiawan (Video Editor)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'ferry.setiawan@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'ferry.setiawan@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Ferry Setiawan", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Ferry"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'editor', job_title = 'Video Editor', department = 'Video Production' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'editor', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Indah Permata (Social Media Manager)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'indah.permata@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'indah.permata@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Indah Permata", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Indah"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'member', job_title = 'Social Media Manager', department = 'Marketing' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'member', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Denny Siregar (SEO Specialist)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'denny.siregar@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'denny.siregar@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Denny Siregar", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Denny"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'member', job_title = 'SEO Specialist', department = 'Marketing' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'member', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Aulia Rahman (Graphic Designer)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'aulia.rahman@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'aulia.rahman@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Aulia Rahman", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Aulia"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'designer', job_title = 'Graphic Designer', department = 'Creative' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'designer', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Riza Nugraha (Assistant Editor)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'riza.nugraha@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'riza.nugraha@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Riza Nugraha", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Riza"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'editor', job_title = 'Assistant Editor', department = 'Editorial' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'editor', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Nadia Utami (Content Writer)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'nadia.utami@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'nadia.utami@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Nadia Utami", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Nadia"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'writer', job_title = 'Content Writer', department = 'Editorial' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'writer', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Hendra Wijaya (3D Artist)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'hendra.wijaya@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'hendra.wijaya@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Hendra Wijaya", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Hendra"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'designer', job_title = '3D Artist', department = 'Creative' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'designer', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Yulia Fitri (Editorial Reviewer)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'yulia.fitri@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'yulia.fitri@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Yulia Fitri", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Yulia"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'reviewer', job_title = 'Editorial Reviewer', department = 'Editorial' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'reviewer', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Eko Prasetyo (Campaign Manager)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'eko.prasetyo@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'eko.prasetyo@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Eko Prasetyo", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Eko"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'member', job_title = 'Campaign Manager', department = 'Marketing' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'member', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Diana Putri (Public Relations Specialist)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'diana.putri@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'diana.putri@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Diana Putri", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Diana"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'member', job_title = 'Public Relations Specialist', department = 'Marketing' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'member', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Taufik Hidayat (Video Producer)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'taufik.hidayat@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'taufik.hidayat@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Taufik Hidayat", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Taufik"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'editor', job_title = 'Video Producer', department = 'Video Production' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'editor', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Lina Marlina (Media Planner)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'lina.marlina@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'lina.marlina@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Lina Marlina", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Lina"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'member', job_title = 'Media Planner', department = 'Marketing' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'member', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Rudi Hermawan (Illustrator)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'rudi.hermawan@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'rudi.hermawan@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Rudi Hermawan", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Rudi"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'designer', job_title = 'Illustrator', department = 'Creative' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'designer', 'active') ON CONFLICT DO NOTHING;
  END IF;

  -- Kartika Sari (Brand Coordinator)
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'kartika.sari@mediaflow.pro') THEN
    v_uid := gen_random_uuid();
    INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
    VALUES (v_uid, 'kartika.sari@mediaflow.pro', crypt('MediaFlow2026!', gen_salt('bf')), now(), '{"provider": "email", "providers": ["email"]}'::jsonb, '{"full_name": "Kartika Sari", "avatar_url": "https://api.dicebear.com/7.x/avataaars/svg?seed=Kartika"}'::jsonb, 'authenticated', 'authenticated');
    UPDATE public.profiles SET role = 'reviewer', job_title = 'Brand Coordinator', department = 'Marketing' WHERE id = v_uid;
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status) VALUES (v_workspace_id, v_uid, 'reviewer', 'active') ON CONFLICT DO NOTHING;
  END IF;

END $$;
