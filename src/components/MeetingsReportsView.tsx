import { useMemo, useState } from 'react';
import {
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  HeartHandshake,
  Loader2,
  MessageCircle,
  Plus,
  TrendingUp,
} from 'lucide-react';
import { useLang } from '../lib/i18n';
import {
  addGroupMeeting,
  sendMeetingReminderBroadcast,
  toggleMeetingStatus,
} from '../lib/vicobaService';
import {
  GroupMeeting,
  JamiiPayout,
  MemberLedger,
  MemberLoan,
  MobilePayment,
  VicobaGroup,
  buildWhatsAppUrl,
  formatTsh,
  getNextSundayInfo,
} from '../types/vicoba';

interface MeetingsReportsViewProps {
  group: VicobaGroup | null;
  members: MemberLedger[];
  payments: MobilePayment[];
  loans: MemberLoan[];
  meetings: GroupMeeting[];
  jamiiPayouts: JamiiPayout[];
  isAdmin: boolean;
  actorUid: string;
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows
    .map((row) =>
      row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
    )
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadMeetingIcs(meeting: GroupMeeting) {
  const compactDate = meeting.meetingDate.replace(/-/g, '');
  const start = `${compactDate}T150000`;
  const end = `${compactDate}T170000`;
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Tujenge Hub//EN',
    'BEGIN:VEVENT',
    `UID:${meeting.id}@tujengehub`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${meeting.quarterLabel}: ${meeting.title}`,
    `LOCATION:${meeting.location}`,
    `DESCRIPTION:${meeting.agenda.replace(/\n/g, ' ')}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${meeting.quarterLabel.toLowerCase().replace(/\s+/g, '-')}-meeting.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function MeetingsReportsView({
  group,
  members,
  payments,
  loans,
  meetings,
  jamiiPayouts,
  isAdmin,
  actorUid,
}: MeetingsReportsViewProps) {
  const { t } = useLang();

  const [showAddMeeting, setShowAddMeeting] = useState(false);
  const [title, setTitle] = useState('');
  const [quarterLabel, setQuarterLabel] = useState('Q4 2027');
  const [meetingDate, setMeetingDate] = useState('2027-11-28');
  const [meetingTime, setMeetingTime] = useState('15:00 EAT');
  const [location, setLocation] = useState('Sinza Community Hall & WhatsApp Video');
  const [agenda, setAgenda] = useState(
'Review savings and monthly payments.'
  );
  const [savingMeeting, setSavingMeeting] = useState(false);

  const [sendingReminderId, setSendingReminderId] = useState<string | null>(null);
  const [reminderSentId, setReminderSentId] = useState<string | null>(null);

  // Dividend (Share-Out) calculator controls
  const [dividendBasis, setDividendBasis] = useState<'projected' | 'realized'>('projected');
  const [extraProfitTsh, setExtraProfitTsh] = useState<number>(0);

  const validPayments = useMemo(
    () => payments.filter((p) => p.status !== 'reversed'),
    [payments]
  );

  // Calendar Month Picker (defaults to next scheduled meeting's month or current month)
  const sortedMeetings = useMemo(
    () =>
      [...meetings].sort((a, b) => a.meetingDate.localeCompare(b.meetingDate)),
    [meetings]
  );

  const upcomingMeeting = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return (
      sortedMeetings.find((m) => m.status === 'scheduled' && m.meetingDate >= today) ||
      sortedMeetings[0] ||
      null
    );
  }, [sortedMeetings]);

  const [calendarMonth, setCalendarMonth] = useState(() => {
    if (upcomingMeeting?.meetingDate) return upcomingMeeting.meetingDate.slice(0, 7);
    return new Date().toISOString().slice(0, 7);
  });

  const sundayInfo = useMemo(() => getNextSundayInfo(), []);

