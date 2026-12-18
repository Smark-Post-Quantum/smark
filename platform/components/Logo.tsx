// SMARK brand mark (public/site/logo.svg, copied from frontend/logo.svg).
export function Logo({ suffix }: { suffix?: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600, letterSpacing: "-0.01em", fontSize: 17 }}>
      <img src="/site/logo.svg" alt="" aria-hidden="true" width={22} height={22} style={{ display: "inline-block", flex: "none" }} />
      SMARK
      {suffix && <span style={{ color: "var(--text-3)", fontWeight: 500 }}>{suffix}</span>}
    </span>
  );
}
