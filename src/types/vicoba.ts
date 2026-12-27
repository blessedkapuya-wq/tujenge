export type MobileNetwork = 'M-Pesa' | 'Mixx by Yas' | 'Airtel Money' | 'Halopesa';

export type PaymentCategory =
  | 'weekly_contribution'
  | 'shares'
  | 'social_fund'
  | 'loan_repayment'
  | 'fine';

export type AppView = 'overview' | 'member' | 'pay' | 'meetings' | 'resources' | 'admin' | 'alerts';

export type DocumentCategory =
  | 'Policy'
  | 'Constitution'
  | 'Meeting Minutes'
  | 'Financial Form'
  | 'Notice';

export interface MobileNetworkInfo {
  id: MobileNetwork;
  label: string;
  ussd: string;
  tillNumber: string;
  accountLabel: string;
}

export const MOBILE_NETWORKS: MobileNetworkInfo[] = [
  {
    id: 'M-Pesa',
    label: 'M-Pesa (Vodacom)',
    ussd: '*150*00#',
    tillNumber: '5548920',
    accountLabel: 'Tujenge Hub',
  },
  {
    id: 'Mixx by Yas',
    label: 'Mixx by Yas (Tigo Pesa)',
    ussd: '*150*01#',
    tillNumber: '8823104',
    accountLabel: 'Tujenge Hub',
  },
  {
    id: 'Airtel Money',
    label: 'Airtel Money',
    ussd: '*150*60#',
    tillNumber: '6120938',
    accountLabel: 'Tujenge Hub',
  },
  {
    id: 'Halopesa',
    label: 'Halopesa',
    ussd: '*150*88#',
    tillNumber: '7412901',
    accountLabel: 'Tujenge Hub',
  },
];

export interface VicobaGroup {
  id: string;
  name: string;
  tagline?: string;
  currency: 'TSH';
  sharePriceTsh: number;
  socialFundTsh: number;
  sundayFineTsh?: number;
  meetingIntervalMonths?: number;
  loanMultiplier: number;
  interestRatePct: number;
  nextMemberSeq: number;
  memberCount: number;
  totalShares: number;
  totalGroupPoolTsh: number;
  totalLoanOutTsh: number;
  totalLoanRepaidTsh?: number;
  totalJamiiOutTsh?: number;
  inviteCode: string;
}

export interface MemberLedger {
  id: string;
  uid: string;
  memberNumber: string;
  fullName: string;
  role: 'founder' | 'member';
  status: 'active' | 'pending';
  preferredNetwork: MobileNetwork;
  maskedPhone: string;
  totalShares: number;
  totalSavedTsh: number;
  socialFundTsh: number;
  activeLoanBalanceTsh: number;
  totalLoanRepaidTsh?: number;
  totalFinesTsh?: number;
  unpaidFineTsh?: number;
  activeLoanId?: string;
  lastPaymentAt?: unknown;
  joinedAt?: unknown;
  updatedAt?: unknown;
}

export interface MemberPrivatePii {
  uid: string;
  phone: string;
  email?: string;
  nextOfKinName: string;
  nextOfKinPhone: string;
  mtaaHouseNumber: string;
  nationalId?: string;
  startingCommitmentShares?: number;
  createdAt?: unknown;
}

export interface MobilePayment {
  id: string;
  uid: string;
  memberId: string;
  memberNumber: string;
  memberName: string;
  category: PaymentCategory;
  sharesCount: number;
  amountTsh: number;
  hisaTsh?: number;
  jamiiTsh?: number;
  provider: MobileNetwork;
  maskedPhone: string;
  reference: string;
  status: 'confirmed' | 'adjusted' | 'reversed';
  contributionWeekStartMs?: number;
  savingsMonths?: number;
  adjustedFromAmountTsh?: number;
  adjustmentReason?: string;
  adjustedByUid?: string;
  adjustedAt?: unknown;
  createdAt?: unknown;
}