  // Contribution aggregates across all members
  const reportTotals = useMemo(() => {
    const totalHisaShares = members.reduce((s, m) => s + Number(m.totalShares || 0), 0);
    const totalHisaTsh = members.reduce((s, m) => s + Number(m.totalSavedTsh || 0), 0);
    const totalJamiiCollectedTsh = members.reduce(
      (s, m) => s + Number(m.socialFundTsh || 0),
      0
    );
    const payoutsSum = jamiiPayouts.reduce((s, p) => s + Number(p.amountTsh || 0), 0);
    const totalJamiiPaidOutTsh = Math.max(
      Number(group?.totalJamiiOutTsh || 0),
      payoutsSum
    );
    const remainingJamiiTsh = Math.max(0, totalJamiiCollectedTsh - totalJamiiPaidOutTsh);

    const totalLoanRepaidTsh = members.reduce(
      (s, m) => s + Number(m.totalLoanRepaidTsh || 0),
      0
    );
    const totalActiveLoansTsh = members.reduce(
      (s, m) => s + Number(m.activeLoanBalanceTsh || 0),
      0
    );
    const totalFinesTsh = members.reduce((s, m) => s + Number(m.totalFinesTsh || 0), 0);
    const totalCollectedAllTsh =
      totalHisaTsh + totalJamiiCollectedTsh + totalLoanRepaidTsh + totalFinesTsh;

    return {
      totalHisaShares,
      totalHisaTsh,
      totalJamiiCollectedTsh,
      totalJamiiPaidOutTsh,
      remainingJamiiTsh,
      totalLoanRepaidTsh,
      totalActiveLoansTsh,
      totalFinesTsh,
      totalCollectedAllTsh,
    };
  }, [members, jamiiPayouts, group?.totalJamiiOutTsh]);

  // Dividend (Share-Out) computation
  const dividendSummary = useMemo(() => {
    const eligibleLoans = loans.filter((l) => l.status === 'active' || l.status === 'paid');
    const realizedLoanInterestTsh = eligibleLoans.reduce((sum, l) => {
      if (l.status === 'paid') {
        return sum + Number(l.interestTsh || 0);
      }
      const totalDue = Math.max(1, Number(l.totalDueTsh || 0));
      const repaidRatio = Math.min(1, Number(l.repaidTsh || 0) / totalDue);
      return sum + Math.round(Number(l.interestTsh || 0) * repaidRatio);
    }, 0);

    const projectedLoanInterestTsh = eligibleLoans.reduce(
      (sum, l) => sum + Number(l.interestTsh || 0),
      0
    );

    const interestPoolTsh =
      dividendBasis === 'realized' ? realizedLoanInterestTsh : projectedLoanInterestTsh;
    const cleanExtra = Math.max(0, Math.round(extraProfitTsh || 0));
    const distributableProfitTsh =
      interestPoolTsh + reportTotals.totalFinesTsh + cleanExtra;

    const totalHisaTsh = reportTotals.totalHisaTsh;
    const totalShares = reportTotals.totalHisaShares;
    const sharePriceTsh = Number(group?.sharePriceTsh || 10000);
    const useHisaTshWeight = totalHisaTsh > 0;
    const weightDenominator = useHisaTshWeight ? totalHisaTsh : totalShares;

    const profitPerShareTsh =
      totalHisaTsh > 0
        ? Math.round((distributableProfitTsh * sharePriceTsh) / totalHisaTsh)
        : totalShares > 0
        ? Math.round(distributableProfitTsh / totalShares)
        : 0;

    const rawAllocations = members.map((m) => {
      const ownHisaTsh = Number(m.totalSavedTsh || 0);
      const weight = useHisaTshWeight ? ownHisaTsh : Number(m.totalShares || 0);
      const ratio = weightDenominator > 0 ? weight / weightDenominator : 0;
      const exactDividend = distributableProfitTsh * ratio;
      const floorDividend = Math.floor(exactDividend);
      return {
        member: m,
        ownHisaTsh,
        ratio,
        floorDividend,
        remainder: exactDividend - floorDividend,
      };
    });

    const totalFloored = rawAllocations.reduce((s, r) => s + r.floorDividend, 0);
    const remainingTsh =
      weightDenominator > 0 ? Math.max(0, distributableProfitTsh - totalFloored) : 0;
    const bonusIndices = new Set(
      rawAllocations
        .map((r, idx) => ({ idx, remainder: r.remainder }))
        .sort((a, b) => b.remainder - a.remainder)
        .slice(0, remainingTsh)
        .map((item) => item.idx)
    );

    const memberPayouts = rawAllocations.map((r, idx) => {
      const dividendTsh = r.floorDividend + (bonusIndices.has(idx) ? 1 : 0);
      const sharePct = (r.ratio * 100).toFixed(1);
      const totalProjectedPayoutTsh = r.ownHisaTsh + dividendTsh;
      return {
        member: r.member,
        sharePct,
        ownHisaTsh: r.ownHisaTsh,
        dividendTsh,
        totalProjectedPayoutTsh,
      };
    });

    return {
      realizedLoanInterestTsh,
      projectedLoanInterestTsh,
      interestPoolTsh,
      distributableProfitTsh,
      profitPerShareTsh,
      memberPayouts,
    };
  }, [
    loans,
    dividendBasis,
    extraProfitTsh,
    reportTotals.totalFinesTsh,
    reportTotals.totalHisaTsh,
    reportTotals.totalHisaShares,
    group?.sharePriceTsh,
    members,
  ]);

