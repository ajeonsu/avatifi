/**
 * Contract end / cancel-notice math — parity with 依頼台帳.gs
 * (3-month must → 1-month renew; notice = 1 month before term end).
 */

const CONTRACT_MONTHS = 3;
const RENEW_MONTHS = 1;
const NOTICE_MONTHS = 1;

function parseYmd(s) {
  if (!s) return null;
  if (s instanceof Date && !Number.isNaN(s.getTime())) {
    return new Date(s.getFullYear(), s.getMonth(), s.getDate());
  }
  const m = String(s).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fmtYmd(d) {
  if (!d) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addMonths(d, n) {
  const y = d.getFullYear();
  const m = d.getMonth() + n;
  const last = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(d.getDate(), last));
}

/** nth term end from contract start (0 = end of 3-month must). */
function termEnd(start, n) {
  const end = addMonths(start, CONTRACT_MONTHS + RENEW_MONTHS * n);
  end.setDate(end.getDate() - 1);
  return end;
}

function noticeDeadline(end) {
  const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1);
  const back = addMonths(d, -NOTICE_MONTHS);
  back.setDate(back.getDate() - 1);
  return back;
}

/** First term end whose notice deadline is still on/after the notice day. */
function cancelEndFor(start, notice) {
  const s = parseYmd(start);
  const n = parseYmd(notice);
  if (!s || !n) return null;
  for (let k = 0; k < 1200; k++) {
    const end = termEnd(s, k);
    if (n <= noticeDeadline(end)) return end;
  }
  return null;
}

function contractEndFor(start, today) {
  const s = parseYmd(start);
  const t = parseYmd(today) || new Date();
  if (!s) return null;
  const day = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  for (let n = 0; n < 1200; n++) {
    const end = termEnd(s, n);
    if (end >= day) return end;
  }
  return null;
}

/**
 * For 解約予定 customers: last service day (= 契約の終わり) and
 * final payment day (last monthly charge on/before that end, else end itself).
 */
function cancelDisplayDates(cust, todayYmd) {
  const start = cust.contract || cust.start;
  const notice = cust.notice || todayYmd;
  let lastService = parseYmd(cust.end);
  if (!lastService && start) {
    lastService = cancelEndFor(start, notice) || contractEndFor(start, todayYmd);
  }
  const lastServiceYmd = lastService ? fmtYmd(lastService) : '';
  let finalPay = lastServiceYmd;
  const first = parseYmd(cust.firstCharge || cust.contract || cust.start);
  if (first && lastService && Number(cust.fee) > 0) {
    let lastCharge = null;
    for (let n = 0; n < 360; n++) {
      const charge = addMonths(first, n);
      if (charge > lastService) break;
      lastCharge = charge;
    }
    if (lastCharge) finalPay = fmtYmd(lastCharge);
  }
  return {
    lastServiceDate: lastServiceYmd,
    finalPaymentDate: finalPay,
    noticeDeadline: lastService ? fmtYmd(noticeDeadline(lastService)) : '',
  };
}

module.exports = {
  CONTRACT_MONTHS,
  RENEW_MONTHS,
  NOTICE_MONTHS,
  parseYmd,
  fmtYmd,
  addMonths,
  termEnd,
  noticeDeadline,
  cancelEndFor,
  contractEndFor,
  cancelDisplayDates,
};
