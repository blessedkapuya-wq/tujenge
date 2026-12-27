import { useEffect, useState } from 'react';
import { api, currentRecords, refresh, subscribe } from '../lib/session';
import { useLang } from '../lib/i18n';
import { formatTsh } from '../types/vicoba';

export default function WeeklyConfirmations({ canVerify }: { canVerify: boolean }) {
  const { t } = useLang();
  const [records, setRecords] = useState(currentRecords);
  const [checking, setChecking] = useState('');
  const [error, setError] = useState('');
  const [correctionId, setCorrectionId] = useState('');
  const [reason, setReason] = useState('');

  useEffect(() => subscribe(() => setRecords(currentRecords())), []);
  const pending = Object.entries(records).filter(([key]) => key.startsWith('weekly_confirmations/')).filter(([, payment]) => !canVerify || payment.status !== 'returned');
  if (!pending.length) return null;

  async function review(id: string, returnReason?: string) {
    setChecking(id);
    setError('');
    try {
      await api('/api/action', returnReason === undefined
        ? { action: 'verifyWeeklyContribution', args: [id] }
        : { action: 'returnWeeklyContribution', args: [{ id, reason: returnReason }] });
      setCorrectionId('');
      setReason('');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setChecking('');
    }
  }

  return (
    <section className="mb-5 rounded-2xl border border-[#E5DEC9] bg-white p-5">
      <h2 className="font-bold">{t('Monthly savings submissions', 'Akiba ya mwezi iliyowasilishwa')}</h2>
      {canVerify && <p className="mt-1 text-sm">{t('Match the amount and reference to the group mobile-money statement before verifying.', 'Linganisha kiasi na namba ya muamala na taarifa ya akaunti ya kikundi kabla ya kuthibitisha.')}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <ul className="mt-2 divide-y divide-[#E5DEC9]">
        {pending.map(([key, payment]) => (
          <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span>{payment.memberName} · {payment.monthlySavings && new Date(payment.contributionWeekStartMs+10800000).toISOString().slice(0,7)} · {payment.savingsMonths>1&&<b>{payment.savingsMonths} {t("months","miezi")} · {formatTsh(payment.amountTsh-30000*(payment.savingsMonths-1))} {t("first month","mwezi wa kwanza")} + {formatTsh(30000)} × {payment.savingsMonths-1} · </b>}{formatTsh(payment.amountTsh)} · {payment.provider} · {payment.reference}</span>
            {payment.status === 'returned' ? (
              <p className="w-full text-amber-800">{t('Correction needed', 'Inahitaji marekebisho')} · {payment.reason}</p>
            ) : canVerify && (
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={Boolean(checking)} onClick={() => void review(key.split('/')[1])} className="rounded-lg bg-[#165432] px-3 py-2 font-semibold text-white disabled:opacity-50">
                  {t('Verify matched payment', 'Thibitisha muamala uliolingana')}
                </button>
                <button type="button" disabled={Boolean(checking)} onClick={() => { setCorrectionId(key); setReason(''); }} className="rounded-lg border px-3 py-2 font-semibold">
                  {t('Return for correction', 'Rudisha kwa marekebisho')}
                </button>
              </div>
            )}
            {canVerify && correctionId === key && (
              <form className="w-full space-y-2" onSubmit={(event) => {
                event.preventDefault();
                void review(key.split('/')[1], reason.trim());
              }}>
                <label className="block">
                  {t('What should the member correct?', 'Mwanachama arekebishe nini?')}
                  <textarea required minLength={3} maxLength={240} value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1 block w-full rounded-lg border p-2" />
                </label>
                <button type="submit" disabled={Boolean(checking) || reason.trim().length < 3} className="rounded-lg border px-3 py-2 font-semibold">
                  {t('Send correction request', 'Tuma ombi la marekebisho')}
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
