import { Link } from 'react-router-dom';
import { ArrowRight, QrCode, Search, ShieldCheck } from 'lucide-react';
import { LIFECYCLE_STAGES } from '../config/navigation';

const WORKFLOW_STEPS = [
  {
    index: '01',
    title: 'Report or Claim Without a Wallet',
    detail:
      'Students and faculty report lost or found belongings and submit private ownership claims through standard campus accounts—no MetaMask required.',
  },
  {
    index: '02',
    title: 'Campus Admin Reviews & Anchors On-Chain',
    detail:
      'Authorized administrators review reports, remove sensitive personal data, and record a SHA-256 proof hash on the local blockchain via MetaMask.',
  },
  {
    index: '03',
    title: 'Public QR Verification & Confirmed Handover',
    detail:
      'Anyone can scan an item QR code without signing in to verify authenticity and view tamper-evident handover history.',
  },
];

export default function LandingPage() {
  return (
    <div className="bg-slate-50">
      {/* Hero section */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="flex flex-col justify-center lg:col-span-7">
              <p className="text-sm font-medium text-blue-700">
                Tamper-evident campus lost &amp; found verification.
              </p>

              <h1 className="mt-3 max-w-2xl font-display text-3xl font-bold tracking-tight text-slate-900 text-balance sm:text-4xl lg:text-5xl lg:leading-[1.12]">
                Recover campus belongings with verified accountability.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
                CampusLedger connects students, faculty, and campus administrators in
                one reliable workflow. Personal data stays private off-chain in
                SQLite, while authorized administrators maintain tamper-evident
                records on the campus blockchain.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  to="/dashboard"
                  className="ll-btn group inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white whitespace-nowrap hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
                >
                  <span>Open Campus Workspace</span>
                  <ArrowRight className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none" aria-hidden="true" />
                </Link>

                <Link
                  to="/verify"
                  className="ll-btn ll-icon inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
                >
                  <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Verify a QR Record</span>
                </Link>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                <span>No wallet needed for students &amp; faculty</span>
                <span aria-hidden="true">·</span>
                <span>Personal data kept off-chain</span>
                <span aria-hidden="true">·</span>
                <span>Admin-verified handovers</span>
              </div>
            </div>

            {/* Structured workflow panel */}
            <div className="lg:col-span-5">
              <div className="ll-card h-full rounded-xl border border-slate-200 bg-slate-50 p-6 sm:p-7">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  How CampusLedger Works
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Clear separation between everyday campus use and registrar verification.
                </p>

                <ol className="mt-6 divide-y divide-slate-200">
                  {WORKFLOW_STEPS.map((step) => (
                    <li key={step.index} className="py-4 first:pt-0 last:pb-0">
                      <div className="flex items-start gap-3.5">
                        <span className="font-mono text-xs font-medium text-blue-700 tabular-nums pt-0.5 shrink-0">
                          {step.index}.
                        </span>
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">
                            {step.title}
                          </h3>
                          <p className="mt-1 text-sm leading-relaxed text-slate-600">
                            {step.detail}
                          </p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quick access row */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <Link
            to="/items"
            className="ll-card-interactive ll-icon group rounded-xl border border-slate-200 bg-white p-6 hover:border-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            <Search className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h2 className="mt-4 font-display text-base font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
              Browse Campus Listings
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Search verified lost and found reports by category, campus
              building, and current recovery status.
            </p>
          </Link>

          <Link
            to="/report"
            className="ll-card-interactive ll-icon group rounded-xl border border-slate-200 bg-white p-6 hover:border-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            <ShieldCheck className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h2 className="mt-4 font-display text-base font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
              Report Lost or Found
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Submit item details and photos directly to the campus office for
              review and tamper-evident registration.
            </p>
          </Link>

          <Link
            to="/verify"
            className="ll-card-interactive ll-icon group rounded-xl border border-slate-200 bg-white p-6 hover:border-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            <QrCode className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h2 className="mt-4 font-display text-base font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
              Public QR Verification
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Check an item code from any phone browser to confirm its off-chain
              record matches the on-chain hash.
            </p>
          </Link>
        </div>
      </section>

      {/* Unified lifecycle table */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="ll-card rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-6 py-5">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Unified Item Lifecycle
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              How off-chain campus database records map cleanly to on-chain smart
              contract states.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-6 py-3">Database Status</th>
                  <th className="px-6 py-3">Blockchain State</th>
                  <th className="px-6 py-3">Triggered By</th>
                  <th className="px-6 py-3">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {LIFECYCLE_STAGES.map((stage) => (
                  <tr key={stage.backendStatus} className="transition-colors duration-150 hover:bg-slate-50/70">
                    <td className="px-6 py-3.5 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {stage.backendStatus}
                    </td>
                    <td className="px-6 py-3.5 font-mono text-xs text-blue-700 whitespace-nowrap">
                      {stage.chainStatus}
                    </td>
                    <td className="px-6 py-3.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {stage.actor}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-600">
                      {stage.summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
