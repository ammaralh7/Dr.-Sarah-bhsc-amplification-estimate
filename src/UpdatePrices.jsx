import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ClipboardPaste, Download, KeyRound, Lock, Plus, SlidersHorizontal, Trash2, TriangleAlert } from "lucide-react";
import { NavBar, ThemeButton, SearchField, Pills, Capsule, Confirm } from "@/components/ios";
import { MODELS, MFRS, PRICE_LISTS, TIERS, FAMILIES, HAS_COSTS, POLICY, ADDONS, OTHER_ITEMS, addonKind, famStyle, modelKey, money, tierFor, pct, programOf, programsFor, accessoryPrice } from "@/lib/pricing";
import { readPriceList, pastes, styleLabel, checkPin, makePin, nextData, savedPage, downloadPage, useData } from "@/lib/priceupdate";
import { ruleName } from "@/lib/smartread";
import PricingEditor from "@/PricingEditor";
import { navTo, navBack, useNav } from "@/lib/nav";
import { cn } from "@/lib/utils";

/* Update prices (admin PIN): paste a manufacturer's new price list or change/add a model by hand, review
   every change with its tier and patient prices, then save an updated copy of the app for IT to swap in.
   Nothing changes until "Save updated app". */
const FILE = "BHSC-Amplification-Estimate.html";
const usd = (n) => (n == null ? "—" : "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const patient = (t) => `${money(TIERS[t][0])} / ${money(TIERS[t][1])}`;
const FAM_LABEL = { CUSTOM: "Custom (in the ear)", ALL: "All styles" };
const HOW = {
  ReSound: "ReSound’s price list is a scanned image, so type the prices instead: one model and its BHSC price per line, e.g. “Sensia 9  1415”. Only the models you type are changed.",
  Signia: "Open Signia’s price list (PDF), press Ctrl+A then Ctrl+C, click in the box and press Ctrl+V. The Level 1 price is used; the accessory pages are skipped. You can also type one model and its price per line, e.g. “Pure Charge&Go 7AX  1090”.",
  Phonak: "Open the BHSC pricing spreadsheet from Phonak, select the Product, List Price and Net Price columns, copy (Ctrl+C) and paste here (Ctrl+V).",
  Oticon: "Open Oticon’s price list (PDF), press Ctrl+A then Ctrl+C, click in the box and press Ctrl+V. The Net Price is used.",
  Starkey: "Open Starkey’s account price report (PDF), press Ctrl+A then Ctrl+C, click in the box and press Ctrl+V. The account price is used.",
};
const howTo = (mfr) => HOW[mfr] || `Type the ${mfr} prices: one model and its BHSC price per line, e.g. “Model name  1200”. Every style of that model gets the new price; a name the app doesn’t have is added as a new model.`;
const EXAMPLE = { ReSound: "Sensia 9  1415\nVivia 7  930" };
const NEW = "+new";
const input = "h-10 w-full rounded-[10px] bg-fill px-3 text-[15px] text-label outline-none placeholder:text-label3 focus:ring-2 focus:ring-tint";
const card = "rounded-[12px] bg-card";
// what saving would change (a model missing from a new list only counts once it is set to Remove)
const counts = (c) => ["price", "policy", "remove", "acc"].includes(c.type) || ((c.type === "new" || c.type === "accNew") && c.add) || (c.type === "missing" && c.remove);
const removing = (c) => c.type === "remove" || (c.type === "missing" && c.remove);

export default function UpdatePrices({ menu = null, onSaved }) {
  const [open, setOpen] = useState(false);
  // each step is a page in the browser's history, so back (the ‹ arrow, or the browser's) goes to the step before
  const nav = useNav();
  const step = (nav.tab === "update" && nav.step) || "choose";
  const [staged, setStaged] = useState([]);
  const [brands, setBrands] = useState([]);
  const [pin, setPin] = useState(null);
  const [done, setDone] = useState(false);
  // which number on a list is BHSC's price, when staff picked it (saved with the app per company)
  const [columns, setColumns] = useState({});
  const go = (s) => navTo({ tab: "update", step: s });
  const back = () => (nav.depth ? navBack() : go("choose"));
  useEffect(() => { setDone(false); }, [nav]);
  const stage = (items, mfr) => {
    setStaged((p) => [...p.filter((c) => !items.some((x) => x.key === c.key)), ...items]);
    if (mfr) setBrands((b) => (b.includes(mfr) ? b : [...b, mfr]));
  };
  const pending = staged.filter(counts).length + (pin ? 1 : 0);

  // Leaving with unsaved changes asks first
  useEffect(() => {
    if (!pending) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);

  const save = () => {
    const data = nextData({ changes: staged, pin, brands, columns });
    downloadPage(savedPage(data), FILE);
    useData(data);
    setStaged([]); setBrands([]); setPin(null); setColumns({}); setDone(true);
    onSaved?.(data);
  };

  const steps = [["choose", "Choose"], ["edit", "Paste or edit"], ["review", "Review & save"]];
  const at = ["paste", "edit", "pricing"].includes(step) ? 1 : step === "review" ? 2 : 0;
  const policy = staged.find((c) => c.type === "policy")?.policy;

  return (
    <div className="min-h-screen pb-16">
      <NavBar wide compact title="Update prices" subtitle="Keep the hearing aid prices current" left={menu} right={<ThemeButton />} />
      <main className="mx-auto grid max-w-2xl grid-cols-1 gap-4 px-4 pt-3 lg:max-w-6xl">
        {!open ? <Unlock onOpen={() => setOpen(true)} /> : (
          <>
            {step !== "pin" && !done && (
              <ol aria-label="Steps" className="flex flex-wrap items-center gap-1.5 text-[14px]">
                {steps.map(([id, label], i) => (
                  <li key={id} className="flex items-center gap-1.5">
                    {i > 0 && <span className="text-label3">›</span>}
                    <span aria-current={i === at ? "step" : undefined}
                      className={cn("inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-semibold", i === at ? "bg-tint-soft text-tint" : i < at ? "bg-fill text-label2" : "bg-fill text-label3")}>
                      <span className={cn("grid h-5 w-5 place-items-center rounded-full text-[12px]", i === at ? "bg-tint text-tint-ink" : "bg-fill2")}>
                        {i < at ? <Check className="h-3 w-3" strokeWidth={3} /> : i + 1}
                      </span>{label}
                    </span>
                  </li>
                ))}
              </ol>
            )}

            {done ? <Saved onDone={() => go("choose")} /> : step === "choose" ? (
              <Choose pending={pending} go={go} />
            ) : step === "paste" ? (
              <Paste onBack={back} onUse={(items, mfr, rule, col) => { stage(items, mfr); if (rule) setColumns((c) => ({ ...c, [col || mfr]: rule })); go("review"); }} />
            ) : step === "pricing" ? (
              <PricingEditor start={policy || POLICY} onBack={back} onUse={(p) => { stage([{ type: "policy", key: "policy", policy: p }]); go("review"); }} />
            ) : step === "edit" ? (
              <Edit count={staged.filter(counts).length} staged={staged} onBack={back} onStage={(items) => stage(items)} onReview={() => go("review")} />
            ) : step === "pin" ? (
              <ChangePin onBack={back} onSet={(p) => { setPin(p); go("review"); }} />
            ) : (
              <Review staged={staged} setStaged={setStaged} pin={pin} onDropPin={() => setPin(null)} onMore={() => go("choose")} onSave={save} />
            )}
          </>
        )}
      </main>
    </div>
  );
}

/* ── Admin PIN ── */
function Unlock({ onOpen }) {
  const [v, setV] = useState("");
  const [bad, setBad] = useState(false);
  const submit = (e) => { e.preventDefault(); if (checkPin(v)) onOpen(); else { setBad(true); setV(""); } };
  return (
    <form onSubmit={submit} className={cn(card, "mx-auto mt-6 grid w-full max-w-sm gap-3 p-6 text-center")}>
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-tint-soft text-tint"><Lock className="h-6 w-6" strokeWidth={2.2} /></span>
      <h2 className="text-[20px] font-semibold">Admin PIN</h2>
      <p className="-mt-2 text-[14px] text-label2">Enter the admin PIN to update prices.</p>
      <input type="password" inputMode="numeric" autoComplete="off" autoFocus aria-label="Admin PIN" value={v}
        onChange={(e) => { setV(e.target.value); setBad(false); }} className={cn(input, "h-12 text-center text-[22px] tracking-[0.3em]")} />
      {bad && <p role="alert" className="text-[14px] font-semibold text-bad">That PIN isn’t right.</p>}
      <Capsule type="submit" disabled={!v}>Unlock</Capsule>
      <p className="text-[12px] text-label3">Forgot the PIN? IT can reset it.</p>
    </form>
  );
}

function ChangePin({ onBack, onSet }) {
  const [f, setF] = useState({ cur: "", a: "", b: "" });
  const [err, setErr] = useState("");
  const set = (k) => (e) => { setF((p) => ({ ...p, [k]: e.target.value })); setErr(""); };
  const submit = (e) => {
    e.preventDefault();
    if (!checkPin(f.cur)) return setErr("The current PIN isn’t right.");
    if (f.a.length < 4) return setErr("Use at least 4 characters.");
    if (f.a !== f.b) return setErr("The new PINs don’t match.");
    onSet(makePin(f.a));
  };
  const field = (k, label) => (
    <label className="grid gap-1 text-left text-[13px] font-semibold text-label2">{label}
      <input type="password" autoComplete="off" value={f[k]} onChange={set(k)} className={cn(input, "text-[17px] tracking-[0.2em]")} />
    </label>
  );
  return (
    <form onSubmit={submit} className={cn(card, "mx-auto mt-2 grid w-full max-w-sm gap-3 p-6")}>
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-tint-soft text-tint"><KeyRound className="h-6 w-6" strokeWidth={2.2} /></span>
      <h2 className="text-center text-[20px] font-semibold">Change admin PIN</h2>
      {field("cur", "Current PIN")}{field("a", "New PIN")}{field("b", "New PIN again")}
      {err && <p role="alert" className="text-[14px] font-semibold text-bad">{err}</p>}
      <Capsule type="submit" disabled={!f.cur || !f.a || !f.b}>Continue</Capsule>
      <button type="button" onClick={onBack} className="text-[15px] text-tint">Cancel</button>
      <p className="text-[12px] leading-snug text-label3">The new PIN is saved in the updated app file on the next screen.</p>
    </form>
  );
}

/* ── Step 1: choose ── */
function Choose({ pending, go }) {
  return (
    <>
      {pending > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-[12px] bg-tint-soft px-4 py-3 text-[15px]">
          <span className="font-semibold text-tint">{pending} {pending === 1 ? "change" : "changes"} waiting to be saved.</span>
          <Capsule variant="fill" className="ml-auto h-9 px-4 text-[15px]" onClick={() => go("review")}>Review & save<ArrowRight className="h-4 w-4" strokeWidth={2.4} /></Capsule>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <section className={cn(card, "grid content-start gap-3 p-6 shadow-[0_0_0_2px_var(--tint)]")}>
          <span className="justify-self-start rounded-full bg-tint-soft px-2.5 py-0.5 text-[12px] font-semibold text-tint">Easiest</span>
          <span className="grid h-11 w-11 place-items-center rounded-[12px] bg-tint-soft text-tint"><ClipboardPaste className="h-5 w-5" strokeWidth={2.2} /></span>
          <h2 className="text-[20px] font-semibold">Paste a new price list</h2>
          <p className="text-[15px] leading-relaxed text-label2">Open the manufacturer’s new price list (PDF or Excel), press <b className="text-label">Ctrl+A</b> then <b className="text-label">Ctrl+C</b>, and paste it here. The app finds every hearing aid and its new BHSC price for you.</p>
          <Capsule className="mt-1 justify-self-start" onClick={() => go("paste")}>Paste a price list</Capsule>
        </section>
        <section className={cn(card, "grid content-start gap-3 p-6")}>
          <span className="grid h-11 w-11 place-items-center rounded-[12px] bg-tint-soft text-tint"><Plus className="h-5 w-5" strokeWidth={2.4} /></span>
          <h2 className="text-[20px] font-semibold">Add, edit or remove</h2>
          <p className="text-[15px] leading-relaxed text-label2">A new hearing aid came out, one price changed, or a model or a whole company should go. Search for it and type the new BHSC price — the tier and patient prices are worked out automatically.</p>
          <Capsule variant="tinted" className="mt-1 justify-self-start" onClick={() => go("edit")}>Add or edit</Capsule>
        </section>
        <section className={cn(card, "grid content-start gap-3 p-6")}>
          <span className="grid h-11 w-11 place-items-center rounded-[12px] bg-tint-soft text-tint"><SlidersHorizontal className="h-5 w-5" strokeWidth={2.2} /></span>
          <h2 className="text-[20px] font-semibold">BHSC prices & fees</h2>
          <p className="text-[15px] leading-relaxed text-label2">Once a year, when BHSC’s tier sheet changes: patient price per tier, the cost each tier starts at, fitting, shipping and earmold fees, the accessory markup and the return rules.</p>
          <Capsule variant="tinted" className="mt-1 justify-self-start" onClick={() => go("pricing")}>Edit prices & fees</Capsule>
        </section>
      </div>
      <p className="px-1 text-[13px] leading-snug text-label2">
        Prices in use now: {MFRS.map(([m]) => `${m} ${PRICE_LISTS[m] || POLICY.year}`).join(" · ")}. Tiers and patient prices follow the BHSC {POLICY.year} tier sheet (BHSC prices & fees).
      </p>
      <button type="button" onClick={() => go("pin")} className="press inline-flex items-center gap-1.5 justify-self-start px-1 text-[15px] font-semibold text-tint">
        <KeyRound className="h-4 w-4" strokeWidth={2.4} />Change admin PIN
      </button>
    </>
  );
}

/* ── Step 2a: paste a list ── */
function Paste({ onBack, onUse }) {
  const [pickMfr, setMfr] = useState("Oticon");
  const [company, setCompany] = useState("");
  const [text, setText] = useState("");
  // "+ New company": its list is read the same way; a name the app already has goes to that company
  const known = MFRS.find(([n]) => n.toLowerCase() === company.trim().toLowerCase());
  const mfr = pickMfr === NEW ? (known ? known[0] : company.trim()) : pickMfr;
  // standard prices, or one of the company's special pricings (its own sheet, e.g. NY SHIP), or a new one
  const [pickProg, setProg] = useState("");
  const [progName, setProgName] = useState("");
  const progs = mfr ? programsFor(mfr) : [], typedProg = progName.trim();
  const prog = pickProg === NEW ? progs.find((x) => x.toLowerCase() === typedProg.toLowerCase()) || typedProg || null : pickProg || null;
  const col = prog ? `${mfr}|${prog}` : mfr;      // the price column staff picked is kept per list
  const [picked, setPicked] = useState({});
  const [choosing, setChoosing] = useState(false);
  const r = useMemo(() => (text.trim() && mfr && (pickProg !== NEW || prog) ? readPriceList(mfr, text, picked[col], prog) : null), [mfr, text, picked, col, prog, pickProg]);
  const typed = r ? !!r.typed : !pastes(mfr) || !!prog;
  // a list that fits another company far better than the one picked
  const other = useMemo(() => {
    if (!r || prog || r.matched >= Math.max(3, r.total * 0.3)) return null;
    const best = MFRS.map(([n]) => n).filter((n) => n !== mfr).map((n) => [n, readPriceList(n, text).matched]).sort((a, b) => b[1] - a[1])[0];
    return best && best[1] >= 5 && best[1] > r.matched * 2 ? best[0] : null;
  }, [r, mfr, text]);
  const pick = (k, n) => { setPicked((p) => ({ ...p, [col]: k < n / 2 ? { from: "L", i: k } : { from: "R", i: n - 1 - k } })); setChoosing(false); };
  const ask = !!(r && r.smart && (r.needsColumn || choosing) && r.sample);
  const tierMoves = r ? r.changes.filter((c) => c.newTier !== c.oldTier).length : 0;
  const missing = r && !typed ? r.missing : [];
  // lines the app didn't recognise on a known company's list (often accessories) aren't counted as new models
  const fresh = r ? r.added.filter((a) => !a.quiet).length : 0, extra = r ? r.added.length - fresh : 0;
  const acc = r?.accessories || { changes: [], added: [] };
  const found = r && (r.changes.length || fresh || missing.length || acc.changes.length || acc.added.length);
  const lowMatch = r && !typed && r.read > 0 && r.matched < r.total / 2;
  const line = (ok, n, children, warn) => (
    <li className="flex items-start gap-2.5">
      <span className={cn("mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full text-[13px] font-bold", warn ? "bg-warn text-warn-ink" : ok ? "bg-ok text-ok-ink" : "bg-tint-soft text-tint")}>
        {warn ? "!" : ok ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : "+"}
      </span>
      <span><b className="tnum">{n}</b> {children}</span>
    </li>
  );
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2.5 rounded-[12px] bg-card px-4 py-2.5">
        <Pills label="Manufacturer" value={pickMfr} onChange={(v) => { setMfr(v); setProg(""); }} options={[...MFRS.map(([n]) => ({ value: n, label: n })), { value: NEW, label: "+ New company", title: "A manufacturer the app doesn’t have yet" }]} />
        {pickMfr === NEW && (
          <label className="flex items-center gap-2 text-[13px] font-semibold text-label2">Company name
            <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. Widex" autoFocus className={cn(input, "h-8 w-44")} />
          </label>
        )}
        <Pills label="Pricing" value={pickProg} onChange={setProg}
          options={[{ value: "", label: "Standard" }, ...progs.map((x) => ({ value: x, label: x })), { value: NEW, label: "+ New special pricing", title: "A program with its own prices, e.g. VA pricing" }]} />
        {pickProg === NEW && (
          <label className="flex items-center gap-2 text-[13px] font-semibold text-label2">Special pricing name
            <input value={progName} onChange={(e) => setProgName(e.target.value)} placeholder="e.g. VA pricing" autoFocus className={cn(input, "h-8 w-44")} />
          </label>
        )}
        <button type="button" onClick={onBack} className="ml-auto inline-flex items-center gap-1 text-[15px] font-semibold text-tint"><ArrowLeft className="h-4 w-4" strokeWidth={2.4} />Back</button>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid min-w-0 content-start gap-2">
          <p className="px-1 text-[14px] leading-snug text-label2">{prog || pickProg === NEW
            ? `Paste the ${prog || "special pricing"} sheet for ${mfr || "the company"} (open it, press Ctrl+A then Ctrl+C, click in the box and press Ctrl+V), or type one model and its price per line. Only ${prog || "these"} prices change; ${mfr || "the company"}’s standard prices stay as they are.`
            : pickMfr === NEW && !known
            ? "Open the new company’s price list (PDF or Excel), press Ctrl+A then Ctrl+C, click in the box and press Ctrl+V. The app reads each hearing aid and its price and guesses its style; if the list has several prices per line, you click BHSC’s price once. You can also type one model and its price per line."
            : howTo(mfr)}</p>
          <textarea aria-label={`${mfr || "New company"}${prog ? ` ${prog}` : ""} price list`} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
            placeholder={typed ? EXAMPLE[mfr] || "Model name  1200" : `Paste the ${mfr} price list here`}
            className="h-[460px] w-full resize-y rounded-[12px] bg-card p-4 font-mono text-[13px] leading-relaxed text-label outline-none shadow-[0_0_0_1px_var(--sep)] focus:shadow-[0_0_0_2px_var(--tint)]" />
        </div>
        <aside aria-label="What the app found" className={cn(card, "grid content-start gap-3 self-start p-5")}>
          <h2 className="text-[18px] font-semibold">What the app found</h2>
          {other && (
            <div className="grid gap-2 rounded-[10px] bg-warn px-3 py-2 text-[14px] leading-snug text-warn-ink">
              <span className="flex gap-2"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />This looks like a {other} list.</span>
              <Capsule variant="tinted" className="h-8 justify-self-start px-3 text-[14px]" onClick={() => setMfr(other)}>Switch to {other}</Capsule>
            </div>
          )}
          {ask && (
            <div className="grid gap-2 rounded-[10px] bg-tint-soft px-3 py-3 text-[14px] leading-snug">
              <b className="text-[15px]">Which one is BHSC’s price?</b>
              <span className="text-label2">On this line from the list, click BHSC’s price (net / invoice / your price). The app remembers it for {mfr}.</span>
              <span className="truncate font-mono text-[12px]">{r.sample.own}</span>
              <span className="flex flex-wrap gap-1.5">
                {r.sample.amts.map((a, k) => <button key={k} type="button" onClick={() => pick(k, r.sample.amts.length)} className="press h-8 rounded-[8px] bg-card px-3 font-semibold tnum shadow-[0_0_0_1px_var(--sep)] hover:shadow-[0_0_0_2px_var(--tint)]">{usd(a)}</button>)}
              </span>
            </div>
          )}
          {!r ? <p className="text-[14px] text-label2">Paste the list on the left and the results show here.</p> : ask ? (
            <p className="text-[14px] text-label2">{r.read} {r.read === 1 ? "line" : "lines"} with prices read. Click BHSC’s price above to see what changes.</p>
          ) : !r.read ? (
            <p className="flex gap-2 rounded-[10px] bg-warn px-3 py-2 text-[14px] leading-snug text-warn-ink"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />No {mfr} hearing aids found in this text. Check that the manufacturer above matches the list.</p>
          ) : (
            <>
              <ul className="grid gap-2.5 text-[15px]">
                {line(true, r.read, `hearing aid ${r.read === 1 ? "line" : "lines"} read`)}
                {!typed && r.total > 0 && line(!lowMatch, `${r.matched} of ${r.total}`, `${mfr} styles matched`, lowMatch)}
                {line(!r.changes.length, r.changes.length, <>{r.changes.length === 1 ? "price" : "prices"} changed{tierMoves > 0 && <span className="text-label2"> ({tierMoves} {tierMoves === 1 ? "moves" : "move"} to a new tier)</span>}</>, r.changes.length > 0)}
                {line(!fresh, fresh, `new ${fresh === 1 ? "model" : "models"} not in the app yet`)}
                {!typed && r.total > 0 && line(!missing.length, missing.length, `${missing.length === 1 ? "model" : "models"} missing from the new list`, missing.length > 0)}
              </ul>
              {!HAS_COSTS && r.changes.length > 0 && <p className="text-[13px] leading-snug text-label2">This copy has no BHSC prices built in, so every price on the list counts as new. The tier on the next screen shows whether the patient price changes.</p>}
              {lowMatch && <p className="text-[13px] leading-snug text-warn-ink">Most models weren’t found. Is this the full {mfr} list, copied with Ctrl+A?</p>}
              {(acc.changes.length > 0 || acc.added.length > 0) && (
                <p className="text-[13px] leading-snug text-label2">Accessories: <b className="text-label">{acc.changes.length}</b> new {acc.changes.length === 1 ? "price" : "prices"}{acc.added.length > 0 && <>, <b className="text-label">{acc.added.length}</b> not in the app yet (tick any to add them on the next screen)</>}. Patient price = BHSC cost × {POLICY.markup}.</p>
              )}
              {extra > 0 && <p className="text-[13px] leading-snug text-label2">{extra} other {extra === 1 ? "line" : "lines"} on the list {extra === 1 ? "isn’t" : "aren’t"} in the app (often accessories). You can tick any that are new hearing aids on the next screen.</p>}
              {r.unclear > 0 && <p className="text-[13px] leading-snug text-label2">{r.unclear} {r.unclear === 1 ? "line fits" : "lines fit"} two models equally, so {r.unclear === 1 ? "it was" : "they were"} left alone — change those by hand if needed.</p>}
              {r.smart && r.rule && !ask && (
                <p className="text-[13px] leading-snug text-label2">
                  {r.total ? "Read by matching model names." : "Read as a new list."} BHSC’s price: {ruleName(r.rule)}{r.auto === "tiers" ? " (it fits the tiers in the app)" : r.auto ? " (it matches the prices in the app)" : ""}.{" "}
                  {r.sample && <button type="button" onClick={() => setChoosing(true)} className="font-semibold text-tint">Change</button>}
                </p>
              )}
              {missing.length > 0 && <p className="text-[13px] leading-snug text-label2">Missing models stay in the app unless you choose to remove them on the next screen.</p>}
            </>
          )}
          <p className="text-[13px] leading-snug text-label2">Only the BHSC price is used. Nothing changes until you review and save.</p>
          <Capsule className="justify-self-start" disabled={!found || ask} onClick={() => onUse([...r.changes, ...r.added, ...missing, ...acc.changes, ...acc.added], prog ? null : mfr, r.smart && !r.auto ? r.rule : null, col)}>
            {ask ? "Pick BHSC’s price first" : r && r.read && !found ? "No changes found"
              : r && !r.changes.length && !fresh && !missing.length && !acc.changes.length ? "No price changes — see accessories" : "Review changes"}<ArrowRight className="h-4 w-4" strokeWidth={2.4} />
          </Capsule>
        </aside>
      </div>
    </>
  );
}

/* ── Step 2b: change one model's price, or add a model by hand ── */
const price = (v) => { const n = parseFloat(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };

function Edit({ count, staged, onBack, onStage, onReview }) {
  const [q, setQ] = useState("");
  const [ask, setAsk] = useState(null);          // the removal waiting for "Are you sure?"
  const [co, setCo] = useState("");
  const [pg, setPg] = useState("");               // the special pricing to remove: "<company>|<program>"
  const [pick, setPick] = useState(null);
  const [cost, setCost] = useState("");
  const [nm, setNm] = useState({ mfr: "Oticon", company: "", prog: "", progName: "", name: "", style: "", fam: "RIC", cost: "" });
  // Add a product: a hearing aid, a company's accessory or charger, or an item for every company (Other)
  const [kind, setKind] = useState("aid");
  const [ac, setAc] = useState({ mfr: "Oticon", name: "", cost: "" });
  const [note, setNote] = useState("");
  const costRef = useRef(null);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? MODELS.filter((m) => words.every((w) => `${m[0]} ${m[1]} ${m[2]} ${programOf(m) || ""}`.toLowerCase().includes(w)))
    .sort((a, b) => a[5] - b[5]).slice(0, 12) : [];
  const c = price(cost), nc = price(nm.cost);
  // a new company typed with the same name as one the app has (any capitals) goes to that one
  const company = nm.company.trim(), known = MFRS.find(([n]) => n.toLowerCase() === company.toLowerCase());
  const nmfr = nm.mfr === NEW ? (known ? known[0] : company) : nm.mfr;
  // special pricing: one of the company's programs, or a new one (a name it already has, any capitals, is that one)
  const progs = nmfr ? programsFor(nmfr) : [], typed = nm.progName.trim();
  const nprog = nm.prog === NEW ? progs.find((x) => x.toLowerCase() === typed.toLowerCase()) || typed : nm.prog || null;
  // shown the way the app shows that manufacturer's styles, so the next pasted list finds it; a special-pricing
  // model carries its program in the style, so it stays apart from the standard model of the same name
  const nstyle = (!nm.style.trim() ? famStyle(nm.fam) : nmfr === "Starkey" ? styleLabel("Starkey", "", nm.style.trim()) : nm.style.trim()) + (nprog ? ` · ${nprog}` : "");
  const nkey = modelKey(nmfr, nm.name.trim(), nstyle);
  const exists = nm.name.trim() && MODELS.some((m) => modelKey(m[0], m[1], m[2]) === nkey);
  const flash = (t) => { setNote(t); setTimeout(() => setNote(""), 4000); };
  const accMfr = kind === "other" ? OTHER_ITEMS : ac.mfr, accName = ac.name.trim(), acost = price(ac.cost);
  const accWord = kind === "charger" ? "charger" : kind === "acc" ? "accessory" : "item";
  const accKey = `acc|${accMfr}|${accName}`;
  const accExists = !!accName && ((ADDONS[accMfr] || []).some(([n]) => n.toLowerCase() === accName.toLowerCase())
    || staged.some((x) => x.type === "accNew" && x.key.toLowerCase() === accKey.toLowerCase()));
  const addAccessory = () => {
    onStage([{ type: "accNew", key: accKey, mfr: accMfr, name: accName, cost: acost, newPrice: accessoryPrice(acost), add: true, ...(kind === "other" ? {} : { kind: kind === "charger" ? "charger" : "accessory" }) }]);
    flash(`${accName} added to the changes.`);
    setAc((p) => ({ ...p, name: "", cost: "" }));
  };

  const setPrice = () => {
    const m = pick;
    onStage([{ type: "price", key: modelKey(m[0], m[1], m[2]), mfr: m[0], name: m[1], style: m[2], fam: m[3], older: !!m[5], oldCost: m[7], newCost: c, oldTier: m[4], newTier: tierFor(c) }]);
    flash(`${m[1]} · ${m[2]}: new price added to the changes.`);
    setPick(null); setCost(""); setQ("");
  };
  const gone = new Set(staged.filter(removing).map((x) => x.key));
  const removal = (m, company, program) => ({ type: "remove", key: modelKey(m[0], m[1], m[2]), mfr: m[0], name: m[1], style: m[2], fam: m[3], oldCost: m[7], oldTier: m[4], company, program });
  const coModels = co ? MODELS.filter((m) => m[0] === co) : [];
  const allProgs = MFRS.flatMap(([n]) => programsFor(n).map((x) => [n, x]));
  const [pgMfr, pgName] = pg ? pg.split("|") : [];
  const pgModels = pg ? MODELS.filter((m) => m[0] === pgMfr && programOf(m) === pgName) : [];
  const removeProgram = () => { onStage(pgModels.map((m) => removal(m, undefined, `${pgMfr} ${pgName}`))); flash(`${pgMfr} ${pgName} and its ${pgModels.length} ${pgModels.length === 1 ? "model" : "models"} will be removed when you save.`); setPg(""); setAsk(null); };
  const removeModel = (m) => { onStage([removal(m)]); flash(`${m[1]} · ${m[2]} will be removed when you save.`); setPick(null); setQ(""); setAsk(null); };
  const removeCompany = () => { onStage(coModels.map((m) => removal(m, co))); flash(`${co} and its ${coModels.length} models will be removed when you save.`); setCo(""); setAsk(null); };
  const addModel = () => {
    onStage([{ type: "new", key: nkey, mfr: nmfr, name: nm.name.trim(), style: nstyle, fam: nm.fam, prog: nprog || undefined, autoStyle: !nm.style.trim(), newCost: nc, newTier: tierFor(nc), add: true }]);
    flash(`${nm.name.trim()} added to the changes.`);
    setNm((p) => ({ ...p, name: "", style: "", cost: "" }));
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3 px-1">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-[15px] font-semibold text-tint"><ArrowLeft className="h-4 w-4" strokeWidth={2.4} />Back</button>
        <Capsule className="h-10 px-4 text-[15px]" disabled={!count} onClick={onReview}>
          Review & save{count > 0 && ` (${count})`}<ArrowRight className="h-4 w-4" strokeWidth={2.4} />
        </Capsule>
      </div>
      {note && <p role="status" className="flex items-center gap-2 rounded-[10px] bg-ok px-3 py-2 text-[14px] font-semibold text-ok-ink"><Check className="h-4 w-4" strokeWidth={3} />{note}</p>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section aria-label="Change a price" className={cn(card, "grid content-start gap-3 p-5")}>
          <h2 className="text-[18px] font-semibold">Change a price</h2>
          <SearchField value={q} onChange={(v) => { setQ(v); setPick(null); }} placeholder="Search, e.g. Intent 2 or Omega 24" />
          {!words.length && <p className="text-[14px] leading-snug text-label2">Type part of the model’s name to find it, then enter its new BHSC price. The tier and patient prices update by themselves.</p>}
          {words.length > 0 && !hits.length && <p className="text-[14px] text-label2">No models match. To add a new one, use “Add a product”.</p>}
          {hits.length > 0 && !pick && (
            <ul className="-mx-1 grid">
              {hits.map((m) => (
                <li key={modelKey(m[0], m[1], m[2])}>
                  <button type="button" onClick={() => { setPick(m); setCost(""); setTimeout(() => costRef.current?.focus(), 0); }}
                    className="press flex w-full items-baseline gap-3 rounded-[8px] px-2 py-1.5 text-left text-[14px] hover:bg-fill">
                    <span className="min-w-0 flex-1 truncate"><b className="text-[15px]">{m[1]}</b> <span className="text-label2">· {m[2]} · {m[0]}{m[5] ? " · older list" : ""}</span>{programOf(m) && <span className="ml-1.5 rounded-full bg-tint-soft px-1.5 py-0.5 text-[11px] font-semibold text-tint">{programOf(m)}</span>}{gone.has(modelKey(m[0], m[1], m[2])) && <span className="ml-1.5 rounded-full bg-warn px-1.5 py-0.5 text-[11px] font-semibold text-warn-ink">to be removed</span>}</span>
                    <span className="shrink-0 text-[13px] text-label2">Tier {m[4]}</span>
                    <span className="tnum w-[5.5rem] shrink-0 text-right font-semibold">{usd(m[7])}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {pick && (
            <div className="grid gap-3 rounded-[10px] bg-fill p-4">
              <div className="text-[15px]"><b>{pick[0]} {pick[1]}</b> <span className="text-label2">· {pick[2]}</span>{programOf(pick) && <span className="ml-1.5 rounded-full bg-tint-soft px-1.5 py-0.5 text-[11px] font-semibold text-tint">{programOf(pick)}</span>}</div>
              <div className="text-[14px] text-label2">Now: <b className="tnum text-label">{usd(pick[7])}</b> · Tier {pick[4]} · patients pay {patient(pick[4])}</div>
              <label className="grid gap-1 text-[13px] font-semibold text-label2">New BHSC price (per aid)
                <input ref={costRef} inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="$0.00" className={cn(input, "bg-card")} />
              </label>
              {c && <div className="text-[14px]">New: Tier <b>{tierFor(c)}</b>{tierFor(c) !== pick[4] && <span className="text-warn-ink"> (was {pick[4]})</span>} · patients pay <b>{patient(tierFor(c))}</b></div>}
              <div className="flex gap-2">
                <Capsule className="h-10 px-4 text-[15px]" disabled={!c} onClick={setPrice}>Use this price</Capsule>
                <Capsule variant="plain" className="h-10 px-3 text-[15px]" onClick={() => setPick(null)}>Cancel</Capsule>
                <Capsule variant="plain" className="ml-auto h-10 px-3 text-[15px] text-bad" onClick={() => setAsk({ model: pick })}><Trash2 className="h-4 w-4" strokeWidth={2.2} />Remove this model</Capsule>
              </div>
            </div>
          )}
        </section>

        <section aria-label="Add a product" className={cn(card, "grid content-start gap-3 p-5")}>
          <h2 className="text-[18px] font-semibold">Add a product</h2>
          <Pills label="Product" value={kind} onChange={setKind}
            options={[{ value: "aid", label: "Hearing aid" }, { value: "acc", label: "Accessory", title: "A manufacturer's accessory, e.g. a TV streamer or remote" }, { value: "charger", label: "Charger", title: "A manufacturer's charger" }, { value: "other", label: "Other", title: "An item for every manufacturer, e.g. batteries or a cleaning kit" }]} />
          {kind === "aid" ? (<>
          <Pills label="Manufacturer" value={nm.mfr} onChange={(v) => setNm((p) => ({ ...p, mfr: v, prog: "" }))}
            options={[...MFRS.map(([n]) => ({ value: n, label: n })), { value: NEW, label: "+ New company", title: "A manufacturer the app doesn’t have yet" }]} />
          {nm.mfr === NEW && (
            <label className="grid gap-1 text-[13px] font-semibold text-label2">Company name
              <input value={nm.company} onChange={(e) => setNm((p) => ({ ...p, company: e.target.value }))} placeholder="e.g. Widex" autoFocus className={input} />
              <span className="font-normal text-label3">{known ? `${known[0]} is already in the app; the model is added there.` : "The company gets its own button everywhere in the app once you save."}</span>
            </label>
          )}
          <Pills label="Pricing" value={nm.prog} onChange={(v) => setNm((p) => ({ ...p, prog: v }))}
            options={[{ value: "", label: "Standard" }, ...progs.map((x) => ({ value: x, label: x })), { value: NEW, label: "+ New special pricing", title: "A program with its own prices, e.g. VA pricing" }]} />
          {nm.prog === NEW && (
            <label className="grid gap-1 text-[13px] font-semibold text-label2">Special pricing name
              <input value={nm.progName} onChange={(e) => setNm((p) => ({ ...p, progName: e.target.value }))} placeholder="e.g. VA pricing" autoFocus className={input} />
              <span className="font-normal text-label3">{nprog && progs.includes(nprog) ? `${nmfr} already has ${nprog}; the model is added there.` : `It gets its own choice under ${nmfr || "the company"} (Pricing: Standard | ${typed || "this name"}) once you save.`}</span>
            </label>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-[13px] font-semibold text-label2">Model name
              <input value={nm.name} onChange={(e) => setNm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Intent 5" className={input} />
            </label>
            <label className="grid gap-1 text-[13px] font-semibold text-label2">Style (as on the price list)
              <input value={nm.style} onChange={(e) => setNm((p) => ({ ...p, style: e.target.value }))} placeholder="e.g. miniRITE R" className={input} />
            </label>
          </div>
          <Pills label="Type" value={nm.fam} onChange={(v) => setNm((p) => ({ ...p, fam: v }))}
            options={FAMILIES.map((f) => ({ value: f, label: FAM_LABEL[f] || f, title: f === "CUSTOM" ? "ITE, ITC, CIC and IIC" : f === "ALL" ? "One price for every style" : undefined }))} />
          <label className="grid gap-1 text-[13px] font-semibold text-label2">BHSC price (per aid)
            <input inputMode="decimal" value={nm.cost} onChange={(e) => setNm((p) => ({ ...p, cost: e.target.value }))} placeholder="$0.00" className={input} />
          </label>
          {nc && <div className="text-[14px]">Tier <b>{tierFor(nc)}</b> · patients pay <b>{patient(tierFor(nc))}</b> (one aid / two aids)</div>}
          {exists && <p className="text-[13px] text-warn-ink">This model is already in the app — change its price on the left.</p>}
          <Capsule className="h-10 justify-self-start px-4 text-[15px]" disabled={!nm.name.trim() || !nc || exists || !nmfr || (nm.prog === NEW && !typed)} onClick={addModel}><Plus className="h-4 w-4" strokeWidth={2.4} />Add model</Capsule>
          <p className="text-[12px] leading-snug text-label3">“Type” decides where it shows when choosing a hearing aid and which billing code the contract uses.</p>
          </>) : (<>
          {kind !== "other" && (
            <Pills label="Manufacturer" value={ac.mfr} onChange={(v) => setAc((p) => ({ ...p, mfr: v }))} options={MFRS.map(([n]) => ({ value: n, label: n }))} />
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-[13px] font-semibold text-label2">Name
              <input value={ac.name} onChange={(e) => setAc((p) => ({ ...p, name: e.target.value }))} placeholder={kind === "charger" ? "e.g. Charger Plus" : kind === "acc" ? "e.g. TV Streamer" : "e.g. Batteries (pack of 60)"} className={input} />
            </label>
            <label className="grid gap-1 text-[13px] font-semibold text-label2">BHSC cost
              <input inputMode="decimal" value={ac.cost} onChange={(e) => setAc((p) => ({ ...p, cost: e.target.value }))} placeholder="$0.00" className={input} />
            </label>
          </div>
          {acost && <div className="text-[14px]">Patients pay <b>{money(accessoryPrice(acost))}</b> <span className="text-label2">(BHSC cost × {POLICY.markup})</span></div>}
          {accExists && <p className="text-[13px] text-warn-ink">{kind === "other" ? "There’s already an item with this name." : `${ac.mfr} already has a charger or accessory with this name.`}</p>}
          <Capsule className="h-10 justify-self-start px-4 text-[15px]" disabled={!accName || !acost || accExists} onClick={addAccessory}><Plus className="h-4 w-4" strokeWidth={2.4} />{`Add ${accWord}`}</Capsule>
          <p className="text-[12px] leading-snug text-label3">{kind === "other"
            ? "Other items show in the accessory list of every estimate, whatever the manufacturer."
            : `It shows under ${ac.mfr} ${kind === "charger" ? "chargers" : "accessories"} when adding accessories to an estimate.`}</p>
          </>)}
        </section>
      </div>

      <section aria-label="Remove a company" className={cn(card, "flex flex-wrap items-center gap-x-5 gap-y-3 p-5")}>
        <div className="min-w-0 basis-64">
          <h2 className="text-[18px] font-semibold">Remove a company</h2>
          <p className="text-[13px] leading-snug text-label2">BHSC stops carrying a manufacturer: it and all its models come out of the app.</p>
        </div>
        <Pills aria="Company to remove" value={co} onChange={setCo} options={MFRS.map(([n]) => ({ value: n, label: n }))} />
        <Capsule variant="tinted" className="ml-auto h-10 px-4 text-[15px] text-bad" disabled={!co} onClick={() => setAsk({ company: co })}>
          <Trash2 className="h-4 w-4" strokeWidth={2.2} />{co ? `Remove ${co}` : "Remove…"}
        </Capsule>
      </section>

      {allProgs.length > 0 && (
        <section aria-label="Remove special pricing" className={cn(card, "flex flex-wrap items-center gap-x-5 gap-y-3 p-5")}>
          <div className="min-w-0 basis-64">
            <h2 className="text-[18px] font-semibold">Remove special pricing</h2>
            <p className="text-[13px] leading-snug text-label2">A program ends: its prices and models come out; the company’s standard models stay.</p>
          </div>
          <Pills aria="Special pricing to remove" value={pg} onChange={setPg} options={allProgs.map(([n, x]) => ({ value: `${n}|${x}`, label: `${n} · ${x}` }))} />
          <Capsule variant="tinted" className="ml-auto h-10 px-4 text-[15px] text-bad" disabled={!pg} onClick={() => setAsk({ program: pg })}>
            <Trash2 className="h-4 w-4" strokeWidth={2.2} />{pg ? `Remove ${pgName}` : "Remove…"}
          </Capsule>
        </section>
      )}

      <Confirm open={!!ask?.model} danger confirmLabel="Remove model" onCancel={() => setAsk(null)} onConfirm={() => removeModel(ask.model)}
        title={ask?.model ? `Remove ${ask.model[0]} ${ask.model[1]} · ${ask.model[2]}?` : ""}>
        <p>It won’t show in estimates, comparisons or the price list once the updated app is saved and installed.</p>
        <p>You can still undo it on the review screen before saving.</p>
      </Confirm>
      <Confirm open={!!ask?.program} danger confirmLabel={`Remove ${pgName || ""}`} onCancel={() => setAsk(null)} onConfirm={removeProgram}
        title={ask?.program ? `Remove ${pgMfr} ${pgName} and its ${pgModels.length} ${pgModels.length === 1 ? "model" : "models"}?` : ""}>
        <p>Its prices come out of the app, and {pgMfr}’s Pricing choice no longer offers it. {pgMfr}’s standard models stay.</p>
        <p>You can still undo it on the review screen before saving.</p>
      </Confirm>
      <Confirm open={!!ask?.company} danger confirmLabel={`Remove ${ask?.company || ""}`} onCancel={() => setAsk(null)} onConfirm={removeCompany}
        title={ask?.company ? `Remove ${ask.company} and all ${coModels.length} of its models?` : ""}>
        <p>{ask?.company} and every {ask?.company} hearing aid come out of the app: estimates, comparisons, the price list and Update prices.</p>
        <p>You can still undo it on the review screen before saving. To bring it back later, add its models again (or paste its list under “+ New company”).</p>
      </Confirm>
    </>
  );
}

/* ── Step 3: review & save ── */
/* What changed in BHSC prices & fees: [label, before, after] */
const pairF = (x) => (x ? `${money(x[0])} / ${money(x[1])}` : "—");
function policyDiff(a, b) {
  const out = [], d = (label, x, y, f = money) => { if (JSON.stringify(x) !== JSON.stringify(y)) out.push([label, x == null ? "—" : f(x), y == null ? "—" : f(y)]); };
  d("Year", a.year, b.year, String);
  for (let i = 0; i < Math.max(a.tiers.length, b.tiers.length); i++) {
    d(`Tier ${i + 1} · patient price one / two aids`, a.tiers[i], b.tiers[i], pairF);
    d(`Tier ${i + 1} · BHSC cost from`, a.bands[i], b.bands[i]);
  }
  d("Fitting, orientation & dispense · one / two aids", a.fit, b.fit, pairF);
  d("Shipping & handling", a.ship, b.ship);
  d("Earmolds · one / two", a.molds, b.molds, pairF);
  d("Accessory price (BHSC cost ×)", a.markup, b.markup, String);
  d("Follow-up visits included", a.visits, b.visits, String);
  d("LACE AI from tier", a.laceFrom, b.laceFrom, String);
  d("Fitting codes V5020 / V5011 / 92594", a.codes, b.codes, (c) => c.map(money).join(" / "));
  d("On a return, BHSC keeps", a.returnKeep, b.returnKeep, pct);
  d("Return service fee · one / two aids", a.serviceFee, b.serviceFee, pairF);
  return out;
}

function Review({ staged, setStaged, pin, onDropPin, onMore, onSave }) {
  const [showQuiet, setShowQuiet] = useState(false);
  const [sure, setSure] = useState(false);
  const [styling, setStyling] = useState(null);    // the new model whose style buttons are open
  const [flashKey, setFlashKey] = useState(null);  // a line just switched to another type lights up for a moment
  const lit = (k) => { setFlashKey(k); setTimeout(() => setFlashKey((x) => (x === k ? null : x)), 1500); };         // "Save and remove …?" before a save that removes anything
  const drop = (key) => setStaged((p) => p.filter((c) => c.key !== key));
  const patch = (key, v) => setStaged((p) => p.map((c) => (c.key === key ? { ...c, ...v } : c)));
  // a new model's style follows its type unless one was typed in
  const setType = (c, fam) => patch(c.key, c.autoStyle ? { fam, style: famStyle(fam), key: modelKey(c.mfr, c.name, famStyle(fam)) } : { fam });
  // a new line can also be an accessory or charger (that company's list) or an Other item (every company), and back
  const KIND_OPTS = [{ value: "ACC", label: "Accessory" }, { value: "CHARGER", label: "Charger" }, { value: "OTHER", label: "Other" }];
  const kindVal = (c) => (c.mfr === OTHER_ITEMS ? "OTHER" : addonKind([c.name, 0, c.kind]) === "charger" ? "CHARGER" : "ACC");
  const famOpts = FAMILIES.map((f) => ({ value: f, label: FAM_LABEL[f] || f }));
  // a new line stays in the section it was first shown in (New models, or Accessories and chargers) whatever its type becomes
  const sec = (c) => c.section || (c.type === "new" ? "models" : "acc");
  const retype = (c, v) => {
    const keep = { section: sec(c), ...(c.quiet ? { quiet: true } : {}) };
    if (c.type === "new" && FAMILIES.includes(v)) { setType(c, v); lit(c.autoStyle ? modelKey(c.mfr, c.name, famStyle(v)) : c.key); return; }
    const home = c.type === "new" ? c.mfr : c.homeMfr || (c.mfr !== OTHER_ITEMS ? c.mfr : null);
    const cost = c.type === "new" ? c.newCost : c.cost;
    const next = FAMILIES.includes(v)
      ? { type: "new", key: modelKey(home, c.name, famStyle(v)), mfr: home, name: c.name, style: famStyle(v), fam: v, autoStyle: true, newCost: cost, newTier: tierFor(cost), add: true }
      : { type: "accNew", key: `acc|${v === "OTHER" ? OTHER_ITEMS : home}|${c.name}`, mfr: v === "OTHER" ? OTHER_ITEMS : home, name: c.name, cost, newPrice: accessoryPrice(cost), add: true, homeMfr: home,
          ...(v === "OTHER" ? {} : { kind: v === "CHARGER" ? "charger" : "accessory" }) };
    Object.assign(next, keep);
    // a charger ↔ accessory switch keeps the same row (same key): just set its kind
    if (c.type === "accNew" && next.key === c.key) { patch(c.key, { kind: next.kind, add: true }); lit(c.key); return; }
    // the switched line takes its new type where it stands; the same line read the other way (a model and an accessory) is dropped
    const homeOf = (x) => (x.type === "new" ? x.mfr : x.homeMfr || x.mfr), nm = c.name.toLowerCase();
    const twin = (x) => x.key === next.key || ((x.type === "new" || x.type === "accNew") && x.name.toLowerCase() === nm && homeOf(x) === home);
    setStaged((p) => p.filter((x) => x === c || !twin(x)).map((x) => (x === c ? next : x)));
    lit(next.key);
  };
  const prices = staged.filter((c) => c.type === "price"), added = staged.filter((c) => c.type === "new"), missing = staged.filter((c) => c.type === "missing");
  // lines of a list the app didn't recognise (often accessories) wait, folded, for a tick
  const isLine = (c) => c.type === "new" || c.type === "accNew";
  const modelLines = staged.filter((c) => isLine(c) && sec(c) === "models"), accLines = staged.filter((c) => isLine(c) && sec(c) === "acc");
  const fresh = modelLines.filter((c) => !c.quiet), quiet = modelLines.filter((c) => c.quiet);
  const pol = staged.find((c) => c.type === "policy"), diffs = pol ? policyDiff(POLICY, pol.policy) : [];
  const retiered = pol && HAS_COSTS && JSON.stringify(pol.policy.bands) !== JSON.stringify(POLICY.bands)
    ? MODELS.filter((m) => m[7] != null && !m[5] && pol.policy.bands.reduce((t, lo, i) => (m[7] >= lo ? i + 1 : t), 1) !== m[4]).length : 0;
  const tickAll = (list, on) => setStaged((p) => p.map((c) => (list.includes(c) ? { ...c, add: on } : c)));
  const accChanges = staged.filter((c) => c.type === "acc"), accNew = staged.filter((c) => c.type === "accNew");
  const tierMoves = prices.filter((c) => c.newTier !== c.oldTier).length;
  const removes = staged.filter((c) => c.type === "remove");
  const removed = missing.filter((c) => c.remove).length + removes.length;
  // a removed company or special pricing is one row; single models are a row each
  const goneCos = [...new Set(removes.filter((c) => c.company || c.program).map((c) => c.company || c.program))];
  const goneModels = removes.filter((c) => !c.company && !c.program);
  const groupOf = (g) => removes.filter((c) => (c.company || c.program) === g);
  const groupText = (g) => { const n = groupOf(g).length; return `— the ${groupOf(g)[0]?.company ? "company" : "special pricing"} and ${n === 1 ? "its 1 model" : `all ${n} of its models`}`; };
  const dropAll = (keys) => setStaged((p) => p.filter((c) => !keys.includes(c.key)));
  const removing = staged.filter((c) => c.type === "remove" || (c.type === "missing" && c.remove));
  const save = () => (removing.length ? setSure(true) : onSave());
  const chip = (n, label, cls) => <span className={cn("inline-flex h-9 items-center gap-1 rounded-full bg-card px-3.5 text-[15px] shadow-[0_0_0_1px_var(--sep)]", cls)}><b className="tnum">{n}</b>{label}</span>;
  const head = "whitespace-nowrap px-4 pb-2 pt-3 text-[12px] font-semibold uppercase tracking-[0.03em] text-label2";
  const cell = "border-t border-sep px-4 py-2.5 align-middle";
  const nameCell = (c) => <td className={cell}><b className="text-[15px]">{c.name}</b> <span className="text-[14px] text-label2">· {c.style}</span><div className="text-[12px] text-label3">{c.mfr}{c.older ? " · was on an older list" : ""}</div></td>;
  const empty = !staged.length && !pin, none = !staged.some(counts) && !pin;
  // one line of a pasted list, drawn by its current type wherever it stands
  const modelRow = (c) => (
    <tr key={c.key} className={cn("transition-colors duration-700", !c.add && "opacity-50", flashKey === c.key && "bg-tint-soft")}>
      <td className={cell}><b className="text-[15px]">{c.name}</b> <button type="button" tabIndex={-1} title="Change the type" onClick={() => setStyling(c.key)} className="text-[14px] text-label2 hover:text-tint">· {c.style}</button>
        <div className="mt-1 flex flex-wrap items-center gap-1 text-[12px] text-label3">
          {MFRS.some(([n]) => n === c.mfr) ? c.mfr : <b className="text-tint">New company: {c.mfr}</b>} ·
          {styling === c.key ? (
            <Pills aria={`Type for ${c.name}`} value={c.fam} onChange={(v) => { retype(c, v); setStyling(null); }}
              options={[...famOpts, ...KIND_OPTS]} className="[&_button]:h-6 [&_button]:px-1.5 [&_button]:text-[12px]" />
          ) : (
            <>Style <b className="text-label2">{c.fam === "ALL" ? "all styles (shows under every style)" : FAM_LABEL[c.fam] || c.fam}</b>
              <button type="button" aria-label={`Change style of ${c.name}`} onClick={() => setStyling(c.key)} className="font-semibold text-tint">Change</button></>
          )}
        </div>
      </td>
      <td className={cn(cell, "tnum")}><b className="text-[15px]">{usd(c.newCost)}</b></td>
      <td className={cell}><span className="whitespace-nowrap rounded-full bg-tint-soft px-2.5 py-1 text-[13px] font-semibold text-tint">Tier {c.newTier}</span></td>
      <td className={cn(cell, "tnum whitespace-nowrap text-right")}>{patient(c.newTier)}</td>
      <td className={cn(cell, "text-right")}>
        <label className="inline-flex items-center gap-2 font-semibold text-tint">
          <input type="checkbox" checked={c.add} onChange={(e) => patch(c.key, { add: e.target.checked })} className="h-4 w-4 accent-[var(--tint)]" />Add
        </label>
      </td>
    </tr>
  );
  const accRow = (c) => (
    <tr key={c.key} className={cn("transition-colors duration-700", !c.add && "opacity-50", flashKey === c.key && "bg-tint-soft")}>
      <td className={cell}><b className="text-[15px]">{c.name}</b>
        <div className="mt-1 flex flex-wrap items-center gap-1 text-[12px] text-label3">
          {styling === c.key ? (
            <Pills aria={`Type for ${c.name}`} value={kindVal(c)} onChange={(v) => { retype(c, v); setStyling(null); }}
              options={[...KIND_OPTS, ...((c.homeMfr || c.mfr !== OTHER_ITEMS) ? famOpts : [])]} className="[&_button]:h-6 [&_button]:px-1.5 [&_button]:text-[12px]" />
          ) : (
            <><button type="button" tabIndex={-1} title="Change the type" onClick={() => setStyling(c.key)} className="hover:text-tint">{c.mfr === OTHER_ITEMS ? "Other item" : `${c.mfr} · new ${kindVal(c) === "CHARGER" ? "charger" : "accessory"}`}</button> ·
              <button type="button" aria-label={`Change type of ${c.name}`} onClick={() => setStyling(c.key)} className="font-semibold text-tint">Change</button></>
          )}
        </div>
      </td>
      <td className={cn(cell, "tnum whitespace-nowrap")}>{usd(c.cost)}</td>
      <td className={cell} />
      <td className={cn(cell, "tnum whitespace-nowrap text-right")}>{money(c.newPrice)}</td>
      <td className={cn(cell, "text-right")}>
        <label className="inline-flex items-center gap-2 font-semibold text-tint">
          <input type="checkbox" checked={c.add} onChange={(e) => patch(c.key, { add: e.target.checked })} className="h-4 w-4 accent-[var(--tint)]" />Add
        </label>
      </td>
    </tr>
  );
  const lineRow = (c) => (c.type === "new" ? modelRow(c) : accRow(c));

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {chip(prices.length, prices.length === 1 ? " price change" : " price changes")}
        {chip(tierMoves, tierMoves === 1 ? " tier change" : " tier changes", tierMoves && "text-warn-ink")}
        {chip(added.filter((c) => c.add).length, added.filter((c) => c.add).length === 1 ? " new model" : " new models", "text-tint")}
        {chip(removed, " removed")}
        {pol && chip(diffs.length, diffs.length === 1 ? " price or fee change" : " price & fee changes", "text-tint")}
        {(accChanges.length > 0 || accNew.some((c) => c.add)) && chip(accChanges.length + accNew.filter((c) => c.add).length, " accessory changes")}
      </div>

      {empty ? <p className={cn(card, "px-4 py-8 text-center text-[15px] text-label2")}>No changes yet. Paste a price list or edit a model first.</p> : (
        <div className={cn(card, "overflow-x-auto")}>
          <table className="w-full min-w-[760px] border-collapse text-left text-[14px]">
            <thead><tr>
              <th className={head}>Model</th><th className={head}>BHSC price</th><th className={head}>Tier</th>
              <th className={cn(head, "text-right")}>Patient price · one aid / two aids</th><th className={head}><span className="sr-only">Action</span></th>
            </tr></thead>
            <tbody>
              {prices.map((c) => {
                const moved = c.newTier !== c.oldTier;
                return (
                  <tr key={c.key}>
                    {nameCell(c)}
                    <td className={cn(cell, "tnum whitespace-nowrap")}><s className="text-label3">{usd(c.oldCost)}</s> <span className="text-label3">→</span> <b className="text-[15px]">{usd(c.newCost)}</b></td>
                    <td className={cell}><span className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-semibold", moved ? "bg-warn text-warn-ink" : "bg-fill text-label2")}>{moved ? `Tier ${c.oldTier} → Tier ${c.newTier}` : `Stays Tier ${c.newTier}`}</span></td>
                    <td className={cn(cell, "tnum whitespace-nowrap text-right")}>{moved ? <><s className="text-label3">{patient(c.oldTier)}</s> → <b>{patient(c.newTier)}</b></> : <span className="text-label2">{patient(c.newTier)} (no change)</span>}</td>
                    <td className={cn(cell, "text-right")}><button type="button" onClick={() => drop(c.key)} className="font-semibold text-tint">Undo</button></td>
                  </tr>
                );
              })}
              {pol && (
                <tr><td colSpan={4} className={cn(head, "border-t border-sep pt-4")}>BHSC prices & fees{retiered > 0 && <span className="normal-case tracking-normal text-warn-ink"> — {retiered} hearing aids move to a different tier</span>}</td>
                  <td className={cn(cell, "border-t-0 text-right")}><button type="button" onClick={() => drop("policy")} className="font-semibold text-tint">Undo</button></td></tr>
              )}
              {diffs.map(([label, a, b]) => (
                <tr key={label}><td className={cn(cell, "text-[15px]")}>{label}</td>
                  <td colSpan={4} className={cn(cell, "tnum")}><s className="text-label3">{a}</s> <span className="text-label3">→</span> <b className="text-[15px]">{b}</b></td></tr>
              ))}
              {fresh.length > 0 && (
                <tr><td colSpan={4} className={cn(head, "border-t border-sep pt-4")}>New models</td>
                  <td className={cn(cell, "border-t-0 whitespace-nowrap text-right text-[13px]")}>
                    <button type="button" onClick={() => tickAll(fresh, true)} className="font-semibold text-tint">Tick all</button> · <button type="button" onClick={() => tickAll(fresh, false)} className="font-semibold text-tint">None</button>
                  </td></tr>
              )}
              {quiet.length > 0 && (
                <tr><td colSpan={5} className={cn(cell, "text-[14px]")}>
                  <button type="button" onClick={() => setShowQuiet((v) => !v)} className="font-semibold text-tint">{showQuiet ? "Hide" : "Show"} {quiet.length} other {quiet.length === 1 ? "line" : "lines"} from the list that {quiet.length === 1 ? "isn’t" : "aren’t"} in the app</button>
                  <span className="text-label2"> — often accessories; tick any that are new hearing aids.{quiet.some((c) => c.add) ? ` ${quiet.filter((c) => c.add).length} ticked.` : ""}</span>
                </td></tr>
              )}
              {[...fresh, ...(showQuiet ? quiet : [])].map(lineRow)}
              {missing.length > 0 && <tr><td colSpan={5} className={cn(head, "border-t border-sep pt-4")}>Not on the new list <span className="normal-case tracking-normal text-label3">— kept unless you remove them</span></td></tr>}
              {missing.map((c) => (
                <tr key={c.key} className={cn(c.remove && "opacity-60")}>
                  {nameCell(c)}
                  <td className={cn(cell, "tnum")}>{usd(c.oldCost)}</td>
                  <td className={cell}><span className="text-[13px] text-label2">Tier {c.oldTier}</span></td>
                  <td className={cn(cell, "tnum text-right text-label2")}>{patient(c.oldTier)}</td>
                  <td className={cn(cell, "text-right")}>
                    <Pills aria={`Keep or remove ${c.name}`} value={c.remove ? "remove" : "keep"} onChange={(v) => patch(c.key, { remove: v === "remove" })}
                      options={[{ value: "keep", label: "Keep" }, { value: "remove", label: "Remove" }]} className="justify-end [&_[role=radiogroup]]:flex-nowrap [&_button]:h-7 [&_button]:text-[13px]" />
                  </td>
                </tr>
              ))}
              {(accChanges.length > 0 || accLines.length > 0) && (
                <tr><td colSpan={4} className={cn(head, "border-t border-sep pt-4")}>Accessories and chargers <span className="normal-case tracking-normal text-label3">— patient price = BHSC cost × {POLICY.markup}</span></td>
                  <td className={cn(cell, "border-t-0 whitespace-nowrap text-right text-[13px]")}>{accLines.length > 0 && <>
                    <button type="button" onClick={() => tickAll(accLines, true)} className="font-semibold text-tint">Tick all</button> · <button type="button" onClick={() => tickAll(accLines, false)} className="font-semibold text-tint">None</button></>}
                  </td></tr>
              )}
              {accChanges.map((c) => (
                <tr key={c.key}>
                  <td className={cell}><b className="text-[15px]">{c.name}</b><div className="text-[12px] text-label3">{c.mfr} · {addonKind([c.name, 0, c.kind])}</div></td>
                  <td className={cn(cell, "tnum whitespace-nowrap")}>{usd(c.cost)}</td>
                  <td className={cell} />
                  <td className={cn(cell, "tnum whitespace-nowrap text-right")}><s className="text-label3">{money(c.oldPrice)}</s> → <b>{money(c.newPrice)}</b></td>
                  <td className={cn(cell, "text-right")}><button type="button" onClick={() => drop(c.key)} className="font-semibold text-tint">Undo</button></td>
                </tr>
              ))}
              {accLines.map(lineRow)}
              {removes.length > 0 && <tr><td colSpan={5} className={cn(head, "border-t border-sep pt-4")}>Removed from the app</td></tr>}
              {goneCos.map((co) => {
                const list = groupOf(co);
                return (
                  <tr key={`co-${co}`}><td colSpan={4} className={cn(cell, "text-[15px]")}><Trash2 className="mr-2 inline h-4 w-4 text-bad" strokeWidth={2.2} /><b>{co}</b> <span className="text-label2">{groupText(co)}</span></td>
                    <td className={cn(cell, "text-right")}><button type="button" onClick={() => dropAll(list.map((c) => c.key))} className="font-semibold text-tint">Undo</button></td></tr>
                );
              })}
              {goneModels.map((c) => (
                <tr key={c.key}>
                  {nameCell(c)}
                  <td className={cn(cell, "tnum text-label2")}>{usd(c.oldCost)}</td>
                  <td className={cell}><span className="text-[13px] text-label2">Tier {c.oldTier}</span></td>
                  <td className={cn(cell, "text-right text-[13px] font-semibold text-bad")}>Removed</td>
                  <td className={cn(cell, "text-right")}><button type="button" onClick={() => drop(c.key)} className="font-semibold text-tint">Undo</button></td>
                </tr>
              ))}
              {pin && (
                <tr><td colSpan={4} className={cn(cell, "text-[15px]")}><KeyRound className="mr-2 inline h-4 w-4 text-tint" strokeWidth={2.4} /><b>Admin PIN</b> <span className="text-label2">changes to the new PIN</span></td>
                  <td className={cn(cell, "text-right")}><button type="button" onClick={onDropPin} className="font-semibold text-tint">Undo</button></td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className={cn(card, "flex flex-wrap items-center gap-4 p-5")}>
        <div className="min-w-0 flex-1 basis-80 text-[14px] leading-snug text-label2">
          <b className="text-[15px] text-label">Nothing changes until you save.</b><br />
          Saving downloads an updated copy of the app — <b className="text-label">{FILE}</b> — with the new prices. Give it to IT to replace the current file.
        </div>
        <Capsule variant="tinted" onClick={onMore}><Plus className="h-[18px] w-[18px]" strokeWidth={2.4} />More changes</Capsule>
        <Capsule disabled={none} onClick={save}><Download className="h-[18px] w-[18px]" strokeWidth={2.4} />Save updated app</Capsule>
      </div>
      <Confirm open={sure} danger confirmLabel="Save and remove" onCancel={() => setSure(false)} onConfirm={() => { setSure(false); onSave(); }}
        title="Remove these from the app for good?">
        <ul className="list-disc pl-5 text-label">
          {goneCos.map((co) => <li key={co}><b>{co}</b> {groupText(co)}</li>)}
          {removing.filter((c) => !c.company && !c.program).slice(0, 6).map((c) => <li key={c.key}>{c.mfr} {c.name} · {c.style}</li>)}
          {removing.filter((c) => !c.company && !c.program).length > 6 && <li>and {removing.filter((c) => !c.company && !c.program).length - 6} more models</li>}
        </ul>
        <p>Once IT installs the saved app, the only way back is the previous file or adding them again. Your other changes are saved too.</p>
      </Confirm>
    </>
  );
}

function Saved({ onDone }) {
  return (
    <div className={cn(card, "mx-auto mt-2 grid w-full max-w-xl gap-3 p-6 text-center")}>
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-ok text-ok-ink"><Check className="h-6 w-6" strokeWidth={3} /></span>
      <h2 className="text-[20px] font-semibold">Updated app saved</h2>
      <p className="text-[15px] leading-relaxed text-label2">
        <b className="text-label">{FILE}</b> is in your Downloads folder. Give it to IT to replace the current file, so everyone gets the new prices.
        This window already uses the new prices.
      </p>
      <Capsule variant="tinted" className="justify-self-center" onClick={onDone}>Done</Capsule>
    </div>
  );
}
