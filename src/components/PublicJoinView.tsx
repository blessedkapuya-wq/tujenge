import { useEffect, useState } from 'react';
import { User } from '../lib/session';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Loader2,
  MessageCircle,
  Share2,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useLang } from '../lib/i18n';
import { joinVicobaGroup } from '../lib/vicobaService';
import {
  MOBILE_NETWORKS,
  MemberLedger,
  MobileNetwork,
  VicobaGroup,
  buildWhatsAppUrl,
  formatTsh,
} from '../types/vicoba';



interface PublicJoinViewProps {
  group: VicobaGroup | null;
  user: User | null;
  currentMember: MemberLedger | null;
  shareUrl: string;
  hasInvitation:boolean; onRequestSignIn: (join?:boolean) => void;
  onGoToMember: () => void;
  onGoToPay: () => void;
  onGoToResources: () => void;
}

export default function PublicJoinView({
  group,
  user,
  currentMember,
  hasInvitation,
  onRequestSignIn,
  onGoToMember,
  onGoToPay,
  onGoToResources,
}: PublicJoinViewProps) {
  const { t } = useLang();

const [help,setHelp]=useState(false); const sundayFine=5000;

  return (
    <div className="space-y-8">
      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
          <div className="text-xs font-semibold text-[#165432]">
{t("Founded by Kapuya\u2019s","Ilianzishwa na familia ya Kapuya")}
          </div>
          <h1
            className="font-display font-bold tracking-tight text-[#17231C] leading-[1.12]"
            style={{ fontSize: 'clamp(1.85rem, 3.6vw, 3rem)', textWrap: 'balance' }}
          >
            {t(
'Save together and track every shilling digitally', 'Weka akiba pamoja na ufuatilie kila shilingi kidijitali'

            )}
          </h1>
          <p className="text-sm sm:text-base leading-relaxed text-[#55635A] max-w-xl">
            {t(
'Save at least TSh 30,000 each month starting January 2027. Pay by the 7th of the following month. Late fine: TSh 5,000.','Weka akiba ya angalau TSh 30,000 kila mwezi kuanzia Januari 2027. Lipa ifikapo tarehe 7 ya mwezi unaofuata. Faini ya kuchelewa ni TSh 5,000.'

            )}
          </p>

<div className="flex flex-wrap gap-3">
{user ? <button className="rounded-xl bg-[#165432] p-4 text-white" onClick={onGoToMember}>{t('My savings','Akiba yangu')} · {currentMember?.memberNumber}</button> : <>
<button className="rounded-xl bg-[#165432] px-5 py-3 text-white font-semibold" onClick={()=>hasInvitation?onRequestSignIn(true):setHelp(true)}>{t('Join Tujenge Hub','Jiunge na Tujenge Hub')}</button>
<button className="rounded-xl border border-[#165432] px-5 py-3 font-semibold text-[#165432]" onClick={()=>onRequestSignIn(false)}>{t('Member Sign In','Ingia kama mwanachama')}</button></>}
</div>
{help&&!user&&<p role="status" className="text-sm text-[#165432]">{t('Ask the group admin for an invitation link. Open it to get your member number.','Omba kiungo cha mwaliko kutoka kwa msimamizi. Kifungue kupata namba yako ya uanachama.')}</p>}

        </div>

      <section className="lg:col-span-6 grid grid-cols-2 items-center gap-4 sm:gap-6 rounded-2xl border border-[#E5DEC9] bg-white p-5 shadow-xs">
        <div>
{t("Monthly savings","Akiba ya mwezi")}
          <div className="mt-1 font-mono text-base sm:text-lg font-bold tabular-nums text-[#165432]">
TSh 30,000
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#55635A]">
{t("100% to savings","Asilimia 100 kwa akiba")}
          </div>
        </div>
        <div>
{t("Late payment","Malipo yaliyochelewa")}
          <div className="mt-1 font-mono text-base sm:text-lg font-bold tabular-nums text-[#C86D14]">
            {formatTsh(sundayFine)} {t('Fine', 'Faini')}
          </div>
          <div className="mt-0.5 text-[11px] text-[#55635A]">
{t("Once per missed month","Mara moja kwa mwezi uliokosa")}
          </div>
        </div>
        <div>
{t("Deadline","Mwisho wa malipo")}
          <div className="mt-1 font-mono text-base sm:text-lg font-bold tabular-nums text-[#17231C]">
{t("7th of next month","Tarehe 7 mwezi unaofuata")}
          </div>
          <div className="mt-0.5 text-[11px] text-[#55635A]">
            {t(`Meetings every ${group?.meetingIntervalMonths ?? 3} months`, `Mikutano kila miezi ${group?.meetingIntervalMonths ?? 3}`)}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#55635A]">{t('Active Members', 'Wanachama Hai')}</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold tabular-nums text-[#17231C]">
            {group?.memberCount ?? 0} {group?.memberCount===1?t('Member','Mwanachama'):t('Members','Wanachama')}
          </div>
          <button
            type="button"
            onClick={onGoToResources}
            className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#165432] hover:underline"
          >
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            {t('Read Full Policy', 'Soma Kanuni Kamili')}
          </button>
        </div>
      </section>
</section>
</div>);}
