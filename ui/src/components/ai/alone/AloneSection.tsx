import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { chosenActor } from '../../../api/actorHeader';
import { aloneKey, saveAlone, useAlone } from '../../../api/aiAlone';
import { extractError } from '../../../api/extractError';
import { subscribeSSE } from '../../../hooks/sseEvents';
import { useOnline } from '../../../hooks/useOnline';
import type { AloneAccount, AloneSettings, UsageWindow } from '../../../types/aiAlone';
import { useEscape } from '../questions/useEscape';
import { hourWords, personWords } from '../code/checksLogic';
import { NO_RIGHT, untilWords } from '../release/releaseLogic';
import { Button, Note, TextLink } from '../release/releaseParts';
import {
  accountTitle,
  changeOf,
  fieldsOf,
  fiveHourField,
  NO_ACCOUNT,
  NO_READING_YET,
  NOT_SAVED,
  numberIn,
  SAVED,
  shown,
  signedIn,
  ticketsField,
  valuesOf,
  waitField,
  weekField,
  WRONG_FIRST,
  wrongWith,
  type Drafts,
  type Field,
} from './aloneLogic';
import { RulesPage } from '../rules/RulesPage';
import './alone.css';

/** How long "Changed by Ha Nguyen just now." stays. */
const CHANGED_MS = 10_000;
const OFFLINE = 'Not connected';

/** How much of a window is used, and the part that is kept. `usage` null: there is no reading to go by. */
function UsageBar({ usage, keep }: Readonly<{ usage: UsageWindow | null; keep: number }>) {
  const stops = `the team stops above ${100 - keep}%`;
  const used = usage ? `${usage.used}% used` : 'No reading';
  return (
    <div className="al-usage">
      <div className="al-bar" role="img" aria-label={usage ? `${used}, ${stops}` : used}>
        <i className="al-used" style={{ width: `${Math.min(100, usage?.used ?? 0)}%` }} />
        <i className="al-kept" style={{ width: `${keep}%` }} />
      </div>
      <p>
        {usage ? `${used} now` : used} · {keep}% kept for you · {stops}
      </p>
    </div>
  );
}

/** The numbers a person typed, and what may be done with them. */
interface Form {
  drafts: Drafts;
  /** Why nothing can be typed; null when it can. */
  off: string | null;
  type: (field: Field, text: string) => void;
}

/** A number with its unit, and what is wrong with it. */
function NumberField({
  form,
  field,
  label,
  unit,
  children,
}: Readonly<{ form: Form; field: Field; label: string; unit: string; children?: ReactNode }>) {
  const wrong = wrongWith(field, form.drafts);
  const id = `alone-${field.id}`;
  return (
    <div className="al-setting">
      <label className="rl-label">
        <span>{label}</span>
        <span className="al-number">
          <input
            className="rl-field"
            data-field={field.id}
            inputMode="numeric"
            autoComplete="off"
            value={shown(field, form.drafts)}
            readOnly={!!form.off}
            title={form.off ?? undefined}
            aria-invalid={wrong ? true : undefined}
            aria-describedby={wrong ? id : undefined}
            onChange={(e) => form.type(field, e.target.value)}
          />
          <span className="rl-muted">{unit}</span>
        </span>
      </label>
      {wrong && (
        <p className="al-wrong" id={id} role="alert">
          {wrong}
        </p>
      )}
      {children}
    </div>
  );
}

/** What a person keeps of one account, each with how much is used. */
function AccountLimits({ form, account }: Readonly<{ form: Form; account: AloneAccount }>) {
  // an old reading says nothing about the 5 hours; what it says of the week holds until that is reset
  const week = account.fresh || account.rests?.window === 'seven_day' ? account.usage.sevenDay : null;
  const limit = (field: Field, label: string, usage: UsageWindow | null) => (
    <NumberField form={form} field={field} label={label} unit="%">
      <UsageBar usage={usage} keep={numberIn(field, form.drafts) ?? field.saved} />
    </NumberField>
  );
  return (
    <>
      {limit(fiveHourField(account), 'Keep for me, of the 5 hours', account.fresh ? account.usage.fiveHour : null)}
      {limit(weekField(account), 'Keep for me, of the week', week)}
    </>
  );
}

function ProjectValues({ form, settings }: Readonly<{ form: Form; settings: AloneSettings }>) {
  const wait = waitField(settings);
  const always = numberIn(wait, form.drafts) === 0;
  return (
    <>
      <NumberField form={form} field={wait} label="Wait for my answer" unit="minutes">
        <p className="rl-muted">{always ? 'The team always waits for your answer.' : '0 means always wait.'}</p>
      </NumberField>
      <NumberField form={form} field={ticketsField(settings)} label="Tickets at a time" unit="1 or 2" />
    </>
  );
}

