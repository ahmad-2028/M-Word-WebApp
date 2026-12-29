import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { buttonClassName } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How M-Word collects, uses, protects, and stores your information across online multiplayer and offline play.",
};

const LAST_UPDATED = "December 29, 2026";
const CONTACT_EMAIL = "ah27042008@gmail.com";

export default function PrivacyPolicyPage() {
  return (
    <AppShell maxWidthClass="max-w-3xl">
      <div className="mb-4">
        <Link
          href="/"
          className={buttonClassName({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Home
        </Link>
      </div>

      <PageHeader
        eyebrow="Legal"
        title="Privacy Policy"
        description={`Last updated: ${LAST_UPDATED}. This policy explains how M-Word handles your data at word.meshid.online.`}
      />

      <Card className="space-y-7 text-sm leading-relaxed text-[var(--text-body)]">
        <div className="flex items-start gap-3 rounded-[12px] border border-[var(--success)]/30 bg-[var(--success-soft)]/55 p-4 text-[var(--text)]">
          <ShieldCheck
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success)]"
            aria-hidden="true"
          />
          <p>
            <strong>Short version:</strong> We only collect what is needed to run
            your online account and matches. Your email address is never shown to
            other players, we do not sell your data, and offline matches stay
            strictly on your device.
          </p>
        </div>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            1. Information We Collect
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Google Sign-In Account Data:</strong> When you sign in with
              Google OAuth 2.0, we receive your Google account identifier,
              verified email address, display name, and profile picture URL. We
              assign you a unique 6-digit numeric UID.
            </li>
            <li>
              <strong>Online Gameplay &amp; Social Data:</strong> Room
              configurations, word submissions, scores, match outcomes, friend
              relationships, room invitations, online presence timestamps,
              blocks, notification preferences, and moderation/user reports.
            </li>
            <li>
              <strong>Offline Mode Data (Local Only):</strong> When you play
              Local Multiplayer or against bots offline, your local player names,
              cached dictionary, active checkpoints, and offline match history are
              stored solely inside your browser&apos;s IndexedDB and are never
              uploaded to our servers.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            2. How We Use Your Information
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Authenticate you securely and maintain your logged-in session.</li>
            <li>Run multiplayer rooms, matchmaking, live turn syncing, and scoring.</li>
            <li>Show friend lists, online status, invitations, and match history.</li>
            <li>
              Enforce community safety, filter offensive words, investigate
              reports, and prevent abuse or cheating.
            </li>
            <li>
              Provide Bengali pronunciation and meaning lookups for English words
              played during a match.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            3. Public vs. Private Information
          </h2>
          <p>
            Other players can see your public display name, 6-digit UID, avatar,
            online/offline status (subject to your privacy settings), and match
            results. Your <strong>email address</strong>, OAuth identifiers,
            account role, session tokens, and private preference toggles are
            never exposed publicly.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            4. Cookies &amp; Local Storage
          </h2>
          <p>
            M-Word uses only essential storage required for the app to function:
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              An HTTP-only session cookie (<code>mw_session</code>) to keep you
              signed in securely.
            </li>
            <li>
              Browser storage / IndexedDB for theme preferences, PWA offline
              assets, the cached English dictionary, and offline match data.
            </li>
          </ul>
          <p>We do not use third-party advertising or cross-site tracking cookies.</p>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            5. Third-Party Services
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Google OAuth 2.0:</strong> Used exclusively for account
              authentication. Google&apos;s own Privacy Policy governs how Google
              handles your account data.
            </li>
            <li>
              <strong>Bengali Meaning Lookup:</strong> If an English word is not
              found in our built-in local glossary, the server may query the
              public MyMemory translation API using only the single English word
              (never any personal or user-identifying data).
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            6. Security Measures
          </h2>
          <p>
            We protect your data using HTTPS encryption, OAuth 2.0 with PKCE (
            <code>S256</code>), SHA-256 hashed session tokens in MySQL, salted{" "}
            <code>scrypt</code> hashes for password-protected rooms, and strict
            server-side access checks. Offensive words submitted in matches are
            masked publicly as <code>Removed word</code>.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            7. Data Retention &amp; Deletion Requests
          </h2>
          <p>
            Online account and match records are kept while your account remains
            active so your stats, UID, and history continue to work. You may
            clear offline data anytime through the Offline Hub or your browser
            settings. To request deletion of your online account and personal
            data, email us at{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-semibold text-[var(--primary)] underline-offset-2 hover:underline"
            >
              {CONTACT_EMAIL}
            </a>{" "}
            from your registered Google email address (include your 6-digit UID
            if available).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            8. Children&apos;s Safety &amp; Changes
          </h2>
          <p>
            M-Word uses automated word filtering and player reporting to keep
            matches appropriate for a general audience. We may update this
            Privacy Policy as the game evolves; significant changes will be
            reflected by updating the date at the top of this page.
          </p>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5 text-xs text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            Questions?{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-semibold text-[var(--text)] hover:underline"
            >
              {CONTACT_EMAIL}
            </a>
          </span>
          <Link
            href="/terms"
            className="font-semibold text-[var(--primary)] hover:underline"
          >
            Read Terms of Service →
          </Link>
        </div>
      </Card>
    </AppShell>
  );
}
