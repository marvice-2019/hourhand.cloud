"use client";

import Link from "next/link";
import { currencyLabel } from "@/lib/money";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { deleteEventType, saveEventType } from "@/app/dashboard/event-types/actions";
import type { LocationKind, QuestionDraft } from "@/lib/data/types";
import { QuestionListEditor, editableToDrafts, toEditable, type EditableQuestion, type TemplateOption } from "./intake/QuestionListEditor";
import { SaveAsTemplate } from "./intake/SaveAsTemplate";
import { MAX_DURATION_OPTIONS } from "@/lib/durations";
import type { VideoAvailability } from "@/lib/video/gate";
import type { ZoomSetup } from "@/lib/zoom/connection";
import { ZoomHint } from "./ZoomHint";
import { START_INCREMENTS, slugify, type EventTypeErrors, type EventTypeForm, type QuestionErrors } from "@/lib/event-types";
import { Button } from "./ui/Button";
import { focusRing } from "./ui/focus";
import { Input, Label } from "./ui/Input";
import { useHostI18n } from "./HostI18nProvider";
import type { HostKey } from "@/lib/i18n/host";

const TABS = [
  { id: "details", label: "eventTypes.tabDetails" },
  { id: "rules", label: "eventTypes.tabRules" },
  { id: "form", label: "eventTypes.tabForm" },
] as const satisfies readonly { id: string; label: HostKey }[];
type TabId = (typeof TABS)[number]["id"];

const DETAIL_FIELDS: (keyof EventTypeForm)[] = ["name", "slug", "durationMinutes", "durations", "price", "deposit", "description", "locationKind", "locationValue"];
const PRESET_DURATIONS = [15, 30, 45, 60];

const LOCATIONS: { kind: LocationKind | ""; label: HostKey }[] = [
  { kind: "google_meet", label: "eventTypes.locGoogleMeet" },
  { kind: "zoom", label: "eventTypes.locZoom" },
  { kind: "teams", label: "eventTypes.locTeams" },
  { kind: "hourhand_video", label: "eventTypes.locHourhandVideo" },
  { kind: "phone_host_calls", label: "eventTypes.locPhoneHostCalls" },
  { kind: "phone_guest_calls", label: "eventTypes.locPhoneGuestCalls" },
  { kind: "in_person", label: "eventTypes.locInPerson" },
  { kind: "custom", label: "eventTypes.locCustom" },
  { kind: "ask_guest", label: "eventTypes.locAskGuest" },
  { kind: "", label: "eventTypes.locLater" },
];

/** The label for the value a location needs (an address, a phone number); same kinds as LOCATION_VALUE_LABEL. */
const LOCATION_VALUE_KEY: Partial<Record<LocationKind, HostKey>> = {
  in_person: "eventTypes.valueAddress",
  phone_guest_calls: "eventTypes.valuePhone",
  custom: "eventTypes.valueDetails",
};

const fieldClasses = (invalid: boolean) =>
  `mt-1 block w-full rounded-md border bg-card px-3 text-base text-text ${invalid ? "border-danger" : "border-border-input"} ${focusRing}`;


export interface EventTypeEditorProps {
  id: string | null;
  userSlug: string;
  /** Host name of the public booking pages, e.g. hourhand.cloud (from the server's base URL). */
  bookingHost?: string;
  initial: EventTypeForm;
  initialQuestions: QuestionDraft[];
  /** Shows "Saved" on arrival, after creating a new event type. */
  justSaved?: boolean;
  /** The currency prices are saved in (the host's payment provider's), and which provider takes them. */
  currency?: string;
  provider?: "razorpay" | "stripe" | null;
  /** Whether choosing Zoom gets bookings a link. */
  zoomSetup?: ZoomSetup;
  /** Whether Hourhand video can be picked: set up on this server and on the host's plan. */
  video?: VideoAvailability;
  /** The host's intake templates and the starter examples, to add questions from. */
  templates?: TemplateOption[];
  /** Whether the host can save templates (needs the database). */
  canSaveTemplates?: boolean;
}