/** The fields: one account goes without a heading, several have one each. */
function Fields({ form, settings }: Readonly<{ form: Form; settings: AloneSettings }>) {
  const accounts = signedIn(settings);
  if (accounts.length < 2) {
    return (
      <>
        {accounts.map((a) => (
          <AccountLimits key={a.key} form={form} account={a} />
        ))}
        <ProjectValues form={form} settings={settings} />
      </>
    );
  }
  return (
    <>
      {accounts.map((a) => (
        <section className="al-account" key={a.key}>
          <h3>{accountTitle(a)}</h3>
          <AccountLimits form={form} account={a} />
        </section>
      ))}
      <section className="al-account">
        <h3>This project</h3>
        <ProjectValues form={form} settings={settings} />
      </section>
    </>
  );
}

/** What the limits do now: which account rests, or that there is nothing to go by. */
function UsageNote({ settings }: Readonly<{ settings: AloneSettings }>) {
  const accounts = signedIn(settings);
  const now = Date.now();
  const resting = accounts.filter((a) => a.rests);
  const line = (a: AloneAccount) => {
    const until = a.rests?.until ? untilWords(a.rests.until, now) : 'there is room again';
    return accounts.length > 1
      ? `${accountTitle(a)}: no new ticket starts until ${until}.`
      : `No new ticket starts until ${until}.`;
  };
  if (resting.length)
    return (
      <Note tone="warn" icon="pause">
        {resting.map(line).join(' ')}
      </Note>
    );
  return accounts.length > 0 && accounts.every((a) => !a.fresh) ? <Note>{NO_READING_YET}</Note> : null;
}

/** Who else saved these settings a moment ago, for ten seconds. */
export function useChangedBy(projectId: string, values: string | null): string | null {
  const qc = useQueryClient();
  const [by, setBy] = useState<string | null>(null);
  const told = useRef<string | null>(null);
  const last = useRef<string | null>(null);
  useEffect(
    () =>
      subscribeSSE((data) => {
        if (!data.includes('"ai.alone"')) return;
        try {
          const event = JSON.parse(data) as { type?: string; by?: string };
          if (event.type !== 'ai.alone') return;
          if (event.by !== (chosenActor() ?? 'user')) told.current = event.by ?? null;
          void qc.invalidateQueries({ queryKey: aloneKey(projectId) });
        } catch {
          // not JSON: nothing to read again
        }
      }),
    [qc, projectId],
  );
  useEffect(() => {
    const before = last.current;
    last.current = values;
    // another project may have saved: only what shows here is news
    if (before === null || before === values || !told.current) return undefined;
    setBy(told.current);
    told.current = null;
    return undefined;
  }, [values]);
  useEffect(() => {
    if (!by) return undefined;
    const timer = window.setTimeout(() => setBy(null), CHANGED_MS);
    return () => window.clearTimeout(timer);
  }, [by]);
  return by;
}

/** What the last Save came to. */
type Outcome = { ok: true } | { ok: false; text: string; again: boolean } | null;

function Notes({
  settings,
  offlineSince,
  outcome,
  changedBy,
  onAgain,
}: Readonly<{
  settings: AloneSettings;
  offlineSince: number | null;
  outcome: Outcome;
  changedBy: string | null;
  onAgain: () => void;
}>) {
  if (offlineSince !== null)
    return <Note tone="warn">Not connected. This is what the board last said, at {hourWords(offlineSince)}.</Note>;
  if (!settings.canChange) return <Note icon="lock">{NO_RIGHT}</Note>;
  if (outcome?.ok === false)
    return (
      <Note
        tone="bad"
        action={
          outcome.again && (
            <TextLink focus onClick={onAgain}>
              Try again
            </TextLink>
          )
        }
      >
        {outcome.text}
      </Note>
    );
  if (outcome) return <Note icon="check">{SAVED}</Note>;
  if (changedBy) return <Note>Changed by {personWords(changedBy)} just now.</Note>;
  return <UsageNote settings={settings} />;
}

