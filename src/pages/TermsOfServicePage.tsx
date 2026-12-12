import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

export function TermsOfServicePage() {
  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-900 flex flex-col font-sans">
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 py-4 px-6 md:px-12 flex items-center justify-between sticky top-0 z-10">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-[#7C6AF2] rounded-lg flex items-center justify-center text-white font-bold">
            <ShieldCheck size={20} />
          </div>
          <span className="text-xl font-bold text-slate-900 dark:text-white">Mediaflow Pro</span>
        </div>
        <Link to="/" className="touch-hit text-sm font-semibold text-slate-600 hover:text-[#7C6AF2] dark:text-slate-400 dark:hover:text-[#7C6AF2] transition-colors">
          Back to Home
        </Link>
      </header>

      <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-12 md:py-20">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#EAECEF] dark:border-slate-800 p-8 md:p-12 prose dark:prose-invert max-w-none">
          <h1 className="text-[26px] sm:text-[32px] font-bold tracking-[-0.02em] text-[#14151A] dark:text-white mb-3">Terms of Service</h1>
          <p className="text-[#666D7C] text-[13px] font-medium mb-10">Last updated: {new Date().toLocaleDateString()}</p>
          
          <div className="space-y-8 text-slate-700 dark:text-slate-300 leading-relaxed">
            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">1. Acceptance of Terms</h2>
              <p>
                By accessing or using Mediaflow Pro ("the Service"), you agree to be bound by these Terms of Service. If you disagree with any part of the terms, you may not access the Service.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">2. Description of Service</h2>
              <p>
                Mediaflow Pro is a comprehensive project management, content planning, and social media monitoring platform designed for creative teams and agencies. The Service includes task tracking, AI-assisted planning, analytics, and collaboration tools.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">3. User Accounts</h2>
              <ul className="list-disc pl-6 space-y-2 mt-2">
                <li>You must provide accurate and complete information when creating an account.</li>
                <li>You are responsible for maintaining the security of your account and password.</li>
                <li>You are responsible for all activities that occur under your account.</li>
                <li>You must notify us immediately of any unauthorized use of your account.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">4. Intellectual Property</h2>
              <p>
                The Service and its original content, features, and functionality are owned by Mediaflow Pro and are protected by international copyright, trademark, patent, trade secret, and other intellectual property or proprietary rights laws.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">5. Data Privacy and Security</h2>
              <p>
                Your privacy is important to us. We implement industry-standard security measures to protect your data. By using the Service, you consent to the collection and use of information as detailed in our Privacy Policy.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">6. Acceptable Use</h2>
              <p>You agree not to use the Service to:</p>
              <ul className="list-disc pl-6 space-y-2 mt-2">
                <li>Violate any local, state, national, or international law.</li>
                <li>Infringe upon the rights of others or transmit harmful, offensive, or illegal content.</li>
                <li>Interfere with or disrupt the integrity or performance of the Service.</li>
                <li>Attempt to gain unauthorized access to the Service or its related systems.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">7. Modifications to Service</h2>
              <p>
                We reserve the right to modify or discontinue, temporarily or permanently, the Service (or any part thereof) with or without notice. We shall not be liable to you or any third party for any modification, suspension, or discontinuance of the Service.
              </p>
            </section>
          </div>
        </div>
      </main>

      <footer className="bg-slate-900 text-slate-400 py-8 text-center text-sm border-t border-slate-800">
        <p>&copy; {new Date().getFullYear()} Mediaflow Pro. All rights reserved.</p>
      </footer>
    </div>
  );
}
