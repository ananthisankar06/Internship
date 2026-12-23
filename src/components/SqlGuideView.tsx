import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

const SETUP_STEPS = [
  'Create a Supabase project and open SQL Editor.',
  'Run /supabase/schema.sql to create enums, tables, triggers, Row Level Security policies, and the atomic place_food_order / verify_pickup_code RPCs.',
  'Create a public Storage bucket named "food-photos" in Supabase Dashboard → Storage for restaurant dish uploads.',
  'Create your first Admin user via Supabase Auth, then run: update public.profiles set role = \'admin\' where email = \'you@domain.com\';',
  'Enable Email/Password authentication in Supabase Auth (or Firebase Console) and configure redirect URLs.',
  'Later, replace /api/smart/discount with a Python + Scikit-learn FastAPI endpoint using your historical orders CSV export.',
];

export function SqlGuideView() {
  const [copied, setCopied] = useState(false);

  const snippet = `-- Run the full file at /supabase/schema.sql in Supabase SQL Editor.
-- Key protections included:
-- 1. Public signup trigger blocks 'admin' role self-assignment.
-- 2. place_food_order() locks the listing row FOR UPDATE so stock never goes < 0.
-- 3. Authoritative server-side INR totals & 15% commission split.
-- 4. verify_pickup_code() enforces single-use 4-digit pickup codes.
-- 5. RLS restricts profiles, pending kitchens, orders & complaints by role.
-- 6. Realtime enabled on public.orders and public.listings.`;

  const copySnippet = () => {
    navigator.clipboard?.writeText(snippet).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section className="max-w-4xl mx-auto px-5 md:px-10 pt-24 pb-20 space-y-8">
      <div className="pb-6 border-b border-black/10">
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-2">
          Supabase SQL & Setup Guide
        </h1>
        <p className="text-sm text-[#575C58] leading-relaxed">
          This running preview is backed live by Firebase Firestore with hardened security rules, atomic transactions, and Express server-side pricing. For deploying against Supabase PostgreSQL, use the complete migration saved at <code className="font-mono text-xs bg-black/5 px-1.5 py-0.5">/supabase/schema.sql</code>.
        </p>
      </div>

      <div className="bg-white border border-black/10 p-6 space-y-4">
        <h2 className="text-lg font-bold">Setup Steps</h2>
        <ol className="space-y-2.5 text-sm text-[#323633] list-decimal list-inside">
          {SETUP_STEPS.map((step) => (
            <li key={step} className="leading-relaxed">
              {step}
            </li>
          ))}
        </ol>
      </div>

      <div className="bg-[#141715] text-[#F8F7F4] p-5 border border-black/10">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-mono text-white/70">/supabase/schema.sql summary</span>
          <button
            type="button"
            onClick={copySnippet}
            className="inline-flex items-center gap-1.5 text-xs text-white/80 hover:text-white cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <pre className="text-xs font-mono overflow-x-auto leading-relaxed text-[#D1FAE5]">
          {snippet}
        </pre>
      </div>

      <div className="bg-white border border-black/10 p-6 space-y-2">
        <h2 className="text-base font-bold">What is not finished / planned next</h2>
        <ul className="text-sm text-[#575C58] space-y-1.5 list-disc list-inside leading-relaxed">
          <li>Real payment gateway (Stripe / Razorpay) — checkout is intentionally demo-only.</li>
          <li>Live interactive Google Maps / Mapbox pins — currently uses an inline coordinate map preview.</li>
          <li>Email/password provider UI — this preview uses Google Sign-In; enable email/password in Firebase Console or connect Supabase Auth.</li>
          <li>Python + Scikit-learn ML models — smart predictions currently use transparent rule-based estimates.</li>
          <li>Design reference files (foodloop.html and video) were not attached, so the layout and GSAP scenes were crafted from your brief.</li>
        </ul>
      </div>
    </section>
  );
}
