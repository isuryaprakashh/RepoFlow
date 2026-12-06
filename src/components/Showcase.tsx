import Image from "next/image";

/** Landing-page showcase: what the product gives you, as illustrated cards. The art (public/showcase) is decorative. */

const CARDS = [
  { image: "repo", title: "Any GitHub repo", text: "Paste one link. Public repos work straight away; private ones with a token.", span: "md:col-span-3" },
  { image: "coverage", title: "Honest coverage", text: "Every diagram says how many files it read, and marks guesses with (?).", span: "md:col-span-3" },
  { image: "edit", title: "Edit in the browser", text: "Move boxes, retype labels, add logos. No account, no file dragging.", span: "md:col-span-2" },
  { image: "style", title: "Hand-drawn style", text: "Sketchy, friendly diagrams that feel at home in a README.", span: "md:col-span-2" },
  { image: "readme", title: "README in one click", text: "Get a link and paste one line. Works anywhere an image does.", span: "md:col-span-2" },
] as const;

export function Showcase() {
  return (
    <section className="mt-6 pb-4" aria-labelledby="showcase-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id="showcase-title" className="max-w-md text-2xl leading-snug text-muted sm:text-3xl">
          Not just a picture. A <b className="font-semibold text-ink">diagram you can trust, edit and share</b> from one link.
        </h2>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-6">
        {CARDS.map((c) => (
          <article key={c.image} className={`rounded-3xl border border-line bg-white/80 p-2.5 shadow-sm ${c.span}`}>
            <div className="relative aspect-video overflow-hidden rounded-2xl">
              <Image src={`/showcase/${c.image}.webp`} alt="" fill sizes="(min-width: 768px) 33vw, 100vw" className="object-cover" />
            </div>
            <div className="px-3 pb-3 pt-4">
              <h3 className="text-lg font-semibold">{c.title}</h3>
              <p className="mt-1 text-sm text-muted">{c.text}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
