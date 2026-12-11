import { useEffect, useRef, useState } from 'react';
import type { IssueType, Member, Priority } from '../types';
import { useAppCommand } from '../utils/appCommands';
import {
  ACTIVITY_DAY_PRESETS,
  ACTIVITY_WEEK_PRESETS,
  MAX_ACTIVITY_AMOUNT,
  clampActivityAmount,
  formatActivityFilterLong,
  formatActivityFilterShort,
  type ActivityFilterState,
  type ActivityUnit,
} from '../utils/activityFilter';
import styles from './FilterBar.module.css';
import { LineIcon } from './ui/LineIcon';
import { TicketTypeIcon } from './icons';
import { MemberAvatar } from './MemberAvatar';

interface FilterBarProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeType?: IssueType | 'all';
  onTypeChange?: (t: IssueType | 'all') => void;
  activePriority: Priority | 'all';
  onPriorityChange: (p: Priority | 'all') => void;
  members?: Member[];
  activeAssignee?: string | 'all';
  onAssigneeChange?: (id: string | 'all') => void;
  /** Filter tickets by recent activity window (weeks or days; default 2 weeks, can be toggled off). */
  activityFilter?: ActivityFilterState;
  onActivityFilterChange?: (next: ActivityFilterState) => void;
  /** Number of tickets excluded solely because they fall outside the active activity window. */
  hiddenByActivityCount?: number;
  reopenedCount?: number;
  filterReopened?: boolean;
  onFilterReopenedChange?: (v: boolean) => void;
  pendingCount?: number;
  filterPending?: boolean;
  onFilterPendingChange?: (v: boolean) => void;
  hidePending?: boolean;
  onHidePendingChange?: (v: boolean) => void;
  totalReopens30d?: number;
  waitingOnTicketsCount?: number;
  waitingOnPersonsCount?: number;
  /** Tickets that started as an idea; the "From an idea" chip shows when there are some. */
  fromIdeaCount?: number;
  filterFromIdea?: boolean;
  onFilterFromIdeaChange?: (v: boolean) => void;
  /** The board's "Group by: Story" switch; undefined hides it (it only has a meaning on the board view). */
  groupByStory?: boolean;
  onGroupByStoryChange?: (on: boolean) => void;
  /** Group by: Story (ai-story-flow D); the switch shows on the Board view only (undefined hides it). */
}

const TYPE_OPTIONS: { value: IssueType | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'task', label: 'Task' },
  { value: 'bug', label: 'Bug' },
  { value: 'feature', label: 'Feature' },
  { value: 'chore', label: 'Chore' },
  { value: 'story', label: 'Story' },
];

