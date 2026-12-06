import { NextResponse } from "next/server";
import { checkRate, clientKey } from "@/lib/ratelimit";
import { checkSvg, MAX_SVG_BYTES, put } from "@/lib/share";

export async function POST(req: Request) {
  const r = checkRate(`share:${clientKey(req)}`, performance.timeOrigin + performance.now());
  if (!r.ok) return NextResponse.json({ error: `Too many shares. Try again in ${Math.ceil(r.retryAfterSec / 60)} min.` }, { status: 429 });

  const text = await req.text();
  if (text.length > MAX_SVG_BYTES * 1.5) return NextResponse.json({ error: "The diagram is too large to share." }, { status: 413 });
  let svg = "";
  try {
    svg = String((JSON.parse(text) as { svg?: unknown }).svg ?? "");
  } catch {
    /* handled below */
  }
  const bad = checkSvg(svg);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });

  try {
    const id = await put(svg);
    const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || new URL(req.url).origin;
    return NextResponse.json({ id, url: `${origin}/d/${id}.svg`, durable: !process.env.VERCEL });
  } catch {
    return NextResponse.json({ error: "Could not save the diagram on this server." }, { status: 500 });
  }
}
