import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || '';

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing Supabase environment variables. Make sure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function main() {
  const email = 'syarof0622@gmail.com';
  const password = 'Duniakuaja123';

  console.log(`Setting up super admin for ${email}...`);
  
  // 1. First, try to sign in
  console.log("Trying to sign in...");
  let userId;
  const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (signInError) {
    console.log("Sign in failed:", signInError.message);
    if (signInError.message.includes("Invalid login credentials") || signInError.message.includes("Email not confirmed")) {
      console.log("Trying to sign up instead...");
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: 'Syarof (Super Admin)'
          }
        }
      });
      if (authError) {
        console.error("Sign up failed:", authError.message);
        process.exit(1);
      }
      userId = authData?.user?.id;
      console.log("User successfully created! Note: if email confirmation is enabled, you might need to confirm your email.");
    } else {
        process.exit(1);
    }
  } else {
    console.log("Logged in successfully!");
    userId = signInData.user.id;
  }

  // 2. Set profile role to super_admin
  if (userId) {
      console.log("Updating profile role to 'super_admin'...");
      const { error: updateError } = await supabase
          .from('profiles')
          .update({ role: 'super_admin' })
          .eq('id', userId);
      
      if (updateError) {
          console.error("Failed to update profile role. Ensure the table exists and RLS allows it:\n", updateError);
      } else {
          console.log(`Successfully elevated ${email} to super_admin!`);
      }
  }
}

main();
