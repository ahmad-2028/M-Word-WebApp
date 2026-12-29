import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail, ScrollText } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { buttonClassName } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Terms, fair-play rules, and guidelines for using M-Word online and offline.",
};

const LAST_UPDATED = "December 29, 2026";
const CONTACT_EMAIL = "ah27042008@gmail.com";

export default function TermsOfServicePage() {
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
        title="Terms of Service"
        description={`Last updated: ${LAST_UPDATED}. By accessing or playing M-Word, you agree to these terms.`}
      />

      <Card className="space-y-7 text-sm leading-relaxed text-[var(--text-body)]">
        <div className="flex items-start gap-3 rounded-[12px] border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 p-4 text-[var(--text)]">
          <ScrollText
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-strong)]"
            aria-hidden="true"
          />
          <p>
            Please play fairly, respect other players, and keep word submissions
            clean. Online rooms and accounts may be moderated or suspended if
            these rules are abused.
          </p>
        </div>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            1. Use of the Service
          </h2>
          <p>
            M-Word (<code>word.meshid.online</code>) is an English word-chain
            game offering online multiplayer rooms, offline same-device play,
            local bot matches, and Bengali pronunciation and meaning aids. You
            agree to use the service only for lawful, personal, non-abusive
            entertainment and learning.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            2. Accounts &amp; Identifiers
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              Online multiplayer requires signing in with a valid, verified
              Google account.
            </li>
            <li>
              You are responsible for activity performed through your account
              and must not impersonate other players or staff.
            </li>
            <li>
              Display names must remain respectful. Usernames assigned to
              accounts can only be modified by site administrators.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            3. Fair Play &amp; Scoring Rules
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              Valid words score <strong>+1</strong>; invalid words, repeats,
              wrong starting letters, or timeouts score <strong>-0.5</strong>;
              offensive or abusive words score <strong>-2</strong> and are
              masked publicly as <code>Removed word</code>.
            </li>
            <li>
              Automated scripts, bots, packet tampering, exploiting bugs, or
              interfering with room timers/APIs in online matches are strictly
              prohibited.
            </li>
            <li>
              Server-side validation and MySQL timestamps are authoritative for
              all online matches.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            4. Community Conduct &amp; Moderation
          </h2>
          <p>
            You must not submit hate speech, harassment, sexually explicit
            language, slurs, or abusive content in words, display names, or room
            names. Players can block or report others in-app. We reserve the
            right to remove offending content, update our moderation word list,
            or suspend/ban accounts that violate these terms.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            5. Offline Mode &amp; Local Storage
          </h2>
          <p>
            Offline multiplayer and bot games run locally in your browser via
            IndexedDB. Clearing browser site data will permanently remove local
            profiles, checkpoints, and offline match history.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            6. Dictionary &amp; Translations
          </h2>
          <p>
            M-Word&apos;s English dictionary is built from the MIT-licensed{" "}
            <code>word-list</code> package. Bengali pronunciations and meanings
            are provided on a best-effort basis for learning convenience and may
            occasionally be approximate or unavailable offline.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            7. Availability &amp; Disclaimer
          </h2>
          <p>
            The service is provided &ldquo;as is&rdquo; and &ldquo;as
            available&rdquo; without warranties of uninterrupted uptime or
            error-free operation. We may modify, pause, or discontinue features
            at any time. To the extent permitted by law, M-Word is not liable
            for indirect losses, service interruptions, or loss of local/game
            data.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-[var(--text)]">
            8. Changes &amp; Contact
          </h2>
          <p>
            We may revise these Terms of Service from time to time. Continued use
            of M-Word after updates are posted means you accept the revised
            terms. For questions, appeals, or reports, contact{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-semibold text-[var(--primary)] underline-offset-2 hover:underline"
            >
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5 text-xs text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            Contact:{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-semibold text-[var(--text)] hover:underline"
            >
              {CONTACT_EMAIL}
            </a>
          </span>
          <Link
            href="/privacy"
            className="font-semibold text-[var(--primary)] hover:underline"
          >
            Read Privacy Policy →
          </Link>
        </div>
      </Card>
    </AppShell>
  );
}
