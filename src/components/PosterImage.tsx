import { POSTER_FORMATS, POSTER_THEMES, type Poster } from "@/lib/posters";

// B34: a share-kit poster, drawn by next/og (Satori): flexbox only, inline styles, plain colour values. Sizes scale
// from the 1080-pixel-wide Instagram formats, so the print size keeps the same layout.
export function PosterImage({ poster: p, qr }: { poster: Poster; qr: string | null }) {
  const f = POSTER_FORMATS[p.format];
  const C = POSTER_THEMES[p.theme];
  const u = (n: number) => Math.round((n * f.width) / 1080);
  const tall = f.height / f.width >= 1.5;
  const photo = u(tall ? 280 : 200);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: `${u(tall ? 140 : 80)}px ${u(80)}px`, background: C.bg, color: C.text }}>
      <div style={{ display: "flex", flexDirection: tall ? "column" : "row", alignItems: tall ? "flex-start" : "center", gap: u(40) }}>
        {p.photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- Satori draws <img>, not next/image
          <img src={p.photo} width={photo} height={photo} alt="" style={{ width: photo, height: photo, borderRadius: photo / 2, objectFit: "cover", border: `${u(8)}px solid ${C.surface}` }} />
        ) : (
          <div style={{ width: photo, height: photo, borderRadius: photo / 2, background: C.accent, color: C.onAccent, display: "flex", alignItems: "center", justifyContent: "center", fontSize: u(tall ? 110 : 80), fontWeight: 700 }}>
            {p.initials}
          </div>
        )}
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ fontSize: u(tall ? 88 : 68), fontWeight: 700, lineHeight: 1.05 }}>{p.name}</div>
          {p.headline && <div style={{ marginTop: u(16), fontSize: u(tall ? 44 : 36), lineHeight: 1.25 }}>{p.headline}</div>}
          {p.area && <div style={{ marginTop: u(10), fontSize: u(32), color: C.muted }}>{p.area}</div>}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: u(20), flex: 1, marginTop: u(40), marginBottom: u(40) }}>
        {p.focus ? (
          <div style={{ display: "flex", flexDirection: "column", padding: `${u(44)}px ${u(48)}px`, borderRadius: u(28), background: C.surface, border: `${u(3)}px solid ${C.border}` }}>
            <div style={{ fontSize: u(tall ? 76 : 60), fontWeight: 700, lineHeight: 1.1 }}>{p.focus.name}</div>
            <div style={{ marginTop: u(18), fontSize: u(40), color: C.muted }}>{p.focus.detail}</div>
            {p.focus.description && <div style={{ marginTop: u(24), fontSize: u(34), lineHeight: 1.35 }}>{p.focus.description}</div>}
          </div>
        ) : (
          p.services.map((s) => (
            <div key={s.name} style={{ display: "flex", flexDirection: "column", padding: `${u(26)}px ${u(36)}px`, borderRadius: u(22), background: C.surface, border: `${u(3)}px solid ${C.border}` }}>
              <div style={{ display: "flex", fontSize: u(42), fontWeight: 700 }}>{s.name}</div>
              <div style={{ display: "flex", marginTop: u(8), fontSize: u(32), color: C.muted }}>{s.detail}</div>
            </div>
          ))
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: u(40) }}>
        {qr && (
          // eslint-disable-next-line @next/next/no-img-element -- Satori draws <img>, not next/image
          <img src={qr} width={u(260)} height={u(260)} alt="" style={{ width: u(260), height: u(260), borderRadius: u(16), border: `${u(10)}px solid #ffffff` }} />
        )}
        <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: u(18) }}>
          <div style={{ display: "flex", alignSelf: "flex-start", padding: `${u(20)}px ${u(44)}px`, borderRadius: 999, background: C.accent, color: C.onAccent, fontSize: u(44), fontWeight: 700 }}>
            {qr ? "Scan to book" : "Book a time"}
          </div>
          <div style={{ display: "flex", fontSize: u(34), color: C.muted }}>{p.linkText}</div>
        </div>
      </div>
    </div>
  );
}
