import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy · RepoFlow" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy Policy" updated="December 2026">
      <section>
        <h2>What we handle</h2>
        <ul>
          <li><b>Repository link and files.</b> To draw a diagram we fetch the repository you point us to and read selected files from it.</li>
          <li><b>GitHub token (optional).</b> If you add one for a private repo, it is used only for that request and is not stored.</li>
          <li><b>Your questions.</b> Any text you type to focus or refine a diagram.</li>
          <li><b>Shared diagrams.</b> If you create a share link, the diagram image is stored so the link can work.</li>
        </ul>
      </section>
      <section>
        <h2>How it is used</h2>
        <p>Your input is used to create the diagram you asked for, to keep the service running and to prevent abuse. We do not sell your data.</p>
      </section>
      <section>
        <h2>AI providers</h2>
        <p>The text of the files we read and your questions are sent to an AI provider to produce the diagram. Please do not submit code or text you are not allowed to send to a third party.</p>
      </section>
      <section>
        <h2>Storage and caching</h2>
        <p>To save time, we may keep a temporary copy of a generated plan for a short period. Shared diagram images are kept until they are removed or expire.</p>
      </section>
      <section>
        <h2>Cookies and analytics</h2>
        <p>RepoFlow does not use advertising cookies. Basic technical logs (such as request time and errors) may be kept by the hosting provider.</p>
      </section>
      <section>
        <h2>Your choices</h2>
        <p>You can stop using the service at any time. To ask about or request removal of a shared diagram, contact the site owner.</p>
      </section>
      <section>
        <h2>Changes</h2>
        <p>We may update this policy from time to time. The date at the top shows the latest version.</p>
      </section>
    </LegalPage>
  );
}