function AloneForm({
  projectId,
  settings,
  offlineSince,
}: Readonly<{ projectId: string; settings: AloneSettings; offlineSince: number | null }>) {
  const qc = useQueryClient();
  const [drafts, setDrafts] = useState<Drafts>({});
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [saving, setSaving] = useState(false);
  const changedBy = useChangedBy(projectId, valuesOf(settings));
  const right = settings.canChange ? null : NO_RIGHT;
  const off = offlineSince === null ? right : OFFLINE;
  const wrong = fieldsOf(settings).some((field) => wrongWith(field, drafts));

  const type = (field: Field, text: string) => {
    setOutcome(null);
    setDrafts((all) => ({ ...all, [field.id]: text }));
  };
  const save = async () => {
    const sent = drafts;
    setSaving(true);
    setOutcome(null);
    try {
      qc.setQueryData(aloneKey(projectId), await saveAlone(projectId, changeOf(settings, sent)));
      // what was typed while it was being saved stays
      setDrafts((now) => Object.fromEntries(Object.entries(now).filter(([id, text]) => sent[id] !== text)));
      setOutcome({ ok: true });
    } catch (error) {
      const status = (error as { response?: { status?: number } }).response?.status ?? 0;
      const said = [403, 404, 422].includes(status);
      setOutcome({ ok: false, text: said ? extractError(error) : NOT_SAVED, again: !said });
      void qc.invalidateQueries({ queryKey: aloneKey(projectId) });
    }
    setSaving(false);
  };
  const ref = useRef<HTMLFormElement>(null);
  useEscape(ref, (e) => {
    if (!Object.keys(drafts).length) return;
    // Esc gives the stored values back; the page stays open
    e.preventDefault();
    e.stopPropagation();
    setDrafts({});
    setOutcome(null);
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!off && !wrong && !saving) void save();
  };
  const form: Form = { drafts, off, type };
  return (
    <form className="rl al-form" ref={ref} onSubmit={onSubmit} noValidate>
      <Notes
        settings={settings}
        offlineSince={offlineSince}
        outcome={outcome}
        changedBy={changedBy}
        onAgain={() => void save()}
      />
      {!signedIn(settings).length && <p className="rl-muted">{NO_ACCOUNT}</p>}
      <Fields form={form} settings={settings} />
      <div className="rl-acts">
        <Button submit primary busy={saving} why={off ?? (wrong ? WRONG_FIRST : null)}>
          Save
        </Button>
      </div>
    </form>
  );
}

const introOf = (settings: AloneSettings | undefined) => {
  const accounts = settings ? signedIn(settings) : [];
  const counts = 'A change counts from the next start.';
  if (accounts.length !== 1) return counts;
  const title = accountTitle(accounts[0]);
  const where = title.startsWith('This') ? title.replace('This', 'this') : `the ${title}`;
  return `The two limits count for ${where}; the other two for this project. ${counts}`;
};

/** Settings › AI › "When the team works alone": how much a person keeps for themselves and how long the team waits. */
export function AloneSection({ projectId }: Readonly<{ projectId: string }>) {
  const query = useAlone(projectId);
  const online = useOnline();
  const settings = query.data;
  const offline = !online || (query.isError && !!settings);
  const [rules, setRules] = useState(false);
  // the waiting time is typed here, so "Change the time" comes back to its field
  const toWait = () => {
    setRules(false);
    window.setTimeout(() => {
      const field = document.querySelector<HTMLElement>('#ai-alone input[data-field="wait"]');
      field?.scrollIntoView?.({ block: 'center' });
      field?.focus();
    }, 0);
  };
  const body = () => {
    if (settings)
      return (
        <AloneForm
          key={projectId}
          projectId={projectId}
          settings={settings}
          offlineSince={offline ? query.dataUpdatedAt : null}
        />
      );
    if (query.isError && !query.isFetching)
      return (
        <div className="rl">
          <Note
            tone="bad"
            action={
              <TextLink focus onClick={() => void query.refetch()}>
                Try again
              </TextLink>
            }
          >
            Couldn&apos;t load the settings.
          </Note>
        </div>
      );
    return (
      <div className="rl rl-stack" aria-busy="true">
        <span className="ck-sr">Loading</span>
        <div className="ck-skel" style={{ width: '80%' }} />
        <div className="ck-skel" style={{ width: '60%' }} />
        <div className="ck-skel" style={{ width: '40%' }} />
      </div>
    );
  };
  return (
    <section
      className="ai-group"
      id="ai-alone"
      data-setting="ai-alone"
      aria-labelledby="ai-alone-h"
      data-toc="Working alone"
    >
      <div className="ai-group-head">
        <div>
          <h2 className="ai-group-title" id="ai-alone-h">
            When the team works alone
          </h2>
          <div className="ai-group-hint">{introOf(settings)}</div>
          <div className="rl">
            <TextLink onClick={() => setRules(true)}>What AI may do without you</TextLink>
          </div>
        </div>
      </div>
      {body()}
      {rules && <RulesPage projectId={projectId} onClose={() => setRules(false)} onTime={toWait} />}
    </section>
  );
}