export function EventTypeEditor({ id, userSlug, bookingHost = "hourhand.cloud", initial, initialQuestions, justSaved = false, currency = "INR", provider = null, zoomSetup = "not_configured", video = "not_set_up", templates = [], canSaveTemplates = false }: EventTypeEditorProps) {
  const router = useRouter();
  const { t, tNodes } = useHostI18n();
  const [tab, setTab] = useState<TabId>("details");
  const [form, setForm] = useState(initial);
  const [customDuration, setCustomDuration] = useState(!PRESET_DURATIONS.includes(Number(initial.durationMinutes)));
  const [questions, setQuestions] = useState<EditableQuestion[]>(() => { let n = 0; return toEditable(initialQuestions, () => `new-${n++}`); });
  const [errors, setErrors] = useState<EventTypeErrors>({});
  const [questionErrors, setQuestionErrors] = useState<QuestionErrors>([]);
  const [status, setStatus] = useState<"idle" | "saved" | "invalid">(justSaved ? "saved" : "idle");
  const [saving, startSaving] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, startDeleting] = useTransition();
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  const durations = form.durations ?? [];
  const setDurations = (rows: { minutes: string; price: string }[]) => {
    setForm((f) => ({ ...f, durations: rows }));
    setStatus("idle");
  };
  const set = (key: Exclude<keyof EventTypeForm, "hidden" | "durations" | "requiresApproval" | "verifyGuestEmail">) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setStatus("idle");
  };
  const previewSlug = form.slug.trim().toLowerCase() || slugify(form.name) || "your-link";

  const tabHasErrors = (tabId: TabId) =>
    tabId === "form"
      ? questionErrors.some((e) => e.label || e.choices || e.condition || e.range)
      : Object.keys(errors).some((k) => DETAIL_FIELDS.includes(k as keyof EventTypeForm) === (tabId === "details"));

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>) {
    const i = TABS.findIndex((x) => x.id === tab);
    const next = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i - 1 + TABS.length) % TABS.length, Home: 0, End: TABS.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setTab(TABS[next].id);
    tabRefs.current[TABS[next].id]?.focus();
  }

  function changeQuestions(next: EditableQuestion[]) {
    setQuestions(next);
    setStatus("idle");
  }

  function save() {
    startSaving(async () => {
      const result = await saveEventType(id, form, editableToDrafts(questions));
      if (!result.ok) {
        setErrors(result.errors);
        setQuestionErrors(result.questionErrors);
        setStatus("invalid");
        const keys = Object.keys(result.errors) as (keyof EventTypeForm)[];
        if (keys.some((k) => DETAIL_FIELDS.includes(k))) setTab("details");
        else if (keys.length > 0) setTab("rules");
        else setTab("form");
        return;
      }
      setErrors({});
      setQuestionErrors([]);
      if (!id) {
        router.replace(`/dashboard/event-types/${result.id}?saved=1`);
        return;
      }
      setForm((f) => ({ ...f, slug: result.slug }));
      setStatus("saved");
      router.refresh();
    });
  }

  function remove() {
    if (!id) return;
    startDeleting(async () => {
      const result = await deleteEventType(id);
      if (result.ok) router.push("/dashboard/event-types");
      else setDeleteError(result.error);
    });
  }

  const numberField = (key: Exclude<keyof EventTypeForm, "hidden" | "redirectUrl" | "cancelPolicy" | "durations" | "requiresApproval" | "verifyGuestEmail">, label: string, unit: string, hint?: string) => (
    <div>
      <Label htmlFor={`f-${key}`}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          id={`f-${key}`} inputMode="numeric" value={form[key] ?? ""} onChange={(e) => set(key)(e.target.value)} error={errors[key]}
          aria-describedby={hint ? `f-${key}-hint` : undefined} className="max-w-32"
        />
        <span className="mt-1 text-sm text-text-muted">{unit}</span>
      </div>
      {hint && <p id={`f-${key}-hint`} className="mt-1 text-sm text-text-muted">{hint}</p>}
    </div>
  );

  const valueKey = form.locationKind ? LOCATION_VALUE_KEY[form.locationKind] : undefined;
  const valueLabel = valueKey ? t(valueKey) : undefined;

  return (
    <div className="mt-6">
      <div role="tablist" aria-label={t("eventTypes.tabsLabel")} className="flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((x) => (
          <button
            key={x.id} ref={(el) => { tabRefs.current[x.id] = el; }} type="button" role="tab" id={`tab-${x.id}`}
            aria-selected={tab === x.id} aria-controls={`panel-${x.id}`} tabIndex={tab === x.id ? 0 : -1}
            onClick={() => setTab(x.id)} onKeyDown={onTabKey}
            className={`min-h-11 shrink-0 rounded-t-md px-3 text-sm ${focusRing} ${tab === x.id ? "border-b-2 border-accent font-semibold text-text" : "text-text-muted hover:text-text"}`}
          >
            {t(x.label)}
            {tabHasErrors(x.id) && <span className="ml-1 text-danger">{t("eventTypes.tabCheck")}</span>}
          </button>
        ))}
      </div>

      <Panel id="details" active={tab}>
        <div>
          <Label htmlFor="f-name">{t("eventTypes.name")}</Label>
          <Input id="f-name" value={form.name} onChange={(e) => set("name")(e.target.value)} error={errors.name} placeholder={t("eventTypes.namePlaceholder")} />
        </div>
        <div>
          <Label htmlFor="f-slug">{t("eventTypes.slug")}</Label>
          <Input
            id="f-slug" value={form.slug} onChange={(e) => set("slug")(e.target.value)} error={errors.slug}
            aria-describedby="f-slug-hint" autoCapitalize="none" spellCheck={false} placeholder={slugify(form.name) || "intro-call"}
          />
          <p id="f-slug-hint" className="mt-1 break-all text-sm text-text-muted">
            {tNodes("eventTypes.slugHint", {
              // i18n-ignore: the booking address, not words
              url: <span className="font-mono text-text">{`${bookingHost}/${userSlug}/${previewSlug}`}</span>,
            })}
          </p>
        </div>
        <fieldset>
          <legend className="text-sm font-semibold text-text">{t("eventTypes.length")}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESET_DURATIONS.map((m) => (
              <Choice key={m} name="duration" checked={!customDuration && form.durationMinutes === String(m)}
                onChange={() => { setCustomDuration(false); set("durationMinutes")(String(m)); }}>{t("common.minutes", { n: m })}</Choice>
            ))}
            <Choice name="duration" checked={customDuration} onChange={() => setCustomDuration(true)}>{t("eventTypes.custom")}</Choice>
          </div>
          {customDuration ? (
            <div className="mt-3">{numberField("durationMinutes", t("eventTypes.customLength"), t("eventTypes.unitMinutes"), t("eventTypes.customLengthHint"))}</div>
          ) : errors.durationMinutes && <p className="mt-1 text-sm text-danger">{errors.durationMinutes}</p>}
        </fieldset>
        <fieldset aria-describedby="f-durations-hint">
          <legend className="text-sm font-semibold text-text">{t("eventTypes.otherLengths")}</legend>
          <p id="f-durations-hint" className="mt-1 text-sm text-text-muted">
            {t("eventTypes.otherLengthsHint")}
          </p>
          {durations.map((row, i) => (
            <div key={i} className="mt-2 flex flex-wrap items-end gap-2">
              <div>
                <Label htmlFor={`f-dur-${i}`}>{t("eventTypes.lengthN", { n: i + 2 })}</Label>
                <div className="flex items-center gap-2">
                  <Input id={`f-dur-${i}`} inputMode="numeric" value={row.minutes} className="max-w-24" aria-invalid={errors.durations ? true : undefined}
                    onChange={(e) => setDurations(durations.map((r, j) => (j === i ? { ...r, minutes: e.target.value } : r)))} />
                  <span className="mt-1 text-sm text-text-muted">{t("eventTypes.unitMinutes")}</span>
                </div>
              </div>
              <div>
                <Label htmlFor={`f-dur-price-${i}`}>{t("eventTypes.price", { currency: currencyLabel(currency) })}</Label>
                <Input id={`f-dur-price-${i}`} inputMode="decimal" value={row.price} className="max-w-32" placeholder={t("eventTypes.lengthPricePlaceholder")} aria-invalid={errors.durations ? true : undefined}
                  onChange={(e) => setDurations(durations.map((r, j) => (j === i ? { ...r, price: e.target.value } : r)))} />
              </div>
              <button type="button" onClick={() => setDurations(durations.filter((_, j) => j !== i))}
                className={`min-h-11 text-sm font-semibold text-accent underline ${focusRing}`}>{t("eventTypes.removeLength")}</button>
            </div>
          ))}
          {durations.length + 1 < MAX_DURATION_OPTIONS && (
            <button type="button" onClick={() => setDurations([...durations, { minutes: "", price: "" }])}
              className={`mt-2 min-h-11 text-sm font-semibold text-accent underline ${focusRing}`}>{t("eventTypes.addLength")}</button>
          )}
          {errors.durations && <p className="mt-1 text-sm text-danger" role="alert">{errors.durations}</p>}
        </fieldset>
        <div>
          <Label htmlFor="f-price">{t("eventTypes.price", { currency: currencyLabel(currency) })}</Label>
          <Input
            id="f-price" inputMode="decimal" value={form.price} onChange={(e) => set("price")(e.target.value)} error={errors.price}
            aria-describedby="f-price-hint" className="max-w-32" placeholder={t("eventTypes.pricePlaceholder")}
          />
          <p id="f-price-hint" className="mt-1 text-sm text-text-muted">{t("eventTypes.priceHint", { provider: provider === "stripe" ? "Stripe" : "Razorpay" })}</p>
          {errors.price && (
            <div className="flex flex-wrap gap-x-4">
              <Link href="/dashboard/plan" className="inline-flex min-h-11 items-center font-semibold text-accent underline">{t("eventTypes.seePlans")}</Link>
              <Link href="/dashboard/integrations" className="inline-flex min-h-11 items-center font-semibold text-accent underline">{t("eventTypes.connectPayments")}</Link>
            </div>
          )}
        </div>
        <div>
          <Label htmlFor="f-deposit">{t("eventTypes.deposit", { currency: currencyLabel(currency) })}</Label>
          <Input
            id="f-deposit" inputMode="decimal" value={form.deposit} onChange={(e) => set("deposit")(e.target.value)} error={errors.deposit}
            aria-describedby="f-deposit-hint" className="max-w-32" placeholder={t("eventTypes.depositPlaceholder")}
          />
          <p id="f-deposit-hint" className="mt-1 text-sm text-text-muted">
            {t("eventTypes.depositHint")}
          </p>
        </div>
        <div>
          <label className="flex min-h-11 items-start gap-3">
            <input
              type="checkbox" checked={form.hidden} aria-describedby="f-hidden-hint" className="mt-1 size-5 accent-accent"
              onChange={(e) => { const hidden = e.target.checked; setForm((f) => ({ ...f, hidden })); setStatus("idle"); }}
            />
            <span className="font-semibold text-text">{t("eventTypes.hidden")}</span>
          </label>
          <p id="f-hidden-hint" className="mt-1 text-sm text-text-muted">{t("eventTypes.hiddenHint")}</p>
        </div>
        <div>
          <Label htmlFor="f-location">{t("eventTypes.location")}</Label>
          <select id="f-location" aria-describedby={form.locationKind === "teams" || form.locationKind === "zoom" || form.locationKind === "hourhand_video" ? "f-location-hint" : undefined} value={form.locationKind} onChange={(e) => set("locationKind")(e.target.value)} className={`h-11 ${fieldClasses(false)}`}>
            {LOCATIONS.map((l) => <option key={l.kind} value={l.kind}>{t(l.label)}</option>)}
          </select>
          {form.locationKind === "teams" && (
            <p id="f-location-hint" className="mt-1 text-sm text-text-muted">{t("eventTypes.teamsHint")}</p>
          )}
          {errors.locationKind && <p role="alert" className="mt-1 text-sm text-danger">{errors.locationKind}</p>}
          {form.locationKind === "hourhand_video" && !errors.locationKind && (
            <p id="f-location-hint" className={`mt-1 text-sm ${video === "ready" ? "text-text-muted" : "text-danger"}`}>
              {t(video === "ready" ? "eventTypes.videoReady" : video === "plan" ? "eventTypes.videoNeedsPlan" : "eventTypes.videoNotSetUp")}
            </p>
          )}
          {form.locationKind === "zoom" && <ZoomHint setup={zoomSetup} id="f-location-hint" />}
        </div>
        {valueLabel && (
          <div>
            <Label htmlFor="f-locationValue">{valueLabel}</Label>
            <Input id="f-locationValue" value={form.locationValue} onChange={(e) => set("locationValue")(e.target.value)} error={errors.locationValue} />
          </div>
        )}
        <div>
          <Label htmlFor="f-description">{t("eventTypes.description")}</Label>
          <textarea
            id="f-description" rows={4} value={form.description} onChange={(e) => set("description")(e.target.value)}
            aria-describedby="f-description-hint" className={`py-2 ${fieldClasses(false)}`}
          />
          <p id="f-description-hint" className="mt-1 text-sm text-text-muted">{t("eventTypes.descriptionHint")}</p>
        </div>
        <div>
          <Label htmlFor="f-redirectUrl">{t("eventTypes.redirect")}</Label>
          <Input
            id="f-redirectUrl" inputMode="url" value={form.redirectUrl ?? ""} onChange={(e) => set("redirectUrl")(e.target.value)} error={errors.redirectUrl}
            // i18n-ignore
            placeholder="https://yoursite.com/thank-you" aria-describedby="f-redirectUrl-hint"
          />
          <p id="f-redirectUrl-hint" className="mt-1 text-sm text-text-muted">{t("eventTypes.redirectHint")}</p>
        </div>
      </Panel>

      <Panel id="rules" active={tab}>
        {numberField("minNoticeMinutes", t("eventTypes.minNotice"), t("eventTypes.unitMinutes"), t("eventTypes.minNoticeHint"))}
        {numberField("bookingWindowDays", t("eventTypes.bookingWindow"), t("eventTypes.unitDays"), t("eventTypes.bookingWindowHint"))}
        <div>
          <Label htmlFor="f-startIncrementMinutes">{t("eventTypes.startIncrement")}</Label>
          <select
            id="f-startIncrementMinutes" value={form.startIncrementMinutes} onChange={(e) => set("startIncrementMinutes")(e.target.value)}
            aria-invalid={errors.startIncrementMinutes ? true : undefined}
            aria-describedby={errors.startIncrementMinutes ? "f-startIncrementMinutes-error" : undefined}
            className={`h-11 max-w-48 ${fieldClasses(Boolean(errors.startIncrementMinutes))}`}
          >
            {START_INCREMENTS.map((m) => <option key={m} value={String(m)}>{t("eventTypes.minutesOption", { n: m })}</option>)}
          </select>
          {errors.startIncrementMinutes && <p id="f-startIncrementMinutes-error" className="mt-1 text-sm text-danger">{errors.startIncrementMinutes}</p>}
        </div>
        {numberField("bufferBeforeMinutes", t("eventTypes.bufferBefore"), t("eventTypes.unitMinutes"), t("eventTypes.bufferBeforeHint"))}
        {numberField("bufferAfterMinutes", t("eventTypes.bufferAfter"), t("eventTypes.unitMinutes"), t("eventTypes.bufferAfterHint"))}
        {numberField("dailyLimit", t("eventTypes.dailyLimit"), t("eventTypes.unitBookings"), t("eventTypes.dailyLimitHint"))}
        {numberField("weeklyLimit", t("eventTypes.weeklyLimit"), t("eventTypes.unitBookings"), t("eventTypes.weeklyLimitHint"))}
        {numberField("cancelCutoffMinutes", t("eventTypes.cancelCutoff"), t("eventTypes.unitMinutesBefore"), t("eventTypes.cancelCutoffHint"))}
        {numberField("refundCutoffMinutes", t("eventTypes.refundCutoff"), t("eventTypes.unitMinutesBefore"), t("eventTypes.refundCutoffHint"))}
        <div>
          <Label htmlFor="f-cancelPolicy">{t("eventTypes.cancelPolicy")}</Label>
          <textarea
            id="f-cancelPolicy" rows={3} maxLength={1000} value={form.cancelPolicy ?? ""} onChange={(e) => set("cancelPolicy")(e.target.value)}
            aria-describedby="f-cancelPolicy-hint" aria-invalid={errors.cancelPolicy ? true : undefined} className={`py-2 ${fieldClasses(Boolean(errors.cancelPolicy))}`}
            placeholder={t("eventTypes.cancelPolicyPlaceholder")}
          />
          <p id="f-cancelPolicy-hint" className="mt-1 text-sm text-text-muted">{errors.cancelPolicy ?? t("eventTypes.cancelPolicyHint")}</p>
        </div>
        {numberField("maxRepeats", t("eventTypes.maxRepeats"), t("eventTypes.unitWeeksAtMost"), t("eventTypes.maxRepeatsHint"))}
        {numberField("seats", t("eventTypes.seats"), t("eventTypes.unitGuests"), t("eventTypes.seatsHint"))}
        <div>
          <label className="flex min-h-11 items-start gap-3">
            <input
              type="checkbox" checked={form.requiresApproval === true} aria-describedby="f-requiresApproval-hint" aria-invalid={errors.requiresApproval ? true : undefined}
              className="mt-1 size-5 accent-accent"
              onChange={(e) => { const requiresApproval = e.target.checked; setForm((f) => ({ ...f, requiresApproval })); setStatus("idle"); }}
            />
            <span className="font-semibold text-text">{t("eventTypes.requiresApproval")}</span>
          </label>
          <p id="f-requiresApproval-hint" className={`mt-1 text-sm ${errors.requiresApproval ? "text-danger" : "text-text-muted"}`}>
            {errors.requiresApproval ?? t("eventTypes.requiresApprovalHint")}
          </p>
        </div>
        <div>
          <label className="flex min-h-11 items-start gap-3">
            <input
              type="checkbox" checked={form.verifyGuestEmail === true} aria-describedby="f-verifyGuestEmail-hint" aria-invalid={errors.verifyGuestEmail ? true : undefined}
              className="mt-1 size-5 accent-accent"
              onChange={(e) => { const verifyGuestEmail = e.target.checked; setForm((f) => ({ ...f, verifyGuestEmail })); setStatus("idle"); }}
            />
            <span className="font-semibold text-text">{t("eventTypes.verifyGuestEmail")}</span>
          </label>
          <p id="f-verifyGuestEmail-hint" className={`mt-1 text-sm ${errors.verifyGuestEmail ? "text-danger" : "text-text-muted"}`}>
            {errors.verifyGuestEmail ?? t("eventTypes.verifyGuestEmailHint")}
          </p>
        </div>
      </Panel>

      <Panel id="form" active={tab}>
        <p className="text-sm text-text-muted">{t("eventTypes.formIntro")}</p>
        <QuestionListEditor
          questions={questions} onChange={changeQuestions} errors={questionErrors} onErrorsChange={setQuestionErrors} templates={templates}
          newKey={() => crypto.randomUUID()}
        />
        <p className="text-sm text-text-muted">
          <Link href="/dashboard/event-types/templates" className="inline-flex min-h-11 items-center font-semibold text-accent underline">{t("intake.templatesLink")}</Link>{" "}
          {t("intake.templatesHint")}
        </p>
        {canSaveTemplates && <SaveAsTemplate questions={questions} />}
      </Panel>

      <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-border pt-4">
        <Button onClick={save} loading={saving}>{id ? t("eventTypes.saveChanges") : t("eventTypes.create")}</Button>
        <p role="status" className={`text-sm ${status === "invalid" ? "text-danger" : "text-text-muted"}`}>
          {status === "saved" ? t("eventTypes.saved") : status === "invalid" ? t("eventTypes.invalid") : ""}
        </p>
      </div>

      {id && (
        <div className="mt-8 border-t border-border pt-4">
          {!confirmDelete ? (
            <Button variant="ghost" onClick={() => { setConfirmDelete(true); setDeleteError(null); }}>{t("eventTypes.delete")}</Button>
          ) : (
            <div className="grid gap-3">
              <p className="text-text">{t("eventTypes.deleteConfirm")}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" onClick={remove} loading={deleting}>{t("eventTypes.deleteYes")}</Button>
                <Button variant="secondary" onClick={() => { setConfirmDelete(false); setDeleteError(null); }}>{t("eventTypes.deleteKeep")}</Button>
              </div>
            </div>
          )}
          {deleteError && <p role="alert" className="mt-3 rounded-md bg-danger-bg p-3 text-sm text-danger">{deleteError}</p>}
        </div>
      )}
    </div>
  );
}

function Panel({ id, active, children }: { id: TabId; active: TabId; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={active !== id} className="mt-6 grid max-w-xl gap-5">
      {children}
    </div>
  );
}

function Choice({ name, checked, onChange, children }: { name: string; checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus ${checked ? "border-accent bg-surface font-semibold text-text" : "border-border-input bg-card text-text"}`}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="accent-accent" />
      {children}
    </label>
  );
}
