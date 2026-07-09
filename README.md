# MediaFlow Pro 🚀

MediaFlow Pro is a powerful, static self-hosted web application for media team management. It utilizes **Supabase** as the backend database, authentication provider, and edge function host. 

This document serves as the **Ultimate Guide** to installing, configuring, and maintaining your MediaFlow Pro instance.

---

## 📑 Table of Contents
1. [Architecture Overview](#1-architecture-overview)
2. [Prerequisites](#2-prerequisites)
3. [Step-by-Step Installation](#3-step-by-step-installation)
4. [Supabase Schema & Migration](#4-supabase-schema--migration)
5. [Advanced: Custom SMTP via Edge Functions](#5-advanced-custom-smtp-via-edge-functions)
6. [Security Hardening](#6-security-hardening)

---

## 1. Architecture Overview
MediaFlow Pro is built as a **Static Single Page Application (SPA)** using React and Vite. It does **not** require a Node.js server to run in production. All backend logic, data storage, and authentication are entirely managed by your own Supabase instance.

### Key Features:
- **Campaign Management:** Organize tasks around content campaigns.
- **AI Content Assistant:** Powered by Google Gemini API to auto-generate tasks and campaign plans.
- **Role-based Access Control (RBAC):** Granular permissions via Supabase Row Level Security (RLS).
- **Secure Email Notifications:** Delivered via Supabase Edge Functions.

---

## 2. Prerequisites
Before installing, ensure you have:
1. A web server (Apache, Nginx, cPanel, Vercel, Netlify, etc.)
2. A free or paid account on [Supabase](https://supabase.com)
3. Node.js and NPM installed on your local computer (Only required if you plan to deploy the Custom SMTP Edge Function).

---

## 3. Step-by-Step Installation

### Step 3.1: Deploy the Frontend
1. Unzip the `mediaflow-pro-deploy.tar.gz` (or upload the `/dist` folder if building from source).
2. Upload the contents to your web server's public directory (e.g., `public_html` in cPanel).
   > **IMPORTANT:** Make sure the hidden `.htaccess` file is uploaded if using Apache/cPanel! It is strictly required for routing and security headers.
3. Open your domain (e.g., `https://your-domain.com`) in your web browser. You will be automatically redirected to the **Install Wizard**.

### Step 3.2: Create the Supabase Backend
1. Go to [supabase.com](https://supabase.com) and create a **New Project**.
2. Wait 1-2 minutes for the database to finish provisioning.
3. In the Mediaflow Setup Wizard (Step 3), click **"Copy Full SQL"**.
4. Go to your Supabase Dashboard -> **SQL Editor** -> **New Query**.
5. Paste the copied SQL and click **Run**. Wait for the success message.
6. Return to the Setup Wizard and click **"SQL Executed"**.

### Step 3.3: Connect the App
1. Enter your desired **Workspace Name** in the wizard.
2. Go to your Supabase Project Settings -> **API**.
3. Copy the **Project URL** and **Project API Key (anon / public)** and paste them into the wizard.
4. Click **Connect & Validate**.

### Step 3.4: Finalize Setup
1. Fill out the **Create Admin Account** form in the wizard. This is your master account.
2. Click **Download runtime-config.json**.
3. Upload this `runtime-config.json` file to your web server into the `/config/` directory:
   `[your-domain-root]/config/runtime-config.json`
   *(This step locks the setup wizard and permanently enables the application).*
4. Go back to the wizard, click **Login to Dashboard**, and log in!

---

## 4. Supabase Schema & Migration
The MediaFlow Pro database is highly tailored for media production:
- **`campaigns`**: Replaces generic projects. Tracks campaigns with fields like `campaign_type`.
- **`content_tasks`**: Specific to content creation (`channel`, `content_type`, `approval_status`, etc.).
- **`media_assets`**: Unified asset library connected to Supabase Storage buckets.

### Row Level Security (RLS)
All tables have strict RLS enabled to secure data by workspace:
- Helper functions like `is_workspace_member()` prevent data leakage.
- A user can only access records pointing to a `workspace_id` they belong to.
- Only 'owner' or 'admin' roles can perform destructive actions.

*(Note: If migrating from older "TaskFlow" versions, the SQL setup automatically generates database views to maintain backward compatibility while you transition).*

---

## 5. Advanced: Custom SMTP via Edge Functions

By default, MediaFlow Pro handles core auth emails (like forgot password) via Supabase Auth settings. 

However, to use **In-App Notifications** (like *New Task Assigned*), you must deploy the Email Edge Function to act as a secure SMTP relay (since browsers cannot securely send SMTP directly).

1. Open your terminal in the project's source code root.
2. Login to Supabase CLI:
   ```bash
   npx supabase login
   ```
3. Link your project (Find your `<REFERENCE_ID>` in the Supabase URL):
   ```bash
   npx supabase link --project-ref <REFERENCE_ID>
   ```
4. Deploy the function:
   ```bash
   npx supabase functions deploy send-email
   ```
5. You can now configure your Custom SMTP credentials from the MediaFlow Pro **Settings** page in the app.

---

## 6. Security Hardening

For production environments, please read the included [SECURITY-HARDENING.md](./SECURITY-HARDENING.md) file. It contains critical instructions on configuring DNS (SPF, DKIM, DMARC), TLS settings, and cipher suites to ensure your application is secure and your emails do not land in spam.
