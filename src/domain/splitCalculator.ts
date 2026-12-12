export interface SplitAllocation {
  memberId: string;
  sharePaise: number;
  percentageBps?: number;
  weight?: number;
}

export function equalSplit(totalPaise: number, memberIds: string[]): SplitAllocation[] {
  if (totalPaise < 0) throw new Error('Expense amount cannot be negative.');
  const uniqueIds = Array.from(new Set(memberIds));
  if (uniqueIds.length === 0) {
    throw new Error('At least one member is required for splitting.');
  }
  const base = Math.floor(totalPaise / uniqueIds.length);
  const rem = totalPaise % uniqueIds.length;
  return uniqueIds.map((memberId, idx) => ({
    memberId,
    sharePaise: base + (idx < rem ? 1 : 0),
  }));
}

export function customSplit(
  totalPaise: number,
  memberAmountsPaise: Record<string, number>
): SplitAllocation[] {
  if (totalPaise < 0) throw new Error('Expense amount cannot be negative.');
  const entries = Object.entries(memberAmountsPaise);
  if (entries.length === 0) {
    throw new Error('At least one member must have an assigned amount.');
  }
  let sum = 0;
  for (const [, val] of entries) {
    if (val < 0) throw new Error('Individual split amounts cannot be negative.');
    sum += val;
  }
  if (sum !== totalPaise) {
    throw new Error(
      `Custom split total (${sum} paise) must equal expense total (${totalPaise} paise).`
    );
  }
  return entries.map(([memberId, sharePaise]) => ({ memberId, sharePaise }));
}

export function percentageSplit(
  totalPaise: number,
  memberPercentagesBps: Record<string, number>
): SplitAllocation[] {
  if (totalPaise < 0) throw new Error('Expense amount cannot be negative.');
  const entries = Object.entries(memberPercentagesBps);
  if (entries.length === 0) {
    throw new Error('At least one member is required for percentage split.');
  }
  let totalBps = 0;
  for (const [, bps] of entries) {
    if (bps < 0) throw new Error('Percentages cannot be negative.');
    totalBps += bps;
  }
  if (totalBps !== 10000) {
    throw new Error(
      `Percentages must total 100.00% (currently ${(totalBps / 100).toFixed(2)}%).`
    );
  }
  return largestRemainderDistribute(totalPaise, entries, 10000, true);
}

export function unequalWeightSplit(
  totalPaise: number,
  memberWeights: Record<string, number>
): SplitAllocation[] {
  if (totalPaise < 0) throw new Error('Expense amount cannot be negative.');
  const entries = Object.entries(memberWeights);
  if (entries.length === 0) {
    throw new Error('At least one member is required for unequal split.');
  }
  let totalWeight = 0;
  for (const [, w] of entries) {
    if (w < 0) throw new Error('Weights cannot be negative.');
    totalWeight += w;
  }
  if (totalWeight <= 0) {
    throw new Error('Total weight must be greater than zero.');
  }
  return largestRemainderDistribute(totalPaise, entries, totalWeight, false);
}

function largestRemainderDistribute(
  totalPaise: number,
  entries: [string, number][],
  totalWeight: number,
  isPercentage: boolean
): SplitAllocation[] {
  const shares = new Array<number>(entries.length).fill(0);
  const remainders: { index: number; remainder: number; memberId: string }[] = [];
  let allocated = 0;

  for (let i = 0; i < entries.length; i++) {
    const [memberId, weight] = entries[i];
    const num = totalPaise * weight;
    const floorShare = Math.floor(num / totalWeight);
    const rem = num % totalWeight;
    shares[i] = floorShare;
    allocated += floorShare;
    remainders.push({ index: i, remainder: rem, memberId });
  }

  const leftover = totalPaise - allocated;
  remainders.sort((a, b) => {
    const cmp = b.remainder - a.remainder;
    return cmp !== 0 ? cmp : a.memberId.localeCompare(b.memberId);
  });

  for (let i = 0; i < leftover; i++) {
    shares[remainders[i].index] += 1;
  }

  return entries.map(([memberId, val], i) => ({
    memberId,
    sharePaise: shares[i],
    percentageBps: isPercentage ? val : undefined,
    weight: isPercentage ? undefined : val,
  }));
}