const PRIORITY_OPTIONS: { value: Priority | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

/**
 * FilterBar strictly matching TicketReopen.dc.html (E1) and TicketPending.dc.html (F1).
 */
export function FilterBar({
  searchQuery,
  onSearchChange,
  activeType = 'all',
  onTypeChange,
  activePriority,
  onPriorityChange,
  members = [],
  activeAssignee = 'all',
  onAssigneeChange,
  activityFilter,
  onActivityFilterChange,
  hiddenByActivityCount = 0,
  reopenedCount = 0,
  filterReopened = false,
  onFilterReopenedChange,
  pendingCount = 0,
  filterPending = false,
  onFilterPendingChange,
  hidePending = false,
  onHidePendingChange,
  totalReopens30d = 0,
  waitingOnTicketsCount = 0,
  waitingOnPersonsCount = 0,
  fromIdeaCount = 0,
  filterFromIdea = false,
  onFilterFromIdeaChange,
  groupByStory,
  onGroupByStoryChange,
}: FilterBarProps) {
  const [openDropdown, setOpenDropdown] = useState<'type' | 'priority' | 'assignee' | 'activity' | null>(null);
  const selectedMember = members.find((m) => m.id === activeAssignee);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  function handleActivityUnitSwitch(nextUnit: ActivityUnit) {
    if (!activityFilter || !onActivityFilterChange) return;
    if (activityFilter.unit === nextUnit) {
      if (!activityFilter.enabled) onActivityFilterChange({ ...activityFilter, enabled: true });
      return;
    }
    const converted =
      nextUnit === 'day'
        ? clampActivityAmount('day', activityFilter.amount * 7)
        : clampActivityAmount('week', Math.max(1, Math.round(activityFilter.amount / 7)));
    onActivityFilterChange({ enabled: true, unit: nextUnit, amount: converted });
  }

  function handleActivityAmountChange(nextAmount: number) {
    if (!activityFilter || !onActivityFilterChange) return;
    onActivityFilterChange({
      ...activityFilter,
      enabled: true,
      amount: clampActivityAmount(activityFilter.unit, nextAmount),
    });
  }
  // Desktop menu: Edit › Find in Board
  useAppCommand('find-board', () => {
    searchInputRef.current?.focus();
    searchInputRef.current?.select();
  });

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {/* Project hints: E1 (Reopened) and F1 (Pending); chips beside the secondary counts, link on the right */}
      {(reopenedCount > 0 || pendingCount > 0 || fromIdeaCount > 0) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', minHeight: 30 }}>
          {reopenedCount > 0 && (
            <>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 11px',
                  borderRadius: 999,
                  background: '#FFFAF0',
                  border: '1px solid #F0C77A',
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: '#8A4B00',
                }}
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#C77700"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ flexShrink: 0 }}
                >
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
                {reopenedCount} {reopenedCount === 1 ? 'ticket is' : 'tickets are'} reopened rework
              </span>
              <span style={{ fontSize: 12.5, color: '#5B6B60' }}>
                {totalReopens30d} {totalReopens30d === 1 ? 'reopen' : 'reopens'} in the last 30 days
              </span>
              <span
                role="button"
                tabIndex={0}
                onClick={() => onFilterReopenedChange?.(!filterReopened)}
                onKeyDown={(e) => e.key === 'Enter' && onFilterReopenedChange?.(!filterReopened)}
                style={{ fontSize: 12.5, fontWeight: 700, color: '#2E6F40', cursor: 'pointer' }}
              >
                {filterReopened ? 'Show all' : 'Show only reopened'}
              </span>
            </>
          )}
          {fromIdeaCount > 0 && (
            <button
              type="button"
              aria-pressed={filterFromIdea}
              data-testid="filter-from-idea"
              onClick={() => onFilterFromIdeaChange?.(!filterFromIdea)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 11px',
                borderRadius: 999,
                background: filterFromIdea ? '#FFF1D6' : '#FFFAF0',
                border: '1px solid #F0D28A',
                fontSize: 12.5,
                fontWeight: 600,
                color: '#8A5A00',
                cursor: 'pointer',
              }}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#C98A0B"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 18h6" />
                <path d="M10 22h4" />
                <path d="M12 2a7 7 0 0 0-4 12.7V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.3A7 7 0 0 0 12 2z" />
              </svg>
              From an idea {fromIdeaCount}
            </button>
          )}
          {pendingCount > 0 && (
            <>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 11px',
                  borderRadius: 999,
                  background: '#F4F6F9',
                  border: '1px solid #B8C4D2',
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: '#34455A',
                }}
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#5B6F86"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ flexShrink: 0 }}
                >
                  <path d="M8.5 5.5V18.5" />
                  <path d="M15.5 5.5V18.5" />
                </svg>
                {pendingCount} {pendingCount === 1 ? 'ticket is' : 'tickets are'} pending
              </span>
              <span style={{ fontSize: 12.5, color: '#5B6B60' }}>
                {waitingOnTicketsCount} waiting on tickets, {waitingOnPersonsCount} on people or parties
              </span>
              <span
                role="button"
                tabIndex={0}
                onClick={() => {
                  onFilterPendingChange?.(!filterPending);
                  if (!filterPending && hidePending) onHidePendingChange?.(false);
                }}
                onKeyDown={(e) => e.key === 'Enter' && onFilterPendingChange?.(!filterPending)}
                style={{ fontSize: 12.5, fontWeight: 700, color: '#2E6F40', cursor: 'pointer' }}
              >
                {filterPending ? 'Show all' : 'Show only pending'}
              </span>
            </>
          )}
        </div>
      )}

      <div ref={containerRef} className={styles.filterBar}>
        {/* Search */}
        <div className={styles.searchBox}>
          <svg
            className={styles.searchIcon}
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21L16.65 16.65" />
          </svg>
          <input
            ref={searchInputRef}
            className={styles.searchInput}
            type="text"
            aria-label="Search tickets"
            placeholder="Search tickets…"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>

        <span className={styles.divider} />

        {/* Type Dropdown */}
        {onTypeChange && (
          <div className={styles.dropdownContainer}>
            <button
              type="button"
              className={`${styles.dropdownBtn} ${openDropdown === 'type' ? styles.dropdownBtnActive : ''}`}
              onClick={() => setOpenDropdown(openDropdown === 'type' ? null : 'type')}
              aria-expanded={openDropdown === 'type'}
            >
              <span className={styles.labelMuted}>Type:</span>{' '}
              {activeType !== 'all' && <TicketTypeIcon type={activeType} size={13} />}
              {TYPE_OPTIONS.find((t) => t.value === activeType)?.label ?? 'All'}
              <svg
                className={`${styles.chevronIcon} ${openDropdown === 'type' ? styles.chevronRotated : ''}`}
                width="9"
                height="9"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M6 9L12 15L18 9" />
              </svg>
            </button>

            {openDropdown === 'type' && (
              <div className={styles.dropdownMenu}>
                {TYPE_OPTIONS.map((opt) => {
                  const isSelected = activeType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      className={`${styles.dropdownItem} ${isSelected ? styles.dropdownItemActive : ''}`}
                      onClick={() => {
                        onTypeChange(opt.value);
                        setOpenDropdown(null);
                      }}
                    >
                      {/* icon + label per row (Main Board 2, board MB-4) */}
                      {opt.value !== 'all' && <TicketTypeIcon type={opt.value} size={13} />}
                      <span className={styles.itemLabel}>{opt.label}</span>
                      {isSelected && (
                        <svg className={styles.checkIcon} width="13" height="13" viewBox="0 0 14 14" fill="none">
                          <path
                            d="M3.5 7.2L5.7 9.5L10.5 4.3"
                            stroke="#2E6F40"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Priority Dropdown */}
        <div className={styles.dropdownContainer}>
          <button
            type="button"
            className={`${styles.dropdownBtn} ${openDropdown === 'priority' ? styles.dropdownBtnActive : ''}`}
            onClick={() => setOpenDropdown(openDropdown === 'priority' ? null : 'priority')}
            aria-expanded={openDropdown === 'priority'}
          >
            <span className={styles.labelMuted}>Priority:</span>{' '}
            {PRIORITY_OPTIONS.find((p) => p.value === activePriority)?.label ?? 'All'}
            <svg
              className={`${styles.chevronIcon} ${openDropdown === 'priority' ? styles.chevronRotated : ''}`}
              width="9"
              height="9"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 9L12 15L18 9" />
            </svg>
          </button>

          {openDropdown === 'priority' && (
            <div className={styles.dropdownMenu}>
              {PRIORITY_OPTIONS.map((opt) => {
                const isSelected = activePriority === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    className={`${styles.dropdownItem} ${isSelected ? styles.dropdownItemActive : ''}`}
                    onClick={() => {
                      onPriorityChange(opt.value);
                      setOpenDropdown(null);
                    }}
                  >
                    <span className={styles.itemLabel}>{opt.label}</span>
                    {isSelected && (
                      <svg className={styles.checkIcon} width="13" height="13" viewBox="0 0 14 14" fill="none">
                        <path
                          d="M3.5 7.2L5.7 9.5L10.5 4.3"
                          stroke="#2E6F40"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Assignee Dropdown */}
        <div className={styles.dropdownContainer}>
          <button
            type="button"
            className={`${styles.dropdownBtn} ${openDropdown === 'assignee' ? styles.dropdownBtnActive : ''}`}
            onClick={() => setOpenDropdown(openDropdown === 'assignee' ? null : 'assignee')}
            aria-expanded={openDropdown === 'assignee'}
          >
            <span className={styles.labelMuted}>Assignee:</span>{' '}
            {selectedMember && <MemberAvatar member={selectedMember} size={15} />}
            {activeAssignee === 'all'
              ? 'All'
              : activeAssignee === 'unassigned'
                ? 'Unassigned'
                : (members.find((m) => m.id === activeAssignee)?.name ?? 'All')}
            <svg
              className={`${styles.chevronIcon} ${openDropdown === 'assignee' ? styles.chevronRotated : ''}`}
              width="9"
              height="9"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 9L12 15L18 9" />
            </svg>
          </button>

          {openDropdown === 'assignee' && (
            <div className={styles.dropdownMenu}>
              <button
                type="button"
                className={`${styles.dropdownItem} ${activeAssignee === 'all' ? styles.dropdownItemActive : ''}`}
                onClick={() => {
                  onAssigneeChange?.('all');
                  setOpenDropdown(null);
                }}
              >
                <span className={styles.itemLabel}>All Assignees</span>
                {activeAssignee === 'all' && (
                  <svg className={styles.checkIcon} width="13" height="13" viewBox="0 0 14 14" fill="none">
                    <path
                      d="M3.5 7.2L5.7 9.5L10.5 4.3"
                      stroke="#2E6F40"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>
              <button
                type="button"
                className={`${styles.dropdownItem} ${activeAssignee === 'unassigned' ? styles.dropdownItemActive : ''}`}
                onClick={() => {
                  onAssigneeChange?.('unassigned');
                  setOpenDropdown(null);
                }}
              >
                <span className={styles.itemLabel}>Unassigned</span>
                {activeAssignee === 'unassigned' && (
                  <svg className={styles.checkIcon} width="13" height="13" viewBox="0 0 14 14" fill="none">
                    <path
                      d="M3.5 7.2L5.7 9.5L10.5 4.3"
                      stroke="#2E6F40"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>
              {members.map((m) => {
                const isSelected = activeAssignee === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`${styles.dropdownItem} ${isSelected ? styles.dropdownItemActive : ''}`}
                    onClick={() => {
                      onAssigneeChange?.(m.id);
                      setOpenDropdown(null);
                    }}
                  >
                    <MemberAvatar member={m} size={18} />
                    <span className={styles.itemLabel}>{m.name}</span>
                    {isSelected && (
                      <svg className={styles.checkIcon} width="13" height="13" viewBox="0 0 14 14" fill="none">
                        <path
                          d="M3.5 7.2L5.7 9.5L10.5 4.3"
                          stroke="#2E6F40"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Activity Window Filter (Weeks / Days only, default 2 weeks, toggleable off) */}
        {activityFilter && onActivityFilterChange && (
          <div className={styles.dropdownContainer}>
            <button
              type="button"
              data-testid="activity-filter-btn"
              className={`${styles.activityBtn} ${activityFilter.enabled ? styles.activityBtnEnabled : ''} ${openDropdown === 'activity' ? styles.activityBtnOpen : ''}`}
              onClick={() => setOpenDropdown(openDropdown === 'activity' ? null : 'activity')}
              aria-expanded={openDropdown === 'activity'}
              title={
                activityFilter.enabled
                  ? `Showing tickets active in the ${formatActivityFilterLong(activityFilter).toLowerCase()}${hiddenByActivityCount > 0 ? ` (${hiddenByActivityCount} older hidden)` : ''}`
                  : 'Activity filter is off — click to filter by recent weeks or days'
              }
            >
              <span
                className={`${styles.activityDot} ${activityFilter.enabled ? styles.activityDotOn : ''}`}
                aria-hidden="true"
              />
              <span className={styles.labelMuted}>Activity:</span>
              <span>{formatActivityFilterShort(activityFilter)}</span>
              {activityFilter.enabled && hiddenByActivityCount > 0 && (
                <span className={styles.activityHiddenPill} title={`${hiddenByActivityCount} older hidden`}>
                  -{hiddenByActivityCount}
                </span>
              )}
              {activityFilter.enabled ? (
                <span
                  role="button"
                  tabIndex={0}
                  aria-label="Turn off activity filter"
                  title="Turn off activity filter"
                  data-testid="activity-filter-clear"
                  className={styles.activityClearBtn}
                  onClick={(e) => {
                    e.stopPropagation();
                    onActivityFilterChange({ ...activityFilter, enabled: false });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      onActivityFilterChange({ ...activityFilter, enabled: false });
                    }
                  }}
                >
                  <LineIcon name="close" size={11} />
                </span>
              ) : (
                <svg
                  className={`${styles.chevronIcon} ${openDropdown === 'activity' ? styles.chevronRotated : ''}`}
                  width="9"
                  height="9"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M6 9L12 15L18 9" />
                </svg>
              )}
            </button>

            {openDropdown === 'activity' && (
              <div className={styles.activityMenu} data-testid="activity-filter-menu">
                <div className={styles.activityMenuHeader}>
                  <div className={styles.activityMenuTitleWrap}>
                    <span className={styles.activityMenuTitle}>Activity window</span>
                    <span className={styles.activityMenuSub}>{formatActivityFilterLong(activityFilter)}</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={activityFilter.enabled}
                    aria-label="Toggle activity filter"
                    data-testid="activity-filter-switch"
                    className={`${styles.activitySwitch} ${activityFilter.enabled ? styles.activitySwitchOn : ''}`}
                    onClick={() => onActivityFilterChange({ ...activityFilter, enabled: !activityFilter.enabled })}
                  >
                    <span className={styles.activitySwitchThumb} />
                  </button>
                </div>

                <div className={`${styles.activityBody} ${!activityFilter.enabled ? styles.activityBodyDisabled : ''}`}>
                  {/* Strictly Weeks or Days */}
                  <div className={styles.unitSegment} role="tablist" aria-label="Activity range unit">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activityFilter.unit === 'week'}
                      data-testid="activity-unit-week"
                      className={`${styles.unitBtn} ${activityFilter.unit === 'week' ? styles.unitBtnActive : ''}`}
                      onClick={() => handleActivityUnitSwitch('week')}
                    >
                      Weeks
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activityFilter.unit === 'day'}
                      data-testid="activity-unit-day"
                      className={`${styles.unitBtn} ${activityFilter.unit === 'day' ? styles.unitBtnActive : ''}`}
                      onClick={() => handleActivityUnitSwitch('day')}
                    >
                      Days
                    </button>
                  </div>

                  {/* Quick presets */}
                  <div className={styles.presetRow}>
                    {(activityFilter.unit === 'week' ? ACTIVITY_WEEK_PRESETS : ACTIVITY_DAY_PRESETS).map((preset) => {
                      const isActive = activityFilter.enabled && activityFilter.amount === preset;
                      const suffix = activityFilter.unit === 'week' ? 'w' : 'd';
                      return (
                        <button
                          key={preset}
                          type="button"
                          data-testid={`activity-preset-${preset}${suffix}`}
                          className={`${styles.presetChip} ${isActive ? styles.presetChipActive : ''}`}
                          onClick={() => handleActivityAmountChange(preset)}
                        >
                          {preset}
                          {suffix}
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom stepper */}
                  <div className={styles.stepperRow}>
                    <span className={styles.stepperLabel}>Last</span>
                    <div className={styles.stepperControls}>
                      <button
                        type="button"
                        aria-label="Decrease range"
                        data-testid="activity-stepper-dec"
                        className={styles.stepperBtn}
                        disabled={activityFilter.amount <= 1}
                        onClick={() => handleActivityAmountChange(activityFilter.amount - 1)}
                      >
                        −
                      </button>
                      <input
                        type="number"
                        aria-label="Activity range amount"
                        data-testid="activity-stepper-input"
                        className={styles.stepperInput}
                        min={1}
                        max={MAX_ACTIVITY_AMOUNT[activityFilter.unit]}
                        value={activityFilter.amount}
                        onChange={(e) => {
                          const parsed = Number.parseInt(e.target.value, 10);
                          if (!Number.isNaN(parsed)) {
                            handleActivityAmountChange(parsed);
                          }
                        }}
                      />
                      <button
                        type="button"
                        aria-label="Increase range"
                        data-testid="activity-stepper-inc"
                        className={styles.stepperBtn}
                        disabled={activityFilter.amount >= MAX_ACTIVITY_AMOUNT[activityFilter.unit]}
                        onClick={() => handleActivityAmountChange(activityFilter.amount + 1)}
                      >
                        +
                      </button>
                      <span className={styles.stepperUnit}>
                        {activityFilter.unit === 'week'
                          ? activityFilter.amount === 1
                            ? 'week'
                            : 'weeks'
                          : activityFilter.amount === 1
                            ? 'day'
                            : 'days'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Recency color legend */}
                <div className={styles.recencyLegend}>
                  <div className={styles.recencyLegendHeader}>
                    <span>Recency</span>
                    {activityFilter.enabled && hiddenByActivityCount > 0 && (
                      <span className={styles.recencyHiddenNote}>{hiddenByActivityCount} older hidden</span>
                    )}
                  </div>
                  <div className={styles.recencyGradientBar} aria-hidden="true" />
                  <div className={styles.recencyLegendLabels}>
                    <span>Recent</span>
                    <span>Fading out</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <span className={styles.divider} />

        {/* E1 Reopened Filter Chip */}
        <button
          type="button"
          onClick={() => onFilterReopenedChange?.(!filterReopened)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 10px',
            borderRadius: 6,
            border: filterReopened ? '1.5px solid #C77700' : '1px solid #F0C77A',
            background: filterReopened ? '#FFE8BD' : '#FFFAF0',
            color: '#8A4B00',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer',
            boxShadow: filterReopened ? '0 0 0 2px rgba(199,119,0,0.15)' : 'none',
            transition: 'all 0.15s ease',
          }}
          title="Toggle Reopened tickets filter"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#C77700"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ flexShrink: 0 }}
          >
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          Reopened
          {reopenedCount > 0 && (
            <span
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 11,
                fontWeight: 700,
                background: 'rgba(199,119,0,0.18)',
                padding: '0 5px',
                borderRadius: 999,
              }}
            >
              {reopenedCount}
            </span>
          )}
          {filterReopened && (
            <span aria-label="Clear" style={{ fontSize: 13, lineHeight: 1, marginLeft: 2 }}>
              <LineIcon name="close" size={13} />
            </span>
          )}
        </button>

        {/* F1 Pending Filter Chip */}
        <button
          type="button"
          onClick={() => {
            onFilterPendingChange?.(!filterPending);
            if (!filterPending && hidePending) {
              onHidePendingChange?.(false);
            }
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 10px',
            borderRadius: 6,
            border: filterPending ? '1.5px solid #5B6F86' : '1px solid #B8C4D2',
            background: filterPending ? '#D8E2ED' : '#F4F6F9',
            color: '#34455A',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer',
            boxShadow: filterPending ? '0 0 0 2px rgba(91,111,134,0.15)' : 'none',
            transition: 'all 0.15s ease',
          }}
          title="Toggle Pending tickets filter"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#5B6F86"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ flexShrink: 0 }}
          >
            <path d="M8.5 5.5V18.5" />
            <path d="M15.5 5.5V18.5" />
          </svg>
          Pending
          {pendingCount > 0 && (
            <span
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 11,
                fontWeight: 700,
                background: 'rgba(52,69,90,0.14)',
                padding: '0 5px',
                borderRadius: 999,
              }}
            >
              {pendingCount}
            </span>
          )}
          {filterPending && (
            <span aria-label="Clear" style={{ fontSize: 13, lineHeight: 1, marginLeft: 2 }}>
              <LineIcon name="close" size={13} />
            </span>
          )}
        </button>

        {/* F1 Hide Pending Toggle (switch) */}
        <button
          type="button"
          role="switch"
          aria-checked={hidePending}
          onClick={() => {
            onHidePendingChange?.(!hidePending);
            if (!hidePending && filterPending) {
              onFilterPendingChange?.(false);
            }
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '4px 6px',
            border: 'none',
            background: 'transparent',
            color: '#1E2A22',
            fontSize: 12.5,
            fontWeight: 500,
            cursor: 'pointer',
          }}
          title="Hide pending tickets"
        >
          <span
            style={{
              position: 'relative',
              width: 30,
              height: 18,
              borderRadius: 999,
              background: hidePending ? '#2E6F40' : '#D3DAE3',
              transition: 'background 0.15s ease',
              flexShrink: 0,
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: 2,
                left: hidePending ? 14 : 2,
                width: 14,
                height: 14,
                borderRadius: '50%',
                background: '#fff',
                boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
                transition: 'left 0.15s ease',
              }}
            />
          </span>
          Hide pending
        </button>

        {groupByStory !== undefined && onGroupByStoryChange && (
          <button
            type="button"
            className={`${styles.groupBy} ${groupByStory ? styles.groupByOn : ''}`}
            aria-pressed={groupByStory}
            onClick={() => onGroupByStoryChange(!groupByStory)}
            title={
              groupByStory ? 'Show the board without Story lanes' : 'One lane per Story, its tickets in the columns'
            }
            data-testid="group-by-story"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            >
              <path d="M3.5 6h17M3.5 12h17M3.5 18h17" />
              <path d="M8 4v4M14 10v4M10 16v4" strokeWidth="2.4" />
            </svg>
            Group by: <b>{groupByStory ? 'Story' : 'None'}</b>
          </button>
        )}
      </div>
    </div>
  );
}
