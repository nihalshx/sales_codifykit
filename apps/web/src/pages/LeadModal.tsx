import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  color,
  displayPhone,
  fmtDuration,
  fmtRelativeDay,
  fmtShortDate,
  fmtTime,
  LEAD_STATUSES,
  OUTCOME_LABEL,
  REASON_LABEL,
  STATUS_LABEL,
  type LeadStatus,
  type NotInterestedReason,
  type UserRow,
} from '@ck/shared';
import { patch, post, errorMessage } from '../api/client';
import { useLead } from '../api/data';
import { Loading, Modal, ScoreBadge, StatusChip, ErrorBox } from '../ui/kit';
import { IconGlobe, IconInstagram, IconMap, IconPhone, IconWhatsApp } from '../ui/icons';
import { useToast } from '../ui/toast';

export function LeadModal({
  id,
  onClose,
  execs,
}: {
  id: string | null;
  onClose: () => void;
  execs: UserRow[];
}) {
  const lead = useLead(id);
  const qc = useQueryClient();
  const toast = useToast();
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<LeadStatus>('new');
  const [busy, setBusy] = useState(false);
  const l = lead.data;
  useEffect(() => {
    if (l) {
      setNotes(l.notes ?? '');
      setStatus(l.status);
    }
  }, [l]);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['lead', id] }),
      qc.invalidateQueries({ queryKey: ['leads'] }),
      qc.invalidateQueries({ queryKey: ['leadCounts'] }),
    ]);

  async function save() {
    if (!l) return;
    setBusy(true);
    try {
      await patch(`/leads/${l.id}`, { notes, ...(status !== l.status ? { status } : {}) });
      await refresh();
      toast('Saved', 'ok');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function assign(userId: string) {
    if (!l) return;
    setBusy(true);
    try {
      if (userId) await post('/leads/assign', { leadIds: [l.id], mode: 'single', userIds: [userId] });
      else await post('/leads/unassign', { leadIds: [l.id] });
      await refresh();
      toast(userId ? 'Lead reassigned' : 'Lead unassigned', 'ok');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={!!id} onClose={onClose} title={l?.businessName ?? 'Lead'} wide>
      {lead.isPending && <Loading />}
      {lead.error && <ErrorBox error={lead.error} onRetry={() => lead.refetch()} />}
      {l && (
        <>
          <div className="row wrap" style={{ gap: 8 }}>
            <StatusChip status={l.status} />
            <ScoreBadge score={l.score} />
            <span className="tag">{[l.category, l.area].filter(Boolean).join(' · ') || 'No category'}</span>
            <span className="tag">Attempts {l.attempts}</span>
            {l.importFileName && <span className="tag">From {l.importFileName}</span>}
          </div>
          <div className="row wrap" style={{ gap: 8 }}>
            <a className="tool" href={`tel:${l.phoneE164}`}>
              <IconPhone size={15} /> {displayPhone(l.phoneE164)}{' '}
              {l.phoneType === 'Landline' ? '· landline' : ''}
            </a>
            {l.whatsappUrl && (
              <a className="tool" href={l.whatsappUrl} target="_blank" rel="noopener noreferrer">
                <IconWhatsApp size={15} /> WhatsApp
              </a>
            )}
            {l.website && (
              <a
                className="tool"
                href={safeUrl(l.website)}
                target="_blank"
                rel="noopener noreferrer nofollow"
              >
                <IconGlobe size={15} /> Website
              </a>
            )}
            {l.instagram && (
              <a
                className="tool"
                href={instaUrl(l.instagram)}
                target="_blank"
                rel="noopener noreferrer nofollow"
              >
                <IconInstagram size={15} /> Instagram
              </a>
            )}
            {l.mapsUrl && (
              <a
                className="tool"
                href={safeUrl(l.mapsUrl)}
                target="_blank"
                rel="noopener noreferrer nofollow"
              >
                <IconMap size={15} /> Map
              </a>
            )}
          </div>

          <div className="row wrap" style={{ gap: 12, alignItems: 'flex-start' }}>
            <div className="col" style={{ flex: '1 1 300px', gap: 12 }}>
              <section
                style={{ background: color.ink, color: color.white, borderRadius: 24, padding: '16px 18px' }}
                className="col"
              >
                <span style={{ fontSize: 12, fontWeight: 500, color: color.lavMid, marginBottom: 6 }}>
                  Opening line{l.assigneeName ? ` · as ${l.assigneeName}` : ''}
                </span>
                <p style={{ fontSize: 15, lineHeight: 1.5, fontWeight: 300 }}>
                  {l.openingLine ? `“${l.openingLine}”` : 'No script in the file.'}
                </p>
              </section>
              {l.problems.length > 0 && (
                <section className="well" style={{ background: color.surface }}>
                  <h3 style={{ fontSize: 15, fontWeight: 500 }}>Problems found ({l.problems.length})</h3>
                  {l.problems.map((p) => (
                    <div
                      key={p}
                      className="row"
                      style={{ gap: 10, fontSize: 14, lineHeight: 1.4, alignItems: 'flex-start' }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          flex: 'none',
                          width: 6,
                          height: 6,
                          marginTop: 7,
                          borderRadius: '50%',
                          background: color.red,
                        }}
                      />
                      {p}
                    </div>
                  ))}
                  <div className="row wrap" style={{ gap: 6 }}>
                    {l.services.map((s) => (
                      <span
                        key={s}
                        className="chip"
                        style={{ background: color.lavSoft, color: color.blueDeep }}
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </section>
              )}
            </div>
            <div className="col" style={{ flex: '1 1 260px', gap: 12 }}>
              <label className="fld">
                Assigned to
                <select
                  value={l.assignedTo ?? ''}
                  onChange={(e) => void assign(e.target.value)}
                  disabled={busy}
                >
                  <option value="">Nobody</option>
                  {execs.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fld">
                Status
                <select value={status} onChange={(e) => setStatus(e.target.value as LeadStatus)}>
                  {LEAD_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fld">
                Notes
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={2000}
                />
              </label>
              <button type="button" className="btn-soft" onClick={save} disabled={busy}>
                {busy ? 'Saving…' : 'Save changes'}
              </button>
              {l.openFollowUp && (
                <div className={`alert-box ${l.openFollowUp.missed ? '' : 'info'}`}>
                  Follow-up {l.openFollowUp.missed ? 'missed' : 'due'} {fmtRelativeDay(l.openFollowUp.dueAt)}{' '}
                  at {fmtTime(l.openFollowUp.dueAt)}
                </div>
              )}
            </div>
          </div>

          <section className="col" style={{ gap: 8 }}>
            <h3 style={{ fontSize: 15, fontWeight: 500 }}>Calls ({l.calls.length})</h3>
            {l.calls.length === 0 && <span className="hint">No calls yet.</span>}
            {l.calls.map((cl) => (
              <div
                key={cl.id}
                className="row wrap"
                style={{
                  gap: 10,
                  background: color.surface,
                  borderRadius: 16,
                  padding: '10px 12px',
                  fontSize: 13,
                }}
              >
                <span style={{ fontWeight: 500, minWidth: 110 }}>
                  {fmtShortDate(cl.startedAt)} · {fmtTime(cl.startedAt)}
                </span>
                <span>{cl.userName}</span>
                <span className="tag">
                  {fmtDuration(cl.durationSec)} {cl.source === 'android_calllog' ? 'verified' : 'estimated'}
                </span>
                {cl.outcome && <span className="tag dark">{OUTCOME_LABEL[cl.outcome]}</span>}
                {cl.reason && (
                  <span className="tag">{REASON_LABEL[cl.reason as NotInterestedReason] ?? cl.reason}</span>
                )}
                {cl.flagged && (
                  <span className="tag" style={{ background: color.redSoft, color: color.redInk }}>
                    Flagged
                  </span>
                )}
                {cl.notes && <span style={{ flexBasis: '100%', color: color.inkSoft }}>{cl.notes}</span>}
              </div>
            ))}
          </section>
        </>
      )}
    </Modal>
  );
}

export function safeUrl(u: string): string {
  const s = u.trim();
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s.replace(/^\/+/, '')}`;
}

export function instaUrl(v: string): string {
  const s = v.trim();
  if (/^https?:\/\//i.test(s)) return s;
  return `https://instagram.com/${s.replace(/^@/, '')}`;
}