  const sortedPayouts = useMemo(() => {
    return [...jamiiPayouts].sort((a, b) => b.payoutDate.localeCompare(a.payoutDate));
  }, [jamiiPayouts]);

  // Calendar grid for selected YYYY-MM
  const calendarDays = useMemo(() => {
    const [yr, mo] = calendarMonth.split('-').map(Number);
    if (!yr || !mo) return [];
    const first = new Date(yr, mo - 1, 1);
    const startOffset = first.getDay(); // 0 = Sun
    const daysInMonth = new Date(yr, mo, 0).getDate();
    const cells: {
      day: number | null;
      dateStr: string;
      isSunday: boolean;
      meeting?: GroupMeeting;
    }[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ day: null, dateStr: `pad-${i}`, isSunday: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${yr}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = new Date(yr, mo - 1, d).getDay();
      const mtg = sortedMeetings.find((m) => m.meetingDate === dateStr);
cells.push({day:d,dateStr,isSunday:d===7 && dateStr>="2027-02-07",meeting:mtg});
    }
    return cells;
  }, [calendarMonth, sortedMeetings]);

  const handleAddMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !meetingDate) return;
    setSavingMeeting(true);
    try {
      await addGroupMeeting({
        adminUid: actorUid,
        title: title.trim(),
        quarterLabel: quarterLabel.trim(),
        meetingDate,
        meetingTime: meetingTime.trim(),
        location: location.trim(),
        agenda: agenda.trim(),
        memberCount: group?.memberCount ?? members.length,
      });
      setTitle('');
      setShowAddMeeting(false);
    } finally {
      setSavingMeeting(false);
    }
  };

  const handleSendReminder = async (meeting: GroupMeeting) => {
    setSendingReminderId(meeting.id);
    try {
      await sendMeetingReminderBroadcast({
        senderUid: actorUid,
        meeting,
        memberCount: group?.memberCount ?? members.length,
      });
      setReminderSentId(meeting.id);
      setTimeout(() => setReminderSentId(null), 2500);
    } finally {
      setSendingReminderId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Member Number',
      'Full Name',
      'Shares (Hisa)',
      'Total Hisa (TSH)',
      'Total Jamii (TSH)',
      'Loan Repaid (TSH)',
      'Active Loan Balance (TSH)',
      'Fines Paid (TSH)',
      'Total Collected (TSH)',
    ];
    const rows = members.map((m) => {
      const memberTotal =
        Number(m.totalSavedTsh || 0) +
        Number(m.socialFundTsh || 0) +
        Number(m.totalLoanRepaidTsh || 0) +
        Number(m.totalFinesTsh || 0);
      return [
        m.memberNumber,
        m.fullName,
        String(m.totalShares),
        String(m.totalSavedTsh),
        String(m.socialFundTsh),
        String(m.totalLoanRepaidTsh || 0),
        String(m.activeLoanBalanceTsh),
        String(m.totalFinesTsh || 0),
        String(memberTotal),
      ];
    });
    rows.push([
      'TOTAL',
      `${members.length} Members`,
      String(reportTotals.totalHisaShares),
      String(reportTotals.totalHisaTsh),
      String(reportTotals.totalJamiiCollectedTsh),
      String(reportTotals.totalLoanRepaidTsh),
      String(reportTotals.totalActiveLoansTsh),
      String(reportTotals.totalFinesTsh),
      String(reportTotals.totalCollectedAllTsh),
    ]);
    downloadCsv(`tujenge-hub-quarterly-report-${new Date().toISOString().slice(0, 10)}.csv`, [
      headers,
      ...rows,
    ]);
  };

  const handleExportDividendCsv = () => {
    const headers = [
      'Member Number',
      'Full Name',
      'Shares',
      'Share %',
      'Own Hisa (TSH)',
      'Dividend Share (TSH)',
      'Total Projected Payout (TSH)',
    ];
    const rows = dividendSummary.memberPayouts.map((row) => [
      row.member.memberNumber,
      row.member.fullName,
      String(row.member.totalShares),
      `${row.sharePct}%`,
      String(row.ownHisaTsh),
      String(row.dividendTsh),
      String(row.totalProjectedPayoutTsh),
    ]);
    rows.push([
      'TOTAL',
      `${members.length} Members`,
      String(reportTotals.totalHisaShares),
      '100.0%',
      String(reportTotals.totalHisaTsh),
      String(dividendSummary.distributableProfitTsh),
      String(reportTotals.totalHisaTsh + dividendSummary.distributableProfitTsh),
    ]);
    downloadCsv(`tujenge-hub-shareout-${new Date().toISOString().slice(0, 10)}.csv`, [
      headers,
      ...rows,
    ]);
  };

  const daysUntilMeeting = upcomingMeeting
    ? Math.max(
        0,
        Math.ceil(
          (new Date(upcomingMeeting.meetingDate).getTime() - Date.now()) /
            (1000 * 60 * 60 * 24)
        )
      )
    : null;

  const sundayWhatsAppText = t(
'Save TSh 30,000 each month starting January 2027. Pay by the 7th of the following month. Late fine: TSh 5,000.','Weka akiba ya TSh 30,000 kila mwezi kuanzia Januari 2027. Lipa ifikapo tarehe 7 ya mwezi unaofuata. Faini ya kuchelewa ni TSh 5,000.'

  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5DEC9] pb-5">
        <div>
          <div className="text-xs font-medium text-[#165432]">
            {t(
              'Quarterly 3-Month Meetings & Contribution Reports',
              'Mikutano ya Kila Miezi 3 na Ripoti za Michango'
            )}
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#17231C]">
            {t(
'Meetings & savings', 'Mikutano na akiba'

            )}
          </h1>
          <p className="mt-1 text-sm text-[#4B5850] max-w-2xl">
            {t(
'Review savings every three months.', 'Pitia akiba kila miezi mitatu.'

            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-[#DDD4BE] bg-white px-4 py-2 text-xs font-semibold text-[#17231C] hover:bg-[#FAF7F0] transition-colors whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-[#165432]" aria-hidden="true" />
            {t('Export Report CSV', 'Pakua Ripoti CSV')}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowAddMeeting(!showAddMeeting)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#165432] px-4 py-2 text-xs font-semibold text-white hover:bg-[#114226] transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {showAddMeeting
                ? t('Close Form', 'Funga Fomu')
                : t('Schedule Meeting', 'Panga Mkutano')}
            </button>
          )}
        </div>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[#C6DFCF] bg-white p-5 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#165432]">
              {t(
                'Automated Quarterly Meeting Reminder',
                'Ukumbusho wa Mkutano wa Kila Miezi 3'
              )}
            </span>
            <span className="font-mono tabular-nums text-[#55635A]">
              {t('Every 3 Months', 'Kila Miezi 3')}
            </span>
          </div>
          {upcomingMeeting ? (
            <>
              <div className="font-display text-base font-bold text-[#17231C]">
                {upcomingMeeting.quarterLabel} · {upcomingMeeting.title}
              </div>
              <p className="text-xs text-[#4B5850]">
                {t('Scheduled for', 'Imepangwa tarehe')}{' '}
                <strong className="font-mono">{upcomingMeeting.meetingDate}</strong>{' '}
                {t('at', 'saa')}{' '}
                <strong className="font-mono">{upcomingMeeting.meetingTime}</strong> (
                {upcomingMeeting.location}).
                {daysUntilMeeting !== null && (
                  <>
                    {' '}
                    <span className="font-mono font-semibold text-[#165432]">
                      {daysUntilMeeting === 0
                        ? t('Meeting is today!', 'Mkutano ni leo!')
                        : t(
                            `${daysUntilMeeting} days remaining.`,
                            `Siku ${daysUntilMeeting} zimebaki.`
                          )}
                    </span>
                  </>
                )}
              </p>
              <a
                href={buildWhatsAppUrl(
                  t(
                    `Tujenge Hub Quarterly Meeting Reminder (${upcomingMeeting.quarterLabel}): ${upcomingMeeting.title} on ${upcomingMeeting.meetingDate} at ${upcomingMeeting.meetingTime} (${upcomingMeeting.location}). Member savings and fines will be reviewed.`,
                    `Ukumbusho wa Mkutano wa Miezi 3 Tujenge Hub (${upcomingMeeting.quarterLabel}): ${upcomingMeeting.title} tarehe ${upcomingMeeting.meetingDate} saa ${upcomingMeeting.meetingTime} (${upcomingMeeting.location}). Ripoti za akiba na faini zitapitiwa.`
                  )
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#C6DFCF] bg-[#E8F1EB] px-3.5 py-2 text-xs font-semibold text-[#114226] hover:bg-[#DCE9E0] transition-colors whitespace-nowrap"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Share Meeting on WhatsApp', 'Tuma Mkutano WhatsApp')}
              </a>
            </>
          ) : (
            <p className="text-xs text-[#55635A]">
              {t(
                'No upcoming quarterly meeting scheduled yet.',
                'Hakuna mkutano ujao uliopangwa bado.'
              )}
            </p>
          )}
        </div>
</section>
<div className="rounded-2xl bg-[#165432] text-white p-5 leading-relaxed">{t("Save TSh 30,000 each month starting January 2027. Pay by the 7th of the following month. Late fine: TSh 5,000.","Weka akiba ya TSh 30,000 kila mwezi kuanzia Januari 2027. Lipa ifikapo tarehe 7 ya mwezi unaofuata. Faini ya kuchelewa ni TSh 5,000.")}</div><a className="block underline" href={buildWhatsAppUrl(sundayWhatsAppText)}>{t("Share reminder","Shiriki ukumbusho")}</a>

      {/* Admin Schedule Meeting Form */}
      {isAdmin && showAddMeeting && (
        <form
          onSubmit={handleAddMeeting}
          className="rounded-2xl border border-[#E5DEC9] bg-white p-5 sm:p-6 space-y-4"
        >
          <h2 className="font-display text-base font-bold text-[#17231C]">
            {t('Schedule Quarterly Group Meeting', 'Panga Mkutano wa Kila Miezi 3')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="mtg-title" className="block text-xs font-medium text-[#37463D] mb-1.5">
                {t('Meeting Title', 'Kichwa cha Mkutano')}
              </label>
              <input
                id="mtg-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Q4 2027 Savings Review"
                className="w-full min-h-[44px] rounded-xl border border-[#DDD4BE] bg-[#FAF7F0] px-3 py-2 text-sm text-[#17231C] focus:border-[#165432] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="mtg-quarter" className="block text-xs font-medium text-[#37463D] mb-1.5">
                {t('Quarter Label', 'Robo Mwaka')}
              </label>
              <input
                id="mtg-quarter"
                type="text"
                required
                value={quarterLabel}
                onChange={(e) => setQuarterLabel(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#DDD4BE] bg-[#FAF7F0] px-3 py-2 text-sm text-[#17231C] focus:border-[#165432] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="mtg-date" className="block text-xs font-medium text-[#37463D] mb-1.5">
{t("Date","Tarehe")}
              </label>
              <input
                id="mtg-date"
                type="date"
                required
                value={meetingDate}
                onChange={(e) => setMeetingDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#DDD4BE] bg-[#FAF7F0] px-3 py-2 font-mono text-sm text-[#17231C] focus:border-[#165432] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="mtg-time" className="block text-xs font-medium text-[#37463D] mb-1.5">
                {t('Time', 'Muda')}
              </label>
              <input
                id="mtg-time"
                type="text"
                required
                value={meetingTime}
                onChange={(e) => setMeetingTime(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#DDD4BE] bg-[#FAF7F0] px-3 py-2 font-mono text-sm text-[#17231C] focus:border-[#165432] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="mtg-loc" className="block text-xs font-medium text-[#37463D] mb-1.5">
                {t('Location / Video Link', 'Mahali / Kiungo cha Video')}
              </label>
              <input
                id="mtg-loc"
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#DDD4BE] bg-[#FAF7F0] px-3 py-2 text-sm text-[#17231C] focus:border-[#165432] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="mtg-agenda" className="block text-xs font-medium text-[#37463D] mb-1.5">
              {t('Meeting Agenda', 'Ajenda ya Mkutano')}
            </label>
            <textarea
              id="mtg-agenda"
              rows={2}
              required
              value={agenda}
              onChange={(e) => setAgenda(e.target.value)}
              className="w-full rounded-xl border border-[#DDD4BE] bg-[#FAF7F0] px-3 py-2 text-sm text-[#17231C] focus:border-[#165432] focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={savingMeeting}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#165432] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#114226] disabled:opacity-60"
          >
            {savingMeeting && <Loader2 className="h-4 w-4 animate-spin" />}
            {t('Save Meeting & Notify Group', 'Hifadhi Mkutano na Arifu Kikundi')}
          </button>
        </form>
      )}

      {/* Group Calendar + Quarterly Meeting List */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-2xl border border-[#E5DEC9] bg-white p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#165432]" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold text-[#17231C]">
                {t('Group Meeting Calendar', 'Kalenda ya Mikutano')}
              </h2>
            </div>
            <input
              type="month"
              aria-label="Select calendar month"
              value={calendarMonth}
              onChange={(e) => setCalendarMonth(e.target.value)}
              className="rounded-lg border border-[#DDD4BE] bg-[#FAF7F0] px-2.5 py-1.5 font-mono text-xs text-[#17231C] focus:border-[#165432] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[#55635A]">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-xs">
            {calendarDays.map((cell) => {
              if (cell.day === null) {
                return <div key={cell.dateStr} className="h-10" />;
              }
              return (
                <div
                  key={cell.dateStr}
                  title={
                    cell.meeting
                      ? `${cell.meeting.quarterLabel}: ${cell.meeting.title}`
                      : cell.isSunday
? 'Monthly savings deadline'
                        : undefined
                  }
                  className={`h-10 rounded-lg flex flex-col items-center justify-center font-mono tabular-nums border ${
                    cell.meeting
                      ? 'bg-[#165432] text-white border-[#165432] font-bold'
                      : cell.isSunday
                        ? 'bg-[#E8F1EB] text-[#114226] border-[#C6DFCF] font-semibold'
                        : 'bg-white text-[#37463D] border-[#EFEAE0]'
                  }`}
                >
                  <span>{cell.day}</span>
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-[#EFEAE0] flex flex-wrap items-center gap-4 text-[11px] text-[#4B5850]">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded bg-[#165432]" />
              {t('Quarterly Meeting', 'Mkutano wa Miezi 3')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded bg-[#E8F1EB] border border-[#C6DFCF]" />
{t("Savings deadline","Mwisho wa kuweka akiba")}
            </span>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-[#E5DEC9] bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5DEC9] flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#17231C]">
              {t('3-Month Quarterly Meeting Schedule', 'Ratiba ya Mikutano ya Kila Miezi 3')}
            </h2>
            <span className="font-mono text-xs tabular-nums text-[#55635A]">
              {sortedMeetings.length} {t('meetings', 'mikutano')}
            </span>
          </div>

          {sortedMeetings.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#55635A]">
              {t(
                'Quarterly meetings will appear once initialized by Admin.',
                'Mikutano ya robo mwaka itaonekana ikishaanzishwa na Msimamizi.'
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#EFEAE0]">
              {sortedMeetings.map((mtg) => (
                <div key={mtg.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-[#165432]">
                        {mtg.quarterLabel} · {mtg.meetingDate} · {mtg.meetingTime} ·{' '}
                        {mtg.status === 'completed'
                          ? t('Completed', 'Umefanyika')
                          : t('Scheduled', 'Umepangwa')}
                      </div>
                      <h3 className="mt-0.5 font-display text-base font-bold text-[#17231C]">
                        {mtg.title}
                      </h3>
                      <div className="text-xs text-[#55635A] mt-0.5">
                        {t('Location', 'Mahali')}: {mtg.location}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-[#4B5850]">
                    {mtg.agenda}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCalendarMonth(mtg.meetingDate.slice(0, 7));
                        downloadMeetingIcs(mtg);
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#DDD4BE] bg-white px-3 py-1.5 text-xs font-medium text-[#37463D] hover:bg-[#FAF7F0]"
                    >
                      <Calendar className="h-3.5 w-3.5 text-[#165432]" aria-hidden="true" />
                      {t('Add to Calendar (.ics)', 'Weka kwenye Kalenda (.ics)')}
                    </button>

                    <a
                      href={buildWhatsAppUrl(
                        `Tujenge Hub (${mtg.quarterLabel}): ${mtg.title} on ${mtg.meetingDate} at ${mtg.meetingTime} · ${mtg.location}.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#C6DFCF] bg-[#E8F1EB] px-3 py-1.5 text-xs font-medium text-[#114226] hover:bg-[#DCE9E0]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      WhatsApp
                    </a>

                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          disabled={sendingReminderId === mtg.id}
                          onClick={() => handleSendReminder(mtg)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[#165432] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#114226] disabled:opacity-60"
                        >
                          {sendingReminderId === mtg.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : reminderSentId === mtg.id ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <BellRing className="h-3.5 w-3.5" />
                          )}
                          {reminderSentId === mtg.id
                            ? t('Reminder Sent', 'Ukumbusho Umetumwa')
                            : t('Send Reminder Now', 'Tuma Ukumbusho Sasa')}
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleMeetingStatus(mtg)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#DDD4BE] bg-[#FAF7F0] px-3 py-1.5 text-xs font-medium text-[#37463D] hover:bg-[#EFEAE0]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {mtg.status === 'completed'
                            ? t('Mark Scheduled', 'Rudisha Ratiba')
                            : t('Mark Completed', 'Weka Umekamilika')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

<section className="rounded-2xl bg-white border p-5"><h2 className="font-bold">{t('Member savings','Akiba za wanachama')}</h2>
{members.map(m=><div key={m.id} className="flex justify-between py-3 border-b"><span>{m.memberNumber} · {m.fullName}</span><strong>{formatTsh(m.totalSavedTsh)}</strong></div>)}
<p className="pt-4">{t('Total','Jumla')} · {formatTsh(members.reduce((s,m)=>s+m.totalSavedTsh,0))}</p></section>

    </div>
  );
}
