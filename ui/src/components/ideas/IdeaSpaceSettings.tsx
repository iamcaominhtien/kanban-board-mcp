import { useState } from 'react';
import { extractError } from '../../api/extractError';
import { useIdeaAiStatus, useUpdateIdeaAiSettings, type IdeaAiSettings } from '../../api/ideaAi';
import './ideas.css';

interface RowProps {
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  testId?: string;
}

function SwitchRow({ label, hint, checked, disabled, onChange, testId }: RowProps) {
  return (
    <label className="is-set-row" data-testid={testId}>
      <span>
        <b>{label}</b>
        <span className="is-muted is-set-hint">{hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
      />
    </label>
  );
}

interface CapRowProps {
  label: string;
  hint: string;
  /** The input's accessible name. */
  name: string;
  value: number;
  disabled?: boolean;
  onSave: (cap: number) => void;
}

/** A daily cap in dollars, saved when the input is left and only when it changed to more than zero. */
function CapRow({ label, hint, name, value, disabled, onSave }: CapRowProps) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <div className="is-set-row is-set-stack">
      <b>{label}</b>
      <input
        className="is-input"
        style={{ width: 120, fontFamily: "'JetBrains Mono', monospace" }}
        type="number"
        min={0.01}
        step={0.25}
        aria-label={name}
        value={typed ?? value.toFixed(2)}
        disabled={disabled}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={() => {
          const n = Number.parseFloat(typed ?? '');
          setTyped(null);
          if (n > 0 && n !== value) onSave(n);
        }}
      />
      <span className="is-muted is-set-hint">{hint}</span>
    </div>
  );
}

/** Settings › Idea Space: four switches, one team, what it can read, one cap. All on by default but weekly grooming. */
export function IdeaSpaceSettings({ projectId, onManageAi }: { projectId: string; onManageAi?: () => void }) {
  const status = useIdeaAiStatus(projectId).data;
  const update = useUpdateIdeaAiSettings(projectId);
  // ideas with no project belong to no settings page: their own cap is set here, on every project's
  const loose = useIdeaAiStatus(null).data;
  const updateLoose = useUpdateIdeaAiSettings(null);
  const [error, setError] = useState<string | null>(null);
  if (!status) return <div className="is-muted">Loading…</div>;
  const s = status.settings;
  const set = (patch: Partial<IdeaAiSettings>) => {
    setError(null);
    update.mutate(patch, { onError: (e) => setError(extractError(e)) });
  };
  const off = !s.enabled;

  return (
    <div
      className="is-root is-settings"
      style={{ background: 'transparent', flex: 'none' }}
      data-testid="idea-settings"
    >
      <section className="is-set-card" data-setting="idea-ai-enable" data-toc="AI help in Idea Space">
        <h3>AI help in Idea Space</h3>
        <p className="is-muted">
          Turn the optional helpers on or off for this project. Everything else in Idea Space works without them.
        </p>
        <SwitchRow
          label="Enable AI help"
          hint="Off hides every AI button and panel in Idea Space."
          checked={s.enabled}
          onChange={(enabled) => set({ enabled })}
          testId="idea-ai-enable"
        />
        <SwitchRow
          label="Triage advice"
          hint="Suggest Keep, Park, Merge or Archive for new ideas."
          checked={s.triageAdvice}
          disabled={off}
          onChange={(triageAdvice) => set({ triageAdvice })}
        />
        <SwitchRow
          label="Weekly grooming"
          hint="Write a digest every Monday at 9:00. Findings are worked out on this computer; the AI adds one sentence."
          checked={s.weeklyGrooming}
          disabled={off}
          onChange={(weeklyGrooming) => set({ weeklyGrooming })}
        />
        <SwitchRow
          label="Ask about ideas"
          hint="Show the side panel."
          checked={s.ask}
          disabled={off}
          onChange={(ask) => set({ ask })}
        />
      </section>

      <section className="is-set-card" data-setting="idea-ai-member" data-toc="Who and what it may use">
        <h3>Who and what it may use</h3>
        <p className="is-muted">The team and the data it can read.</p>
        <div className="is-set-row is-set-stack">
          <b>Team</b>
          <span>
            {status.member ?? 'None chosen'}{' '}
            {onManageAi && (
              <button type="button" className="is-link is-set-change" onClick={onManageAi}>
                Change
              </button>
            )}
          </span>
          <span className="is-muted is-set-hint">
            Uses that team’s own limits and Permission mode: the first team of this project.
          </span>
        </div>
        <SwitchRow
          label="Read ideas, assumptions and evidence"
          hint="Needed for every helper."
          checked
          disabled
          onChange={() => undefined}
        />
        <SwitchRow
          label="Read Docs and tickets"
          hint="To find duplicates and related work."
          checked={s.readDocs}
          disabled={off}
          onChange={(readDocs) => set({ readDocs })}
        />
        <SwitchRow
          label="Read the linked repository"
          hint="To guess effort. Read only: file names, never contents."
          checked={s.readRepo}
          disabled={off}
          onChange={(readRepo) => set({ readRepo })}
        />
        <div className="is-set-row">
          <span>
            <b>Use the web</b>
            <span className="is-muted is-set-hint">Not offered.</span>
          </span>
          <input type="checkbox" role="switch" checked={false} disabled aria-label="Use the web" />
        </div>
      </section>

      <section className="is-set-card" data-setting="idea-ai-cap" data-toc="Cost">
        <h3>Cost</h3>
        <p className="is-muted">Shown once a run reports it, and added up on the team’s page.</p>
        <CapRow
          label="Daily cap for Idea Space ($)"
          hint="Counts toward the board’s daily cap too. When reached, helpers stop and say so."
          name="Daily cap"
          value={s.dailyCap}
          disabled={off}
          onSave={(dailyCap) => set({ dailyCap })}
        />
        <div className="is-muted is-set-today">
          Today: <b>${status.spentToday.toFixed(2)}</b> of ${status.cap.toFixed(2)}.
        </div>
        {loose && (
          <>
            <CapRow
              label="Daily cap for ideas with no project ($)"
              hint="One cap for all of them, the same from every project’s settings."
              name="Cap for ideas with no project"
              value={loose.settings.dailyCap}
              onSave={(dailyCap) => {
                setError(null);
                updateLoose.mutate({ dailyCap }, { onError: (e) => setError(extractError(e)) });
              }}
            />
            <div className="is-muted is-set-today">
              Today: <b>${loose.spentToday.toFixed(2)}</b> of ${loose.cap.toFixed(2)}.
            </div>
          </>
        )}
      </section>
      {error && (
        <div className="is-banner is-banner-risk" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
