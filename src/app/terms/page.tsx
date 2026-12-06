import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms of Service · RepoFlow" };

export default function Terms() {
  return (
    <LegalPage title="Terms of Service" updated="December 2026">
      <section>
        <h2>1. Using RepoFlow</h2>
        <p>RepoFlow turns a GitHub repository into a data-flow diagram. By using it you agree to these terms. If you do not agree, please do not use the service.</p>
      </section>
      <section>
        <h2>2. Your content</h2>
        <p>You are responsible for the repositories you submit. Only submit code you have the right to share, and never submit secrets such as passwords or keys. You keep ownership of your code and of the diagrams made from it.</p>
      </section>
      <section>
        <h2>3. AI-generated results</h2>
        <p>Diagrams are produced with the help of AI and can contain mistakes or omissions. Items marked “(?)” are guesses. Check every diagram before you rely on it or publish it.</p>
      </section>
      <section>
        <h2>4. Acceptable use</h2>
        <ul>
          <li>Do not misuse the service, overload it, or try to break or bypass its limits.</li>
          <li>Do not use it to process content you are not allowed to access.</li>
          <li>Do not use it for anything unlawful.</li>
        </ul>
      </section>
      <section>
        <h2>5. Shared links</h2>
        <p>If you create a share link, anyone who has the link can see that diagram image. Do not share diagrams of private code unless you are comfortable with that.</p>
      </section>
      <section>
        <h2>6. Availability</h2>
        <p>The service is provided “as is” and “as available”, without warranties of any kind. We may change, limit or stop it at any time.</p>
      </section>
      <section>
        <h2>7. Liability</h2>
        <p>To the extent the law allows, RepoFlow and its makers are not liable for any loss or damage arising from your use of the service or from errors in a diagram.</p>
      </section>
      <section>
        <h2>8. Changes</h2>
        <p>We may update these terms from time to time. Continuing to use RepoFlow after a change means you accept the new terms.</p>
      </section>
    </LegalPage>
  );
}
