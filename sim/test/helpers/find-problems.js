// Finds the problems from the three records alone, the slow and obvious way. It never sees the answers, so comparing the
// two shows whether what we planted is really in the data. The real engine lives in server/ and is separate from this.
const DAY = 86_400_000;
const time = (text) => Date.parse(text);

// The rebuilding rules of docs/api.md: the deciding message is the best type, then the latest, then the largest id.
function rebuild(messages, idOf, typesBestFirst) {
  const groups = Map.groupBy(messages.filter(idOf), idOf);
  return [...groups.values()].map((group) => {
    const type = typesBestFirst.find((wanted) => group.some((message) => message.type === wanted));
    const deciding = group
      .filter((message) => message.type === type)
      .sort((a, b) => (a.occurredAt + a.eventId < b.occurredAt + b.eventId ? 1 : -1))[0];
    const startedAt = group.map((message) => message.occurredAt).sort()[0];
    return { type, startedAt, message: deciding };
  });
}

function matchLines(payments, refunds, bankLines) {
  const unclear = [];
  const withoutReference = [];
  for (const line of bankLines) {
    const records = line.direction === 'debit' ? payments : refunds;
    const owner = records.find((record) => line.bankReference && record.bankReference === line.bankReference);
    if (owner) owner.lines.push(line);
    else withoutReference.push(line);
  }
  for (const line of withoutReference) {
    const possible = line.direction === 'credit' ? [] : payments.filter((payment) =>
      payment.bankReference === null
      && payment.amountPaise === line.amountPaise
      && Math.abs(time(payment.startedAt) - time(line.postedAt)) < DAY);
    if (possible.length === 1) possible[0].lines.push(line);
    else unclear.push({ line, possible });
  }
  return unclear;
}

export function findProblems({ run, orders, messages, bankLines }, refundDueDays) {
  const paymentMessages = messages.filter((message) => !message.refund);
  const payments = rebuild(paymentMessages, (m) => m.payment.paymentId, [
    'payment.paid', 'payment.failed', 'payment.created',
  ]).map(({ type, startedAt, message }) => ({ ...message.payment, type, startedAt, lines: [] }));
  const refunds = rebuild(messages, (m) => m.refund?.refundId, [
    'refund.processed', 'refund.failed', 'refund.created',
  ]).map(({ startedAt, message }) => (
    { ...message.refund, startedAt, paymentId: message.payment.paymentId, orderId: message.payment.orderId, lines: [] }
  ));
  const found = [];
  const add = (code, amountPaise, { orderIds = [], paymentIds = [], refundIds = [], lineIds = [] }) =>
    found.push({ code, amountPaise, orderIds, paymentIds, refundIds, lineIds });

  for (const { line, possible } of matchLines(payments, refunds, bankLines)) {
    add('UNMATCHED', line.amountPaise, {
      orderIds: possible.map((payment) => payment.orderId),
      paymentIds: possible.map((payment) => payment.paymentId),
      lineIds: [line.lineId],
    });
  }

  for (const order of orders) {
    const own = payments.filter((payment) => payment.orderId === order.orderId);
    const debited = own.filter((payment) => payment.lines.length > 0);
    const lineIds = debited.flatMap((payment) => payment.lines.map((line) => line.lineId));
    if (lineIds.length > 1) {
      add('DOUBLE_DEBIT', debited[1].lines[0].amountPaise, {
        orderIds: [order.orderId], paymentIds: debited.map((payment) => payment.paymentId), lineIds,
      });
      continue;
    }
    for (const payment of own) {
      const ids = { orderIds: [order.orderId], paymentIds: [payment.paymentId] };
      const [line] = payment.lines;
      const ownRefunds = refunds.filter((refund) => refund.paymentId === payment.paymentId);
      const moneyIsBack = ownRefunds.some((refund) => refund.lines.length > 0);
      if (line && order.status !== 'paid' && !moneyIsBack) {
        const refundIds = ownRefunds.map((refund) => refund.refundId);
        add('DEBITED_NOT_CONFIRMED', line.amountPaise, { ...ids, refundIds, lineIds });
      }
      if (!line && payment.type === 'payment.paid') add('CONFIRMED_NOT_SETTLED', payment.amountPaise, ids);
      const amounts = [order.amountPaise, payment.amountPaise, line?.amountPaise ?? payment.amountPaise];
      const difference = Math.max(...amounts) - Math.min(...amounts);
      if (difference > 0) add('AMOUNT_MISMATCH', difference, { ...ids, lineIds });
    }
  }

  for (const refund of refunds) {
    const isDue = time(refund.startedAt) + refundDueDays * DAY < time(run.asOf);
    if (isDue && refund.lines.length === 0) {
      add('REFUND_LATE', refund.amountPaise, {
        orderIds: [refund.orderId], paymentIds: [refund.paymentId], refundIds: [refund.refundId],
      });
    }
  }
  return found;
}
