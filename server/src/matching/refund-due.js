const DAY = 24 * 60 * 60_000;

export const refundDueAt = (refund, refundDueDays) => new Date(refund.createdAt.getTime() + refundDueDays * DAY);

// At exactly the due moment a refund isn't late yet.
export const isPastDue = (refund, refundDueDays, asOf) => asOf > refundDueAt(refund, refundDueDays);
