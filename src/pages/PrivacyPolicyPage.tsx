import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

export function PrivacyPolicyPage() {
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
          <h1 className="text-[26px] sm:text-[32px] font-bold tracking-[-0.02em] text-[#14151A] dark:text-white mb-3">Privacy Policy</h1>
          <p className="text-[#666D7C] text-[13px] font-medium mb-10">Last updated: {new Date().toLocaleDateString()}</p>
          
          <div className="space-y-8 text-slate-700 dark:text-slate-300 leading-relaxed">
            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">1. Information We Collect</h2>
              <p>
                When you use Mediaflow Pro, we may collect the following types of information:
              </p>
              <ul className="list-disc pl-6 space-y-2 mt-2">
                <li><strong>Account Information:</strong> Name, email address, password, and profile data when you register.</li>
                <li><strong>Usage Data:</strong> Information on how you interact with our application, including task creation, project management, and login times.</li>
                <li><strong>Connected Services:</strong> If you connect third-party platforms, we may collect API tokens and profile data to provide our services.</li>
                <li><strong>Device Information:</strong> IP address, browser type, operating system, and standard server logs.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">2. How We Use Your Information</h2>
              <p>We use the collected information for various purposes, including:</p>
              <ul className="list-disc pl-6 space-y-2 mt-2">
                <li>To provide, maintain, and improve Mediaflow Pro's features.</li>
                <li>To manage your account and authenticate your identity.</li>
                <li>To analyze and monitor usage patterns to enhance user experience.</li>
                <li>To generate analytics reports and insights for your connected social media accounts.</li>
                <li>To send important service updates, security alerts, and support messages.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">3. Data Storage and Security</h2>
              <p>
                We prioritize the security of your data. All sensitive information, including API keys and passwords, is encrypted both in transit and at rest using industry-standard protocols. We utilize robust cloud infrastructure to ensure high availability and prevent unauthorized access.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">4. Third-Party Integrations</h2>
              <p>
                Mediaflow Pro may integrate with third-party services to provide enhanced functionality. Our use of information received from these APIs adheres strictly to their respective developer policies and terms of use. We do not sell your personal data to third parties.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">5. Data Retention</h2>
              <p>
                We retain your personal information only for as long as necessary to fulfill the purposes outlined in this Privacy Policy. When you delete your workspace or account, your associated project data and connected credentials will be securely wiped from our primary servers.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">6. Data Deletion Request</h2>
              <p>
                If you want to delete your data associated with Mediaflow Pro, you can do so by deleting your Workspace in the Workspace Admin panel, which instantly wipes all associated data and credentials from our servers. You may also contact us directly to request full data deletion.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">7. Your Rights</h2>
              <p>Depending on your location, you may have the right to:</p>
              <ul className="list-disc pl-6 space-y-2 mt-2">
                <li>Access, update, or request deletion of your personal data.</li>
                <li>Object to or restrict our processing of your information.</li>
                <li>Request a copy of the data we hold about you.</li>
              </ul>
              <p className="mt-2">If you wish to exercise any of these rights, please contact our support team.</p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-3">8. Changes to This Policy</h2>
              <p>
                We may update our Privacy Policy from time to time. We will notify you of any significant changes by posting the new Privacy Policy on this page and updating the "Last updated" date.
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