export interface MemberLoan {
  id: string;
  memberId: string;
  memberUid: string;
  memberNumber: string;
  memberName: string;
  principalTsh: number;
  interestTsh: number;
  totalDueTsh: number;
  repaidTsh: number;
  remainingTsh: number;
  durationMonths: number;
  purpose: string;
  guarantorName?: string;
  status: 'pending' | 'active' | 'paid' | 'rejected';
  dueDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroupNotification {
  id: string;
  senderUid: string;
  eventType:
    | 'payment_received'
    | 'member_joined'
    | 'loan_issued'
    | 'loan_requested'
    | 'meeting_reminder'
    | 'document_added'
    | 'fine_applied'
    | 'jamii_payout'
    | 'payment_adjusted';
  title: string;
  message: string;
  memberNumber?: string;
  amountTsh?: number;
  provider?: string;
  recipientCount: number;
  createdAt?: unknown;
}

export type JamiiPayoutReason =
  | 'Illness'
  | 'Bereavement'
  | 'Family Emergency'
  | 'Maternity'
  | 'Other';

export interface JamiiPayout {
  id: string;
  groupId: string;
  memberId: string;
  memberNumber: string;
  memberName: string;
  reason: JamiiPayoutReason;
  notes: string;
  amountTsh: number;
  payoutDate: string;
  approvedByUid: string;
  createdAt?: unknown;
}

export interface PaymentAdjustment {
  id: string;
  groupId: string;
  paymentId: string;
  reference: string;
  memberId: string;
  memberNumber: string;
  memberName: string;
  action: 'adjusted' | 'reversed';
  previousAmountTsh: number;
  newAmountTsh: number;
  reason: string;
  adminUid: string;
  createdAt?: unknown;
}

export interface GroupDocument {
  id: string;
  groupId: string;
  title: string;
  category: DocumentCategory;
  content: string;
  externalUrl?: string;
  attachmentName?: string;
  visibility: 'public' | 'members';
  addedByUid: string;
  addedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroupMeeting {
  id: string;
  groupId: string;
  title: string;
  quarterLabel: string;
  meetingDate: string;
  meetingTime: string;
  location: string;
  agenda: string;
  status: 'scheduled' | 'completed';
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function formatTsh(amount: number): string {
  return `${Math.round(amount).toLocaleString('en-US')} TSH`;
}

export function normalizeTzPhone(raw: string): string {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.startsWith('255')) return `+${cleaned}`;
  if (cleaned.startsWith('0') && cleaned.length >= 10) {
    return `+255${cleaned.slice(1)}`;
  }
  if ((cleaned.startsWith('7') || cleaned.startsWith('6')) && cleaned.length >= 9) {
    return `+255${cleaned}`;
  }
  return cleaned.startsWith('+') ? cleaned : `+255${cleaned}`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\s+/g, '');
  if (digits.length <= 6) return digits;
  const start = digits.slice(0, 5);
  const end = digits.slice(-3);
  return `${start} *** ${end}`;
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    const d = (ts as { toDate: () => Date }).toDate();
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Just now';
}

// Keep the original exported names for stored confirmations and older clients.
export const savingsStart = Date.UTC(2027,0,1)-10800000;
export function getCurrentWeekWindow(from = new Date()) {
 const local = new Date(from.getTime()+10800000);
 const first = Math.max(Date.UTC(2027,0,1),Date.UTC(local.getUTCFullYear(),local.getUTCMonth()-(local.getUTCDate()<=7?1:0),1));
 const d = new Date(first);
 const cutoff = Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,8)-10800000;
 return {startMs:first-10800000,endMs:cutoff-1,weekLabel:d.toISOString().slice(0,7),sundayDateStr:new Date(cutoff).toISOString().slice(0,10)};
}
export function getNextSundayInfo(from=new Date()){
 const dateStr=getCurrentWeekWindow(from).sundayDateStr;
 const daysUntil=Math.floor(Date.parse(dateStr)/86400000)-Math.floor((from.getTime()+10800000)/86400000);
 return {dateStr,daysUntil,isTodaySunday:daysUntil===0};
}

export function buildWhatsAppUrl(message: string, phone?: string): string {
  const encoded = encodeURIComponent(message);
  if (phone) {
    const digits = normalizeTzPhone(phone).replace(/[^0-9]/g, '');
    if (digits.length >= 9) {
      return `https://wa.me/${digits}?text=${encoded}`;
    }
  }
  return `https://wa.me/?text=${encoded}`;
}

export function getTimestampMs(ts: unknown): number | null {
  if (!ts) return null;
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    return (ts as { toDate: () => Date }).toDate().getTime();
  }
  return null;
}

// A single verified receipt is counted once in the ledger, apportioned by month in reports.
export function monthAfter(start:number,index:number){
 const d=new Date(start+10800000);
 return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+index,1)-10800000;
}
export function monthCredit(p:{contributionWeekStartMs?:number;savingsMonths?:number;amountTsh?:number;status?:string},start:number){
 const first=p.contributionWeekStartMs;
 if(first==null||p.status==='reversed'||start<first)return 0;
 const count=p.savingsMonths??1;
 const a=new Date(first+10800000),b=new Date(start+10800000);
 const n=(b.getUTCFullYear()-a.getUTCFullYear())*12+b.getUTCMonth()-a.getUTCMonth();
 if(n<0||n>=count||monthAfter(first,n)!==start)return 0;
 const amount=Number(p.amountTsh||0);
 return Math.max(0,Math.min(30000,amount-30000*n))+(n===0?Math.max(0,amount-count*30000):0);
}
